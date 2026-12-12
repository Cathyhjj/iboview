import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { NativeIboRenderer, type PNGExportOptions } from '../render/NativeIboRenderer';
import { buildOrbital, recolorOrbital, type MeshData, type OrbitalMeshData } from '../render/geometry';
import { buildStyledMolecule, moleculeAtomDrawRadius } from '../render/geometry';
import { buildCellEdges, buildCoordinationPolyhedra, buildMeasurementLines, emptyMesh, mergeMeshes, pickProjectedAtom } from '../render/structure-overlays';
import { DEFAULT_WORKSPACE, measurement, type WorkspaceState } from '../lib/workspace-state';
import type { MoleculeAppearance } from '../lib/molecule-appearance';
import { cameraKeyForStructure, loadCameraState, saveCameraState } from '../lib/camera-storage';
import { cropTransparentCanvas } from '../lib/png-crop';
import { DEFAULT_RENDER_QUALITY, RENDER_QUALITY_SETTINGS, type RenderQuality } from '../lib/render-quality';
import type { InteractiveView } from '../lib/interactive-scene';
import type { CameraState, CameraProjection } from '../lib/camera-state';
import type { DisplaySettings, Scene } from '../types';
import type { DepthOpacityProfile } from '../lib/depth-opacity';

export interface ViewerHandle {
  orient: (orientation: 'default' | 'top' | 'side') => void;
  exportPNG: (options?: PNGExportOptions) => string | undefined;
  zoom: (factor: number) => void;
  getCameraState: () => CameraState | undefined;
  restoreCameraState: (camera: CameraState) => void;
  setProjection: (projection: CameraProjection) => void;
  previewDepthOpacity: (profile: DepthOpacityProfile) => void;
  getInteractiveView: () => InteractiveView | undefined;
}

export interface CameraResetRequest {
  key: string;
  revision: number;
}

interface Props {
  scene?: Scene;
  settings: DisplaySettings;
  renderQuality?: RenderQuality;
  theme: 'light' | 'dark';
  workspace?: WorkspaceState;
  selectedAtoms?: number[];
  interactionMode?: 'rotate' | 'select' | 'measure';
  onAtomPick?: (index: number, additive: boolean) => void;
  onProjectionChange?: (projection: CameraProjection) => void;
  onCameraChange?: (camera: CameraState) => void;
  persistCamera?: boolean;
  cameraStorageKey?: string;
  initialCamera?: CameraState;
  cameraResetRequest?: CameraResetRequest;
  onStatus: (status: 'loading' | 'ready' | 'error', message?: string) => void;
}

const EMPTY: OrbitalMeshData = {
  positions: new Float32Array(), normals: new Float32Array(),
  colors: new Float32Array(), indices: new Uint32Array(), positiveVertexCount: 0,
};

export const MoleculeViewer = forwardRef<ViewerHandle, Props>(function MoleculeViewer(
  { scene, settings, renderQuality = DEFAULT_RENDER_QUALITY, theme, initialCamera, cameraResetRequest, onStatus, workspace = DEFAULT_WORKSPACE, selectedAtoms = [], interactionMode = 'rotate', onAtomPick, onProjectionChange, onCameraChange, persistCamera = true, cameraStorageKey }, ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<NativeIboRenderer | null>(null);
  const moleculeKey = useRef('');
  const activeCameraKey = useRef('');
  const cameraDirty = useRef(false);
  const initializingCamera = useRef(false);
  const cameraSaveTimer = useRef<number | undefined>(undefined);
  const consumedCameraReset = useRef<CameraResetRequest | undefined>(undefined);
  const viewKey = useMemo(() => scene ? cameraKeyForStructure(scene.structure.atoms) : '', [scene?.structure]);
  const molecule = useRef<{ key: string; mesh: MeshData } | undefined>(undefined);
  const orbital = useRef<{ text: string; isovalue: number; quality: RenderQuality; mesh: OrbitalMeshData; colors?: string } | undefined>(undefined);
  const auxiliary = useRef<MeshData>(emptyMesh());
  const pointerStart = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  const current = useRef({ scene, settings, theme, workspace, selectedAtoms, interactionMode, onAtomPick, onProjectionChange, onCameraChange, persistCamera });
  current.current = { scene, settings, theme, workspace, selectedAtoms, interactionMode, onAtomPick, onProjectionChange, onCameraChange, persistCamera };
  const { depthOpacity: _depthOpacity, background: _background, lightIntensity: _lightIntensity, ...meshWorkspace } = workspace;
  const meshWorkspaceKey = JSON.stringify(meshWorkspace);

  function visibleAtom(index: number) {
    const { scene, settings, workspace } = current.current;
    const atom = scene?.structure.atoms[index];
    return !!atom && workspace.structureVisible && !workspace.hiddenAtoms.includes(index)
      && (settings.hydrogens || atom.element !== 'H');
  }

  function projectedAtoms() {
    const state = current.current, engine = renderer.current;
    if (!engine || !state.scene) return [];
    return state.scene.structure.atoms.flatMap((atom, index) => {
      if (!visibleAtom(index) || engine.opacityAt(atom) === 0) return [];
      const worldRadius = moleculeAtomDrawRadius(atom, state.settings, state.workspace.atomOverrides[index]?.scale);
      const [x, y, radius, depth] = engine.projectSphere(atom, worldRadius);
      if (![x, y, radius, depth].every(Number.isFinite)) return [];
      return [{ index, x, y, radius, depth, worldRadius }];
    });
  }

  function measurementSelection() {
    const { selectedAtoms, interactionMode } = current.current;
    const indices = selectedAtoms.slice(-3);
    return interactionMode === 'measure' && indices.every(visibleAtom) ? indices : [];
  }

  function measurementLabel() {
    const atoms = current.current.scene?.structure.atoms, indices = measurementSelection();
    if (!atoms || indices.length < 2) return;
    const a = atoms[indices[0]], b = atoms[indices[1]];
    return { text: measurement(atoms, indices), x: (a.x+b.x)/2, y: (a.y+b.y)/2, z: (a.z+b.z)/2 };
  }

  function flushCamera() {
    window.clearTimeout(cameraSaveTimer.current);
    cameraSaveTimer.current = undefined;
    if (current.current.persistCamera && cameraDirty.current && renderer.current && activeCameraKey.current) {
      saveCameraState(activeCameraKey.current, renderer.current.getCameraState());
      cameraDirty.current = false;
    }
  }

  function scheduleCameraSave() {
    if (!current.current.persistCamera || !activeCameraKey.current) return;
    cameraDirty.current = true;
    if (cameraSaveTimer.current === undefined) {
      cameraSaveTimer.current = window.setTimeout(flushCamera, 250);
    }
  }

  function drawLabels(output?: HTMLCanvasElement) {
    const layer = output ?? labels.current;
    const engine = renderer.current;
    if (!layer || !canvas.current || !engine) return;
    if (!output && (layer.width !== canvas.current.width || layer.height !== canvas.current.height)) {
      layer.width = canvas.current.width;
      layer.height = canvas.current.height;
    }
    const context = layer.getContext('2d');
    if (!context) return;
    if (!output) context.clearRect(0, 0, layer.width, layer.height);
    const state = current.current;
    if (!state.scene) return;
    context.save();
    context.scale(layer.width / (canvas.current.clientWidth || 1), layer.height / (canvas.current.clientHeight || 1));
    context.font = '500 11px Figtree, sans-serif';
    const drawText = (text: string, x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const width = context.measureText(text).width;
      context.fillStyle = state.theme === 'dark' ? '#202023ec' : '#ffffffed';
      context.fillRect(x + 7, y + 2, width + 8, 18);
      context.fillStyle = state.theme === 'dark' ? '#fafafa' : '#61556e';
      context.fillText(text, x + 11, y + 15);
    };
    if (!output) {
      const selected = new Set(state.selectedAtoms);
      for (const atom of projectedAtoms()) {
        if (!selected.has(atom.index)) continue;
        context.beginPath(); context.arc(atom.x, atom.y, Math.max(7, atom.radius + 4), 0, 2*Math.PI);
        context.lineWidth = 2; context.strokeStyle = '#a276d7'; context.stroke();
      }
    }
    const indices = measurementSelection();
    if (indices.length >= 2) {
      const points = indices.map(index => engine.project(state.scene!.structure.atoms[index]));
      if (points.flat().every(Number.isFinite)) {
        context.beginPath(); context.moveTo(...points[0]);
        for (const p of points.slice(1)) context.lineTo(...p);
        context.lineWidth = 2; context.strokeStyle = '#8667b8'; context.setLineDash([5, 3]); context.stroke(); context.setLineDash([]);
        const label = measurementLabel();
        if (label) drawText(label.text, ...engine.project(label));
      }
    }
    if (state.settings.labels) state.scene.structure.atoms.forEach((atom, index) => {
      if (!visibleAtom(index)) return;
      const [x, y] = engine.project(atom);
      context.globalAlpha = engine.opacityAt(atom);
      if (Number.isFinite(x) && Number.isFinite(y)) drawText(`${atom.element}${index+1}`, x, y);
    });
    context.restore();
  }

  useImperativeHandle(ref, () => ({
    setProjection: (projection) => renderer.current?.setProjection(projection),
    orient: (direction) => {
      const engine = renderer.current;
      if (direction === 'default') engine?.fit();
      engine?.orient(direction);
      drawLabels();
    },
    exportPNG: (options) => {
      if (!renderer.current || !canvas.current) return;
      const output = renderer.current.exportCanvas(options);
      drawLabels(output);
      return (options?.transparentBackground && options.cropTransparent ? cropTransparentCanvas(output) : output).toDataURL('image/png');
    },
    zoom: (factor) => { renderer.current?.zoom(factor); drawLabels(); },
    getCameraState: () => renderer.current?.getCameraState(),
    restoreCameraState: state => {
      if (renderer.current?.restoreCameraState(state)) {
        scheduleCameraSave(); drawLabels();
        current.current.onProjectionChange?.(state.projection ?? 'orthographic');
      }
    },
    previewDepthOpacity: profile => { renderer.current?.setDepthOpacity(profile); renderer.current?.render(); drawLabels(); },
    getInteractiveView: () => {
      const { scene, settings, theme, workspace } = current.current;
      if (!scene || !renderer.current || !molecule.current || !orbital.current || !canvas.current) return;
      const label = measurementLabel();
      return {
        title: scene.name, source: scene.fileName, orbital: settings.surface && scene.volume ? scene.orbital?.label ?? 'Orbital isosurface' : undefined,
        isovalue: settings.isovalue,
        molecule: mergeMeshes(molecule.current.mesh, buildMeasurementLines(scene.structure.atoms, measurementSelection())),
        orbitalMesh: orbital.current.mesh, auxiliaryMesh: auxiliary.current, auxiliaryOpacity: workspace.polyhedraOpacity,
        background: workspace.background, lightIntensity: workspace.lightIntensity, depthOpacity: workspace.depthOpacity,
        camera: renderer.current.getCameraState(), aspect: canvas.current.clientWidth / Math.max(1, canvas.current.clientHeight),
        theme, settings: { material: settings.material, atomMaterial: settings.atomMaterial, opacity: settings.opacity, spinning: settings.spinning },
        labels: [...(settings.labels ? scene.structure.atoms.flatMap((atom, index) => !visibleAtom(index)
          ? [] : [{ text: `${atom.element}${index + 1}`, x: atom.x, y: atom.y, z: atom.z }]) : []), ...(label ? [{ ...label, depthFade: false }] : [])],
      };
    },
  }), []);

  useEffect(() => {
    if (!canvas.current || !host.current) return;
    let observer: ResizeObserver | undefined;
    const element = canvas.current;
    const lost = (event: Event) => {
      event.preventDefault();
      onStatus('error', 'The graphics context was interrupted. Reload the page to restore the viewer.');
    };
    const hidden = () => { if (document.visibilityState === 'hidden') flushCamera(); };
    try {
      const engine = new NativeIboRenderer(element);
      renderer.current = engine;
      engine.setCameraChangeListener(() => {
        current.current.onProjectionChange?.(engine.getCameraState().projection ?? 'orthographic');
        if (!initializingCamera.current) current.current.onCameraChange?.(engine.getCameraState());
        scheduleCameraSave(); drawLabels();
      });
      observer = new ResizeObserver(() => { engine.resize(); engine.render(); drawLabels(); });
      observer.observe(host.current);
      element.addEventListener('webglcontextlost', lost);
      window.addEventListener('pagehide', flushCamera);
      document.addEventListener('visibilitychange', hidden);
    } catch (cause) {
      onStatus('error', `This renderer needs WebGL2. ${cause instanceof Error ? cause.message : 'Enable graphics acceleration in your browser.'}`);
    }
    return () => {
      flushCamera();
      activeCameraKey.current = '';
      moleculeKey.current = '';
      molecule.current = undefined;
      orbital.current = undefined;
      observer?.disconnect();
      element.removeEventListener('webglcontextlost', lost);
      window.removeEventListener('pagehide', flushCamera);
      document.removeEventListener('visibilitychange', hidden);
      // An unmounted canvas is detached by now; a mounted one is reused by the next renderer and needs its context.
      if (element.isConnected) renderer.current?.destroy();
      else renderer.current?.releaseContext();
      renderer.current = null;
    };
  }, [onStatus]);

  useEffect(() => {
    renderer.current?.setTheme(theme);
    renderer.current?.setBackground(workspace.background);
    renderer.current?.setLightIntensity(workspace.lightIntensity);
    renderer.current?.setDepthOpacity(workspace.depthOpacity);
    renderer.current?.render();
    drawLabels();
  }, [theme, workspace.background, workspace.lightIntensity, workspace.depthOpacity, onStatus]);

  useEffect(() => {
    const engine = renderer.current;
    if (!engine || !scene) return;
    onStatus('loading');
    const timer = window.setTimeout(() => {
      try {
        const key = JSON.stringify([scene.key, viewKey, renderQuality, meshWorkspaceKey, settings.colorMode, settings.gradientColors, settings.gradientAxis, settings.gradientReverse, settings.gradientStrength, settings.gradientExtent, settings.atomGradientSource, settings.style, settings.hydrogens,
          settings.atomScale, settings.hydrogenScale, settings.bondScale, settings.bonds, settings.bondStyle,
          settings.atomPalette, settings.atomColor, settings.atomCmap, settings.gradientCmap, settings.elementColors, settings.bondColorMode, settings.bondColor]);
        const newMolecule = moleculeKey.current !== scene.key;
        let changed = false;
        if (molecule.current?.key !== key) {
          const overrides = Object.fromEntries(Object.entries(workspace.atomOverrides).map(([index, style]) => [index, {
            ...(style.color ? { atomColor: style.color, colorMode: 'uniform' as const, elementColors: {} } : {}),
            ...(style.scale ? { relativeScale: style.scale } : {}),
          } satisfies Partial<MoleculeAppearance> & { relativeScale?: number }]));
          const structure = workspace.structureVisible
            ? buildStyledMolecule(scene.structure.atoms, settings, overrides, workspace.hiddenAtoms, renderQuality, workspace.bondDistanceLimit) : emptyMesh();
          const cell = scene.crystal && workspace.cellVisible
            ? buildCellEdges(scene.crystal.cell, workspace.repeats, workspace.cellColor, workspace.cellWidth) : emptyMesh();
          molecule.current = { key, mesh: mergeMeshes(structure, cell) };
          auxiliary.current = workspace.polyhedraVisible
            ? buildCoordinationPolyhedra(scene.structure.atoms, workspace.polyhedraCenters, workspace.polyhedraCutoff,
              workspace.polyhedraColor, [...workspace.hiddenAtoms, ...(!settings.hydrogens
                ? scene.structure.atoms.flatMap((atom, i) => atom.element === 'H' ? [i] : []) : [])]) : emptyMesh();
          changed = true;
        }
        const text = settings.surface ? scene.volume?.cube ?? '' : '';
        if (orbital.current?.text !== text || orbital.current?.isovalue !== settings.isovalue || orbital.current?.quality !== renderQuality) {
          orbital.current = { text, isovalue: settings.isovalue, quality: renderQuality,
            mesh: text && scene.volume ? buildOrbital(scene.volume, settings.isovalue, RENDER_QUALITY_SETTINGS[renderQuality].orbitalRefinement) : EMPTY };
          changed = true;
        }
        const colors = JSON.stringify([settings.positiveColor, settings.negativeColor, settings.orbitalGradient]);
        const colorsChanged = orbital.current!.colors !== colors;
        if (colorsChanged) {
          recolorOrbital(orbital.current!.mesh, settings.positiveColor, settings.negativeColor, settings.orbitalGradient);
          orbital.current!.colors = colors;
        }
        if (changed) {
          engine.setMeshes(molecule.current.mesh, orbital.current!.mesh);
          engine.setAuxiliaryMesh(auxiliary.current, workspace.polyhedraOpacity);
        }
        else if (colorsChanged) engine.setOrbitalColors(orbital.current!.mesh.colors);
        engine.setMaterial(settings.material, settings.opacity, settings.atomMaterial);
        const resetCamera = cameraResetRequest?.key === viewKey
          && (consumedCameraReset.current?.key !== cameraResetRequest.key
            || consumedCameraReset.current?.revision !== cameraResetRequest.revision)
          ? cameraResetRequest : undefined;
        if (newMolecule || resetCamera) {
          initializingCamera.current = true;
          if (resetCamera && activeCameraKey.current === viewKey) cameraDirty.current = false;
          flushCamera();
          activeCameraKey.current = '';
          cameraDirty.current = false;
          moleculeKey.current = scene.key;
          engine.fit();
          engine.orient('default');
          if (resetCamera) {
            if (persistCamera) saveCameraState(cameraStorageKey ?? viewKey, engine.getCameraState());
            consumedCameraReset.current = { ...resetCamera };
          } else {
            const savedView = initialCamera ?? (persistCamera ? loadCameraState(cameraStorageKey ?? viewKey) : undefined);
            if (savedView) engine.restoreCameraState(savedView);
          }
          activeCameraKey.current = cameraStorageKey ?? viewKey;
          initializingCamera.current = false;
          if (initialCamera && !resetCamera) scheduleCameraSave();
        }
        engine.render();
        drawLabels();
        current.current.onProjectionChange?.(engine.getCameraState().projection ?? 'orthographic');
        onStatus('ready', workspace.polyhedraVisible && workspace.polyhedraCenters.length && !auxiliary.current.indices.length
          ? 'No coordination surface: choose a center with at least three noncollinear visible neighbors within the cutoff.' : undefined);
      } catch (cause) {
        initializingCamera.current = false;
        onStatus('error', cause instanceof Error ? cause.message : 'Unable to render this structure.');
      }
    }, 45);
    return () => window.clearTimeout(timer);
  }, [scene, viewKey, renderQuality, initialCamera, persistCamera, cameraStorageKey, cameraResetRequest?.key, cameraResetRequest?.revision, meshWorkspaceKey, settings.colorMode, settings.gradientColors, settings.gradientAxis, settings.gradientReverse, settings.gradientStrength, settings.gradientExtent, settings.atomGradientSource,
    settings.isovalue, settings.opacity, settings.surface, settings.hydrogens, settings.style,
    settings.atomScale, settings.hydrogenScale, settings.bondScale, settings.bonds, settings.bondStyle,
    settings.atomPalette, settings.atomColor, settings.atomCmap, settings.gradientCmap, settings.elementColors, settings.bondColorMode, settings.bondColor,
    settings.atomMaterial, settings.material, settings.positiveColor, settings.negativeColor, settings.orbitalGradient, onStatus]);

  useEffect(() => { renderer.current?.setInteractionMode(interactionMode); }, [interactionMode, onStatus]);

  useEffect(() => {
    renderer.current?.setSpinning(settings.spinning);
  }, [settings.spinning]);

  useEffect(() => {
    let frame = 0;
    function updateLabels() { drawLabels(); frame = requestAnimationFrame(updateLabels); }
    drawLabels();
    if (settings.labels || selectedAtoms.length) frame = requestAnimationFrame(updateLabels);
    return () => cancelAnimationFrame(frame);
  }, [settings.labels, selectedAtoms, interactionMode, workspace.structureVisible, workspace.hiddenAtoms]);

  return <div ref={host} className="molecule-canvas" role="img" aria-label="Interactive molecular structure and orbital isosurfaces"
    onPointerDown={event => { if (event.button === 0) pointerStart.current = { x: event.clientX, y: event.clientY, id: event.pointerId }; }}
    onPointerCancel={() => { pointerStart.current = undefined; }}
    onPointerUp={event => {
      const start = pointerStart.current; pointerStart.current = undefined;
      const state = current.current;
      if (!start || start.id !== event.pointerId || state.interactionMode === 'rotate'
        || Math.hypot(start.x - event.clientX, start.y - event.clientY) >= 5 || !canvas.current) return;
      const rect = canvas.current.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      let picked: number | undefined, closest = Infinity;
      state.scene?.structure.atoms.forEach((atom, index) => {
        if (!visibleAtom(index)) return;
        const radius = moleculeAtomDrawRadius(atom, state.settings, state.workspace.atomOverrides[index]?.scale);
        const distance = renderer.current?.pickSphere(atom, radius, x, y);
        if (distance !== undefined && distance < closest) { closest = distance; picked = index; }
      });
      if (picked === undefined) picked = pickProjectedAtom(projectedAtoms().filter(atom => atom.radius < 6), x, y);
      state.onAtomPick?.(picked ?? -1, state.interactionMode === 'measure' || event.shiftKey || event.ctrlKey || event.metaKey);
    }}>
    <canvas ref={canvas} className="native-gl-canvas" style={{ cursor: interactionMode === 'rotate' ? 'grab' : 'crosshair' }} aria-hidden="true" />
    <canvas ref={labels} className="atom-label-canvas" aria-hidden="true" />
  </div>;
});
