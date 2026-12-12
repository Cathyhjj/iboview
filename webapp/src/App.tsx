import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Atom, Upload, Download, ChevronRight, RotateCcw, Play, Pause, Plus, Minus,
  Eye, SlidersHorizontal, X, FileText, Info, Hexagon, Layers3, ArrowUpRight,
  Undo2, Redo2, PanelLeftClose, PanelRightClose, Ruler, Check, MousePointer2, LoaderCircle, ShieldCheck, Moon, Sun, Save, Copy, Trash2, FolderOpen,
} from 'lucide-react';
import { InteractiveExportControl } from './components/InteractiveExportControl';
import { McpControl } from './components/McpControl';
import { useMcp } from './mcp/useMcp';
import { MoleculeViewer, type CameraResetRequest, type ViewerHandle } from './components/NativeMoleculeViewer';
import { OrbitalColorControl } from './components/OrbitalColorControl';
import { MolecularAppearanceControl } from './components/MolecularAppearanceControl';
import { RenderQualityControl } from './components/RenderQualityControl';
import { loadRenderQuality, saveRenderQuality } from './lib/render-quality-storage';
import { ProjectLibrary } from './components/ProjectLibrary';
import { DEFAULT_MOLECULE_APPEARANCE, normalizeMoleculeAppearance, readMoleculeAppearance } from './lib/molecule-appearance';
import { formulaFor, parseCube, parseXYZ, type ParsedCube } from './lib/importers';
import { DEFAULT_ORBITAL_COLORS, orbitalPhaseColors } from './lib/orbital-colors';
import { loadOrbitalColors } from './lib/orbital-color-storage';
import { DEFAULT_DISPLAY_PREFERENCES, loadDisplayPreferences } from './lib/display-preferences';
import { applyMoleculeViewPreferences, loadMoleculeViewPreferences, moleculeViewPreferences, saveMoleculeViewPreferences } from './lib/molecule-view-preferences';
import { defaultMoleculeSettings, importedOrbitalRange } from './lib/molecule-defaults';
import { loadDemoOrbital, loadDemoSelection, loadRememberedDemo, saveDemoSelection } from './lib/demo-selection-storage';
import { cameraKeyForStructure } from './lib/camera-storage';
import { loadOrbitalSurfacePreferences, restoreOrbitalSurfacePreferences, saveOrbitalSurfacePreferences } from './lib/orbital-surface-storage';
import { assetURL, createDemoLoader, DEMOS, demoManifestURL, orbitalKind } from './lib/demos';
import { MAX_PROJECT_BYTES, parseProject, projectFileName, serializeProject, type ProjectSnapshot } from './lib/project';
import { browserProjectName, savedProjectStore, type SavedProjectSummary } from './lib/saved-projects';
import { applyAppearanceConfig, configFileName, MAX_CONFIG_BYTES, parseAppearanceConfig, serializeAppearanceConfig } from './lib/appearance-config';
import { canonicalConfigContents, loadSavedConfigs, savedConfigName, saveSavedConfigs, SAVED_CONFIGS_STORAGE_KEY,
  uniqueSavedConfigName, upsertSavedConfig } from './lib/saved-configs';
import { chooseOpenFile, chooseProjectFile, downloadProject, ensureProjectWritePermission, isFilePickerCancellation,
  supportsOpenPicker, supportsSavePicker, writeProjectFile, type ProjectFileHandle } from './lib/project-files';
import type { CameraState, CameraProjection } from './lib/camera-state';
import type { DemoManifest, DisplaySettings, Scene } from './types';
import { parseCrystal, expandCrystal } from './lib/crystal';
import { DepthOpacityControl } from './components/DepthOpacityControl';
import { normalizeWorkspace, remapWorkspace, measurement, type WorkspaceState } from './lib/workspace-state';
import { SceneObjects, SelectionTools, LocalAppearance, CrystalTools, PolyhedraTools, type ObjectTarget } from './components/StructureTools';
import { ComparisonStudio, type ResearchView } from './components/ComparisonStudio';
import { NamedViewsControl } from './components/NamedViewsControl';
import { CoordinationTool } from './components/CoordinationTool';
import { TrajectoryControls } from './components/TrajectoryControls';
import { parseXYZTrajectory, TRAJECTORY_EXAMPLE } from './lib/trajectory';
import { atomCenter, loadNamedViews, saveNamedViews, type NamedView } from './lib/research-views';
import './components/research.css';
import './components/demo-selector.css';
import './components/project-controls.css';
import './components/png-export.css';
import './components/config-controls.css';
import './components/isovalue-slider.css';

const PNG_TRANSPARENCY_STORAGE_KEY = 'iboview-png-transparent-background-v1';
const PNG_SCALE_STORAGE_KEY = 'iboview-png-scale-v1';
const PNG_CROP_STORAGE_KEY = 'iboview-png-crop-transparent-v1';
const pngScaleValue = (value: string | null): 1 | 2 | 4 => value === '1' ? 1 : value === '2' ? 2 : 4;
const DEFAULTS: DisplaySettings = {
  ...DEFAULT_MOLECULE_APPEARANCE,
  ...DEFAULT_DISPLAY_PREFERENCES,
  isovalue: 0.045, surface: true, spinning: false,
  ...orbitalPhaseColors(DEFAULT_ORBITAL_COLORS),
};
const formatValue = (value: number) => value > 0 && (value < 0.001 || value >= 100) ? value.toExponential(2) : value.toFixed(3);

function Formula({ value }: { value: string }) {
  return <>{value.split(/(\d+)/).map((part, i) => /^\d+$/.test(part) ? <sub key={i}>{part}</sub> : part)}</>;
}

function Toggle({ label, checked, onChange, disabled = false }: {
  label: string; checked: boolean; onChange: () => void; disabled?: boolean;
}) {
  return <button className="toggle-row" role="switch" aria-checked={checked} disabled={disabled} onClick={onChange}>
    <span>{label}</span><span className={`switch ${checked ? 'on' : ''}`} aria-hidden="true"><span /></span>
  </button>;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const [manifest, setManifest] = useState<DemoManifest>();
  const [scene, setScene] = useState<Scene>();
  const [renderQuality, setRenderQuality] = useState(loadRenderQuality);
  const [projection, setProjection] = useState<CameraProjection>('orthographic');
  const [settings, setSettings] = useState<DisplaySettings>(() => ({ ...DEFAULTS, ...readMoleculeAppearance(), ...loadDisplayPreferences() }));
  const surfaceKey = useMemo(() => scene ? cameraKeyForStructure(scene.structure.atoms) : undefined, [scene?.structure]);
  const hasVolume = !!scene?.volume;
  const [appearanceTab, setAppearanceTab] = useState<ObjectTarget>('molecule');
  const [colors, setColors] = useState(() => loadOrbitalColors());
  const [workspace, setWorkspace] = useState(() => normalizeWorkspace(null));
  const [selectedAtoms, setSelectedAtoms] = useState<number[]>([]);
  const [namedViews, setNamedViews] = useState<NamedView[]>([]);
  const namedViewsKey = useRef('');
  useEffect(() => {
    if (surfaceKey && namedViewsKey.current !== surfaceKey) {
      namedViewsKey.current=surfaceKey;setNamedViews(loadNamedViews(surfaceKey));
    }
  },[surfaceKey]);
  function changeNamedViews(views:NamedView[]) {
    setNamedViews(views);
    if(surfaceKey)try{saveNamedViews(surfaceKey,views);}catch{setError('Views are available in this session; browser storage is full. Save a project to retain them.');}
  }
  const [interactionMode, setInteractionMode] = useState<'rotate' | 'select' | 'measure'>('rotate');
  const [pauseRequest, setPauseRequest] = useState(0);
  const [inspectorTab, setInspectorTab] = useState<'object' | 'scene'>('object');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const exportDialog = useRef<HTMLDialogElement>(null);
  const [exportDimensions, setExportDimensions] = useState<[number, number]>([0, 0]);
  const renderedScene = useMemo(() => scene?.crystal
    ? { ...scene, structure: expandCrystal(scene.crystal, workspace.repeats) }
    : scene?.trajectory ? { ...scene, structure:scene.trajectory.frames[scene.trajectoryFrame ?? 0] } : scene, [scene, workspace.repeats[0], workspace.repeats[1], workspace.repeats[2]]);
  const changeFrame=useCallback((index:number)=>{
    setScene(previous=>previous?.trajectory ? {...previous,trajectoryFrame:Math.max(0,Math.min(previous.trajectory.frames.length-1,index))} : previous);
    setRenderStatus('loading');
  },[]);
  type EditSnapshot = { settings: DisplaySettings; colors: typeof colors; workspace: WorkspaceState; theme: typeof theme };
  const history = useRef<EditSnapshot[]>([]), future = useRef<EditSnapshot[]>([]);
  const previousEdit = useRef<{ key?: string; text: string; value: EditSnapshot } | undefined>(undefined);
  const historyApplying = useRef(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const editState = JSON.stringify({ settings, colors, workspace, theme });
  useEffect(() => {
    const value = JSON.parse(editState) as EditSnapshot;
    const previous = previousEdit.current;
    if (!previous || previous.key !== scene?.key) { history.current = []; future.current = []; }
    else if (!historyApplying.current && previous.text !== editState) {
      history.current = [...history.current.slice(-59), previous.value]; future.current = [];
    }
    historyApplying.current = false;
    previousEdit.current = { key: scene?.key, text: editState, value };
    setHistoryRevision(n => n + 1);
  }, [editState, scene?.key]);
  function restoreEdit(direction: 'undo' | 'redo') {
    const source = direction === 'undo' ? history.current : future.current;
    const destination = direction === 'undo' ? future.current : history.current;
    const value = source.pop();
    if (!value) return;
    if (scene?.crystal && renderedScene && value.workspace.repeats.join() !== workspace.repeats.join()) {
      const atoms = expandCrystal(scene.crystal, value.workspace.repeats).atoms;
      setSelectedAtoms(remapWorkspace({ ...workspace, hiddenAtoms: selectedAtoms }, renderedScene.structure.atoms, atoms).hiddenAtoms);
      setCameraResetRequest({ key: cameraKeyForStructure(atoms), revision: Date.now() });
    }
    destination.push(JSON.parse(editState)); historyApplying.current = true;
    if (hasVolume && surfaceKey) saveOrbitalSurfacePreferences(surfaceKey, value.settings);
    setSettings(value.settings); setColors(value.colors); setWorkspace(value.workspace); setTheme(value.theme);
  }
  function changeWorkspace(patch: Partial<WorkspaceState>) {
    setWorkspace(previous => normalizeWorkspace({ ...previous, ...patch }, renderedScene?.structure.atoms.length));
  }
  function selectAtoms(indices: number[]) {
    setSelectedAtoms(indices); setAppearanceTab('molecule'); setInspectorTab('object'); setRightCollapsed(false);
  }
  function chooseTarget(target: ObjectTarget) {
    setAppearanceTab(target); setInspectorTab('object'); setRightCollapsed(false);
    if (target !== 'molecule') setSelectedAtoms([]);
  }
  function changeRepeats(repeats: [number, number, number]) {
    if (!scene?.crystal || !renderedScene) return;
    try {
      const structure = expandCrystal(scene.crystal, repeats);
      const next = remapWorkspace(workspace, renderedScene.structure.atoms, structure.atoms);
      const selection = remapWorkspace({ ...workspace, hiddenAtoms: selectedAtoms }, renderedScene.structure.atoms, structure.atoms).hiddenAtoms;
      setWorkspace({ ...next, repeats }); setSelectedAtoms(selection); setError('');
      setCameraResetRequest({ key: cameraKeyForStructure(structure.atoms), revision: Date.now() });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to expand this crystal.'); }
  }
  function exportSelection() {
    const atoms = selectedAtoms.map(index => renderedScene?.structure.atoms[index]).filter(atom => !!atom);
    if (!atoms.length) return;
    const text = `${atoms.length}\nSelected atoms from ${scene?.name} · Å\n${atoms.map(atom => `${atom.element} ${atom.x} ${atom.y} ${atom.z}`).join('\n')}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a'); link.href = url; link.download = `${scene?.name ?? 'structure'}-selection.xyz`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const [appearanceFallback] = useState(() => moleculeViewPreferences(settings, colors));
  const [busy, setBusy] = useState(true);
  const [resettingMolecule, setResettingMolecule] = useState(false);
  const [error, setError] = useState('');
  const [renderError, setRenderError] = useState('');
  const [renderNotice, setRenderNotice] = useState('');
  const [renderStatus, setRenderStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pendingId, setPendingId] = useState('');
  const [pendingDemo, setPendingDemo] = useState('');
  const [toast, setToast] = useState('');
  const [transparentBackground, setTransparentBackground] = useState(() => {
    try { return localStorage.getItem(PNG_TRANSPARENCY_STORAGE_KEY) !== 'false'; }
    catch { return true; }
  });
  const [pngScale, setPngScale] = useState<1 | 2 | 4>(() => {
    try { return pngScaleValue(localStorage.getItem(PNG_SCALE_STORAGE_KEY)); }
    catch { return 4; }
  });
  const [cropTransparent, setCropTransparent] = useState(() => {
    try { return localStorage.getItem(PNG_CROP_STORAGE_KEY) === 'true'; }
    catch { return false; }
  });
  const [saving, setSaving] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [saveName, setSaveName] = useState('');
  const [saveAsNew, setSaveAsNew] = useState(false);
  const [projectSaveError, setProjectSaveError] = useState('');
  const [browserProjectId, setBrowserProjectId] = useState<string>();
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectLibraryBusy, setProjectLibraryBusy] = useState(false);
  const [projectLibraryError, setProjectLibraryError] = useState('');
  const [configName, setConfigName] = useState('My appearance');
  const [configBusy, setConfigBusy] = useState(false);
  const [savedConfigs, setSavedConfigs] = useState(() => loadSavedConfigs());
  const [selectedConfigName, setSelectedConfigName] = useState('');
  const [configError, setConfigError] = useState('');
  const [removeConfigName, setRemoveConfigName] = useState('');
  const [initialCamera, setInitialCamera] = useState<CameraState>();
  const [cameraResetRequest, setCameraResetRequest] = useState<CameraResetRequest>();
  const input = useRef<HTMLInputElement>(null);
  const viewer = useRef<ViewerHandle>(null);
  const about = useRef<HTMLDialogElement>(null);
  const saveDialog = useRef<HTMLDialogElement>(null);
  const projectLibraryDialog = useRef<HTMLDialogElement>(null);
  const configDialog = useRef<HTMLDialogElement>(null);
  const removeConfigDialog = useRef<HTMLDialogElement>(null);
  const configInput = useRef<HTMLInputElement>(null);
  const projectHandle = useRef<ProjectFileHandle | undefined>(undefined);
  const embeddedDemo = useRef<{ manifest: DemoManifest; volumes: Record<string, ParsedCube>; key: string } | undefined>(undefined);
  const fileOperation = useRef(false);
  const resetCompletion = useRef(false);
  const request = useRef(0);
  const projectListRequest = useRef(0);
  const loadDemo = useRef(createDemoLoader());

  const refreshSavedProjects = useCallback(async () => {
    const ticket = ++projectListRequest.current;
    setProjectsLoading(true);
    setProjectLibraryError('');
    try {
      const projects = await savedProjectStore.list();
      if (ticket === projectListRequest.current) setSavedProjects(projects);
    } catch (cause) {
      if (ticket === projectListRequest.current) setProjectLibraryError(cause instanceof Error ? cause.message : 'Saved projects could not be loaded.');
    } finally {
      if (ticket === projectListRequest.current) setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSavedProjects();
    return () => { projectListRequest.current++; };
  }, [refreshSavedProjects]);

  function rememberSavedProject(project: SavedProjectSummary) {
    projectListRequest.current++;
    setProjectsLoading(false);
    setProjectLibraryError('');
    setSavedProjects(previous => [project, ...previous.filter(item => item.id !== project.id)]);
    setBrowserProjectId(project.id);
    setProjectName(project.name);
  }

  function restoreProject(project: ProjectSnapshot, name: string, key: string, id?: string, handle?: ProjectFileHandle) {
    setCameraResetRequest(undefined);
    embeddedDemo.current = project.manifest && project.volumes
      ? { manifest: project.manifest, volumes: project.volumes, key } : undefined;
    projectHandle.current = handle;
    setBrowserProjectId(id);
    setProjectName(name);
    setManifest(project.manifest);
    const viewKey=cameraKeyForStructure(project.scene.structure.atoms);
    namedViewsKey.current=viewKey;
    setNamedViews(project.namedViews ?? loadNamedViews(viewKey));
    setInitialCamera(project.camera);
    setColors(project.colors);
    setSettings(project.settings);
    setWorkspace(normalizeWorkspace(project.workspace)); setSelectedAtoms([]); setAppearanceTab('molecule');
    if (project.scene.volume) saveOrbitalSurfacePreferences(cameraKeyForStructure(project.scene.structure.atoms), project.settings);
    setTheme(project.theme);
    setScene({ ...project.scene, key });
    setRenderStatus('loading');
  }

  async function openSavedProject(id: string) {
    if (fileOperation.current || resettingMolecule) return;
    const ticket = ++request.current;
    fileOperation.current = true;
    setProjectLibraryBusy(true);
    setBusy(true);
    setProjectLibraryError('');
    setError('');
    setPendingId('');
    setPendingDemo('');
    try {
      const stored = await savedProjectStore.get(id);
      if (!stored) throw new Error('This project is no longer in this browser. Refresh the project list.');
      const project = parseProject(stored.contents);
      if (ticket !== request.current) return;
      restoreProject(project, stored.name, `browser-project-${ticket}`, stored.id);
      projectLibraryDialog.current?.close();
      setToast(`Opened “${stored.name}” from this browser.`);
    } catch (cause) {
      setProjectLibraryError(cause instanceof Error ? cause.message : 'The saved project could not be opened.');
    } finally {
      if (ticket === request.current) setBusy(false);
      setProjectLibraryBusy(false);
      fileOperation.current = false;
    }
  }

  async function deleteSavedProject(id: string) {
    if (fileOperation.current) return;
    fileOperation.current = true;
    setProjectLibraryBusy(true);
    setProjectLibraryError('');
    try {
      await savedProjectStore.remove(id);
      projectListRequest.current++;
      setProjectsLoading(false);
      setSavedProjects(previous => previous.filter(project => project.id !== id));
      if (browserProjectId === id) setBrowserProjectId(undefined);
      setToast('Removed the saved project. Your current view is still open.');
    } catch (cause) {
      setProjectLibraryError(cause instanceof Error ? cause.message : 'The saved project could not be removed.');
    } finally {
      setProjectLibraryBusy(false);
      fileOperation.current = false;
    }
  }

  const currentConfigContents = useMemo(() => {
    try { return canonicalConfigContents(serializeAppearanceConfig({ settings, colors, theme })); }
    catch { return ''; }
  }, [settings, colors, theme]);
  const matchingConfigs = savedConfigs.filter(config => config.contents === currentConfigContents);
  const selectedConfig = matchingConfigs.find(config => config.name === selectedConfigName) ?? matchingConfigs[0];
  const replacingConfig = savedConfigs.some(config => config.name === savedConfigName(configName));

  useEffect(() => {
    if (selectedConfig) {
      setSelectedConfigName(selectedConfig.name);
      setConfigName(selectedConfig.name);
    }
  }, [selectedConfig?.name]);

  useEffect(() => {
    const refreshConfigs = (event: StorageEvent) => {
      if (event.key === SAVED_CONFIGS_STORAGE_KEY || event.key === null) setSavedConfigs(loadSavedConfigs());
    };
    window.addEventListener('storage', refreshConfigs);
    return () => window.removeEventListener('storage', refreshConfigs);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#17171c' : '#faf9f5');
    try { localStorage.setItem('iboview-theme', theme); } catch { /* Storage may be unavailable in private sessions. */ }
  }, [theme]);

  useEffect(() => {
    try { localStorage.setItem(PNG_TRANSPARENCY_STORAGE_KEY, String(transparentBackground)); }
    catch { /* Keep export usable when browser storage is unavailable. */ }
  }, [transparentBackground]);

  useEffect(() => {
    try { localStorage.setItem(PNG_SCALE_STORAGE_KEY, String(pngScale)); }
    catch { /* Keep export usable when browser storage is unavailable. */ }
  }, [pngScale]);

  useEffect(() => {
    try { localStorage.setItem(PNG_CROP_STORAGE_KEY, String(cropTransparent)); }
    catch { /* Keep export usable when browser storage is unavailable. */ }
  }, [cropTransparent]);

  const { isovalue, surface } = settings;
  useEffect(() => {
    if (hasVolume && surfaceKey && !loadOrbitalSurfacePreferences(surfaceKey)) {
      saveOrbitalSurfacePreferences(surfaceKey, { isovalue, surface });
    }
  }, [surfaceKey, hasVolume, isovalue, surface]);

  const savedViewAppearance = JSON.stringify(moleculeViewPreferences(settings, colors));
  useEffect(() => {
    if (surfaceKey) saveMoleculeViewPreferences(surfaceKey, JSON.parse(savedViewAppearance));
  }, [surfaceKey, scene?.key, savedViewAppearance]);

  function changeSettings(patch: Partial<DisplaySettings>) {
    if (('isovalue' in patch || 'surface' in patch) && hasVolume && surfaceKey) {
      saveOrbitalSurfacePreferences(surfaceKey, { ...settings, ...patch });
    }
    setSettings(previous => ({ ...previous, ...patch }));
  }
  const update = <K extends keyof DisplaySettings,>(key: K, value: DisplaySettings[K]) => changeSettings({ [key]: value });
  const onRenderStatus = useCallback((status: 'loading' | 'ready' | 'error', message?: string) => {
    setRenderStatus(status);
    setRenderError(status === 'error' ? message ?? '' : '');
    setRenderNotice(status === 'ready' ? message ?? '' : '');
    if (status !== 'loading') {
      setResettingMolecule(false);
      if (status === 'ready' && resetCompletion.current) {
        setToast('Current molecule reset to defaults. Other molecules’ saved settings are unchanged.');
      }
      resetCompletion.current = false;
    }
  }, []);

  async function showDemo(id = 'benzene', orbitalId?: string, canApply?: () => boolean, bundled = false) {
    if (fileOperation.current || resettingMolecule) return;
    setCameraResetRequest(undefined);
    const ticket = ++request.current;
    const rememberedOrbital = orbitalId ?? loadDemoOrbital(id);
    setBusy(true);
    setError('');
    setPendingId(rememberedOrbital ?? '');
    setPendingDemo(id);
    try {
      const embedded = embeddedDemo.current;
      if (!bundled && embedded?.manifest.id === id && scene) {
        const chosen = embedded.manifest.orbitals.find(item => item.id === (orbitalId ?? scene.orbital?.id ?? embedded.manifest.defaultOrbitalId));
        if (!chosen || !embedded.volumes[chosen.id]) throw new Error('The project does not contain this orbital.');
        setScene({ ...scene, key: embedded.key, volume: embedded.volumes[chosen.id], orbital: chosen });
        setRenderStatus('loading');
        return;
      }
      const { manifest: data, orbital: chosen, structure, volume } = orbitalId === undefined
        ? await loadRememberedDemo(loadDemo.current, { demoId: id, orbitalId: rememberedOrbital })
        : await loadDemo.current(id, orbitalId);
      if (ticket !== request.current || (canApply && !canApply())) return;
      if (scene?.kind !== 'demo' || manifest?.id !== id || (bundled && embedded)) {
        setWorkspace(normalizeWorkspace(null)); setSelectedAtoms([]); setAppearanceTab('molecule');
        projectHandle.current = undefined;
        embeddedDemo.current = undefined;
        setBrowserProjectId(undefined);
        setProjectName('');
        setInitialCamera(undefined);
      }
      saveDemoSelection({ demoId: data.id, orbitalId: chosen.id });
      setManifest(data);
      setScene({ key: `${data.id}-demo`, name: data.name, formula: data.formula, structure, volume,
        kind: 'demo', fileName: data.source.file.split('/').pop()!, orbital: chosen });
      const key = cameraKeyForStructure(structure.atoms);
      const savedSurface = loadOrbitalSurfacePreferences(key);
      const savedAppearance = loadMoleculeViewPreferences(key) ?? appearanceFallback;
      if (surfaceKey !== key) setColors(savedAppearance.colors);
      setSettings(previous => ({ ...(surfaceKey === key ? previous : applyMoleculeViewPreferences(previous, savedAppearance)),
        ...restoreOrbitalSurfacePreferences(hasVolume && surfaceKey === key ? previous : savedSurface,
          { surface: true, isovalue: chosen.isovalue }, { min: data.isovalueMin ?? 0.015, max: 0.12 }),
        spinning: scene?.key === `${data.id}-demo` ? previous.spinning : false }));
      setRenderStatus('loading');
    } catch (cause) {
      if (ticket === request.current) setError(cause instanceof Error ? cause.message : 'The demo could not be loaded.');
    } finally {
      if (ticket === request.current) { setBusy(false); setPendingId(''); setPendingDemo(''); }
    }
  }

  async function resetCurrentMolecule() {
    if (!scene || !surfaceKey || busy || saving || configBusy || fileOperation.current || renderStatus !== 'ready') return;
    const ticket = ++request.current;
    setCameraResetRequest(undefined);
    setBusy(true);
    setError('');
    try {
      let nextScene = scene.trajectory ? {...scene,trajectoryFrame:0} : scene;
      let nextManifest = manifest;
      const embedded = embeddedDemo.current;
      if (scene.kind === 'demo' && manifest) {
        setPendingId(manifest.defaultOrbitalId);
        if (embedded?.key === scene.key) {
          const chosen = embedded.manifest.orbitals.find(item => item.id === embedded.manifest.defaultOrbitalId);
          if (!chosen || !embedded.volumes[chosen.id]) throw new Error('The project does not contain its default orbital.');
          nextScene = { ...scene, volume: embedded.volumes[chosen.id], orbital: chosen };
        } else {
          const loaded = await loadDemo.current(manifest.id, manifest.defaultOrbitalId);
          nextManifest = loaded.manifest;
          nextScene = { ...scene, structure: loaded.structure, volume: loaded.volume, orbital: loaded.orbital };
        }
      }
      if (ticket !== request.current) return;
      const defaults = defaultMoleculeSettings(nextScene, nextManifest);
      const key = cameraKeyForStructure(nextScene.structure.atoms);
      setResettingMolecule(true);
      resetCompletion.current = true;
      saveMoleculeViewPreferences(key, moleculeViewPreferences(defaults.settings, defaults.colors));
      saveOrbitalSurfacePreferences(key, defaults.settings);
      if (nextScene.kind === 'demo' && nextManifest && !embedded) {
        saveDemoSelection({ demoId: nextManifest.id, orbitalId: nextScene.orbital?.id });
      }
      setInitialCamera(undefined);
      setColors(defaults.colors);
      setSettings(defaults.settings);
      setWorkspace(normalizeWorkspace(null)); setSelectedAtoms([]);
      setManifest(nextManifest);
      setScene(nextScene);
      setCameraResetRequest({ key, revision: ticket });
      setRenderStatus('loading');
    } catch (cause) {
      if (ticket === request.current) setError(cause instanceof Error ? cause.message : 'The molecule settings could not be reset.');
    } finally {
      if (ticket === request.current) { setBusy(false); setPendingId(''); }
    }
  }

  useEffect(() => {
    const saved = loadDemoSelection();
    void showDemo(saved.demoId);
    return () => { request.current++; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function loadCrystalExample(canApply?: () => boolean) {
    const cif = `data_NaCl
_cell_length_a 5.6402
_cell_length_b 5.6402
_cell_length_c 5.6402
_cell_angle_alpha 90
_cell_angle_beta 90
_cell_angle_gamma 90
_space_group_name_H-M_alt 'P 1'
loop_
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
Na 0 0 0
Na 0 .5 .5
Na .5 0 .5
Na .5 .5 0
Cl .5 0 0
Cl 0 .5 0
Cl 0 0 .5
Cl .5 .5 .5
`;
    await importFile(new File([cif], 'NaCl.cif', { type: 'text/plain' }), undefined, false, canApply);
    if (canApply && !canApply()) return;
    setWorkspace(previous => ({ ...previous, bondDistanceLimit: 3, polyhedraCutoff: 3 }));
  }

  async function importFile(file?: File, handle?: ProjectFileHandle, fromPicker = false, canApply?: () => boolean) {
    if (!file || resettingMolecule || (fileOperation.current && !fromPicker)) return;
    setCameraResetRequest(undefined);
    fileOperation.current = true;
    const ticket = ++request.current;
    setBusy(true);
    setError('');
    setPendingId('');
    setPendingDemo('');
    try {
      const extension = file.name.split('.').pop()?.toLowerCase();
      if (extension === 'json') {
        if (file.size > MAX_PROJECT_BYTES) throw new Error('This project is too large to open. The limit is 200 MB.');
        const contents = await file.text();
        const project = parseProject(contents);
        if (ticket !== request.current) return;
        restoreProject(project, file.name, `project-${ticket}`, undefined, handle);
        try {
          const name = browserProjectName(file.name);
          const byteLength = new TextEncoder().encode(contents).byteLength;
          const projects = await savedProjectStore.list();
          let duplicate: SavedProjectSummary | undefined;
          for (const candidate of projects.filter(item => item.name === name && item.byteLength === byteLength)) {
            if ((await savedProjectStore.get(candidate.id))?.contents === contents) { duplicate = candidate; break; }
          }
          const stored = duplicate ?? await savedProjectStore.save({ name, contents,
            formula: project.scene.formula, kind: project.scene.kind,
            orbitalCount: project.manifest?.orbitals.length ?? (project.scene.volume ? 1 : 0) });
          if (ticket === request.current) {
            rememberSavedProject(stored);
            setToast(`Opened “${stored.name}” and added it to Projects.`);
          }
        } catch (cause) {
          setError(`Project opened, but could not be saved in this browser. ${cause instanceof Error ? cause.message : 'Browser storage is unavailable.'}`);
        }
        return;
      }
      if (file.size > 35 * 1024 * 1024) throw new Error('This preview supports molecular files up to 35 MB. Use a smaller Cube grid.');
      const isCrystal = ['cif', 'vasp', 'poscar'].includes(extension ?? '') || /^(POSCAR|CONTCAR)$/i.test(file.name);
      if (!isCrystal && !['cube', 'cub', 'xyz'].includes(extension ?? '')) throw new Error('Open an IboView project, XYZ, Cube, CIF or POSCAR file.');
      const text = await file.text();
      if (canApply && !canApply()) return;
      const crystal = isCrystal ? parseCrystal(text, extension === 'cif' ? 'cif' : 'poscar') : undefined;
      const volume = !isCrystal && extension !== 'xyz' ? parseCube(text) : undefined;
      const frames = !isCrystal && extension === 'xyz' ? parseXYZTrajectory(text) : undefined;
      const trajectory = frames && frames.frames.length > 1 ? frames : undefined;
      const structure = crystal ? expandCrystal(crystal, [1, 1, 1]) : volume ?? frames?.frames[0] ?? parseXYZ(text);
      if (ticket !== request.current || (canApply && !canApply())) return;
      projectHandle.current = undefined;
      embeddedDemo.current = undefined;
      setBrowserProjectId(undefined);
      setProjectName('');
      setManifest(undefined);
      setInitialCamera(undefined);
      setScene({ key: `local-${ticket}`, name: file.name.replace(/\.[^.]+$/, ''), fileName: file.name,
        kind: crystal ? 'crystal' : volume ? 'cube' : 'xyz', formula: formulaFor(structure.atoms), structure, volume, crystal, trajectory, trajectoryFrame:0 });
      setWorkspace(normalizeWorkspace(null)); setSelectedAtoms([]); setAppearanceTab('molecule');
      const peak = volume ? Math.max(Math.abs(volume.range[0]), Math.abs(volume.range[1])) : 0;
      const range = importedOrbitalRange(peak);
      const key = cameraKeyForStructure(structure.atoms);
      const savedSurface = volume ? loadOrbitalSurfacePreferences(key) : undefined;
      const savedAppearance = loadMoleculeViewPreferences(key) ?? appearanceFallback;
      if (surfaceKey !== key) setColors(savedAppearance.colors);
      const defaultSurface = { surface: true, isovalue: volume
        ? Math.max(range.min, Math.min(range.max, Math.min(0.045, peak * 0.2) || 0.045)) : 0.045 };
      setSettings(previous => ({ ...(surfaceKey === key ? previous : applyMoleculeViewPreferences(DEFAULTS, savedAppearance)),
        spinning: false,
        ...restoreOrbitalSurfacePreferences(volume && hasVolume && surfaceKey === key ? previous : savedSurface,
          defaultSurface, range) }));
      setRenderStatus('loading');
    } catch (cause) {
      if (ticket === request.current) setError(cause instanceof Error ? cause.message : 'This file could not be opened.');
    } finally {
      if (ticket === request.current) setBusy(false);
      if (!fromPicker) fileOperation.current = false;
      if (input.current) input.current.value = '';
    }
  }

  async function openFile() {
    if (fileOperation.current) return;
    if (!supportsOpenPicker()) { input.current?.click(); return; }
    fileOperation.current = true;
    try {
      const { file, handle } = await chooseOpenFile();
      await importFile(file, handle, true);
    } catch (cause) {
      if (!isFilePickerCancellation(cause)) setError(cause instanceof Error ? cause.message : 'This file could not be opened.');
    } finally { fileOperation.current = false; }
  }

  function projectSnapshot(): ProjectSnapshot {
    const camera = viewer.current?.getCameraState();
    if (!scene || !camera) throw new Error('The view is not ready to save. Wait for the molecule to finish rendering.');
    return { scene, settings: viewerSettings, colors, camera, theme, workspace, namedViews, manifest: scene.kind === 'demo' ? manifest : undefined };
  }

  async function projectContents(snapshot: ProjectSnapshot) {
    const existingDemo = embeddedDemo.current;
    const volumes: Record<string, ParsedCube> = Object.create(null);
    if (snapshot.manifest) {
      for (const orbital of snapshot.manifest.orbitals) {
        volumes[orbital.id] = existingDemo?.volumes[orbital.id]
          ?? (orbital.id === snapshot.scene.orbital?.id ? snapshot.scene.volume : undefined)
          ?? (await loadDemo.current(snapshot.manifest.id, orbital.id)).volume;
      }
    }
    return { contents: serializeProject({ ...snapshot, volumes: snapshot.manifest ? volumes : undefined }), volumes };
  }

  async function saveProject(asNew = false, name?: string) {
    if (!scene || busy || renderStatus !== 'ready' || fileOperation.current) return;
    if (name === undefined && (asNew || !browserProjectId)) {
      setSaveName(`${browserProjectName(projectName || scene.name)}${asNew && browserProjectId ? ' copy' : ''}`);
      setSaveAsNew(asNew);
      setProjectSaveError('');
      saveDialog.current?.showModal();
      return;
    }
    fileOperation.current = true;
    setSaving(true);
    setError('');
    setProjectSaveError('');
    try {
      const snapshot = projectSnapshot();
      const { contents, volumes } = await projectContents(snapshot);
      const stored = await savedProjectStore.save({ id: asNew ? undefined : browserProjectId,
        name: browserProjectName(name || projectName || scene.name), contents,
        formula: snapshot.scene.formula, kind: snapshot.scene.kind,
        orbitalCount: snapshot.manifest?.orbitals.length ?? (snapshot.scene.volume ? 1 : 0) });
      rememberSavedProject(stored);
      if (snapshot.manifest) embeddedDemo.current = { manifest: snapshot.manifest, volumes, key: snapshot.scene.key };
      if (asNew) projectHandle.current = undefined;
      saveDialog.current?.close();
      setToast(`Saved “${stored.name}” in this browser.`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The project could not be saved in this browser.';
      if (saveDialog.current?.open) setProjectSaveError(message);
      else setError(message);
    } finally {
      fileOperation.current = false;
      setSaving(false);
    }
  }

  async function saveProjectFile(asNew = false, downloadName?: string) {
    if (!scene || busy || renderStatus !== 'ready' || fileOperation.current) return;
    const suggestedName = projectFileName(downloadName || projectName || scene.name);
    fileOperation.current = true;
    setSaving(true);
    setError('');
    setProjectSaveError('');
    try {
      const snapshot = projectSnapshot();
      let handle = asNew ? undefined : projectHandle.current;
      if (supportsSavePicker()) {
        if (handle) await ensureProjectWritePermission(handle);
        else handle = await chooseProjectFile(suggestedName);
      }
      const { contents } = await projectContents(snapshot);
      if (handle) {
        await writeProjectFile(handle, contents);
        projectHandle.current = handle;
        if (!browserProjectId) setProjectName(handle.name);
        setToast(`Saved ${handle.name}.`);
      } else {
        const name = projectFileName(downloadName ?? suggestedName);
        downloadProject(contents, name);
        if (!browserProjectId) setProjectName(name);
        setToast(`Download requested: ${name}.`);
      }
      saveDialog.current?.close();
    } catch (cause) {
      if (isFilePickerCancellation(cause)) setToast('Save canceled.');
      else {
        const message = cause instanceof Error ? cause.message : 'The project file could not be saved.';
        if (saveDialog.current?.open) setProjectSaveError(message);
        else setError(message);
      }
    } finally {
      fileOperation.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 's') return;
      if (saveDialog.current?.open || projectLibraryDialog.current?.open || configDialog.current?.open || removeConfigDialog.current?.open || about.current?.open) return;
      event.preventDefault();
      void saveProject(event.shiftKey);
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  function saveConfig(downloadOnly = false) {
    if (fileOperation.current) return;
    setConfigError('');
    try {
      const contents = serializeAppearanceConfig({ settings, colors, theme });
      const name = savedConfigName(configName);
      if (downloadOnly) {
        downloadProject(contents, configFileName(name));
        setToast(`Config download requested: ${configFileName(name)}.`);
      } else {
        const next = upsertSavedConfig(loadSavedConfigs(), { name, contents });
        saveSavedConfigs(next);
        setSavedConfigs(next);
        setSelectedConfigName(name);
        setToast(`Saved “${name}” in this browser.`);
      }
      setConfigName(name);
      configDialog.current?.close();
    } catch (cause) {
      setConfigError(cause instanceof Error ? cause.message : 'The appearance config could not be saved.');
    }
  }

  function selectConfig(name: string) {
    if (fileOperation.current) return;
    const entry = savedConfigs.find(config => config.name === name);
    if (!entry) return;
    setError('');
    try {
      const config = parseAppearanceConfig(entry.contents);
      setSettings(previous => applyAppearanceConfig(previous, config));
      setColors(config.colors);
      setTheme(config.theme);
      setSelectedConfigName(entry.name);
      setConfigName(entry.name);
      setToast(`Applied “${entry.name}”.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The saved config could not be applied.');
    }
  }

  function removeConfig() {
    try {
      const next = loadSavedConfigs().filter(config => config.name !== removeConfigName);
      saveSavedConfigs(next);
      setSavedConfigs(next);
      setToast(`Removed “${removeConfigName}” from this browser.`);
      removeConfigDialog.current?.close();
    } catch (cause) {
      setConfigError(cause instanceof Error ? cause.message : 'The saved config could not be removed.');
    }
  }

  async function loadConfig(file?: File) {
    if (!file || fileOperation.current) return;
    fileOperation.current = true;
    setConfigBusy(true);
    setError('');
    try {
      if (file.size > MAX_CONFIG_BYTES) throw new Error('Appearance configs must be 64 KB or smaller. Use Open file for a project.');
      const config = parseAppearanceConfig(await file.text());
      setSettings(previous => applyAppearanceConfig(previous, config));
      setColors(config.colors);
      setTheme(config.theme);
      const contents = canonicalConfigContents(serializeAppearanceConfig({
        settings: applyAppearanceConfig(settings, config), colors: config.colors, theme: config.theme,
      }));
      const existing = loadSavedConfigs();
      const baseName = savedConfigName(file.name);
      const duplicate = existing.find(entry => entry.name === baseName && entry.contents === contents)
        ?? existing.find(entry => entry.contents === contents);
      const name = duplicate?.name ?? uniqueSavedConfigName(existing, baseName);
      setConfigName(name);
      try {
        const next = upsertSavedConfig(existing, { name, contents });
        saveSavedConfigs(next);
        setSavedConfigs(next);
        setSelectedConfigName(name);
        setToast(`Applied “${name}” and saved it in this browser.`);
      } catch (cause) {
        setError(`Appearance applied, but the config was not saved in this browser. ${cause instanceof Error ? cause.message : 'Browser storage is unavailable.'}`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The appearance config could not be loaded.');
    } finally {
      fileOperation.current = false;
      setConfigBusy(false);
      if (configInput.current) configInput.current.value = '';
    }
  }

  function exportPNG() {
    setError('');
    try {
      const png = viewer.current?.exportPNG({ transparentBackground, scale: pngScale, cropTransparent });
      if (!png) return;
      const bytes = Uint8Array.from(atob(png.split(',')[1]), character => character.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${scene?.name.replace(/[^a-zA-Z0-9_-]/g, '-') ?? 'molecule'}-${scene?.orbital?.id ?? 'view'}.png`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setToast(transparentBackground ? 'Transparent PNG download requested for the current view.' : 'PNG download requested for the current view.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The PNG could not be exported.');
    }
  }

  const isDemo = scene?.kind === 'demo';
  const peak = scene?.volume ? Math.max(Math.abs(scene.volume.range[0]), Math.abs(scene.volume.range[1])) : 1;
  const isoMax = isDemo ? 0.12 : importedOrbitalRange(peak).max;
  const isoMin = isDemo ? manifest?.isovalueMin ?? 0.015 : importedOrbitalRange(peak).min;
  const isoPosition = Math.max(0, Math.min(1, (isoMax - settings.isovalue) / (isoMax - isoMin)));
  const noSurface = hasVolume && settings.isovalue > peak;
  const ready = renderStatus === 'ready' && !busy && !configBusy && !resettingMolecule;
  const phaseColors = useMemo(() => orbitalPhaseColors(colors), [colors]);
  const viewerSettings = useMemo(() => ({ ...settings, ...phaseColors, orbitalGradient: phaseColors.orbitalGradient }), [settings, phaseColors]);
  const selectedDemo = pendingDemo || (isDemo ? manifest?.id : '') || '';
  const demoDetail = DEMOS.find(demo => demo.id === selectedDemo)?.detail;

  const mcp = useMcp({
    scene: renderedScene, manifest, viewer, settings: viewerSettings, workspace, colors, theme, renderQuality,
    interactionMode, selectedAtoms, isoMin, isoMax, renderStatus, renderError, error,
    sceneRequest: request.current,
    get busy() { return busy || resettingMolecule || saving || configBusy || projectLibraryBusy || fileOperation.current; },
    changeSettings, changeWorkspace, setColors, setTheme, selectAtoms, setInteractionMode,
    setMeasureMode: () => setInteractionMode('measure'),
    setFrame: index => { setPauseRequest(n => n + 1); changeFrame(index); },
    setOrbital: showDemo,
    loadStructure: (file, canApply) => importFile(file, undefined, false, canApply),
    loadExample: (id, canApply) => {
      if (id === 'nacl') return loadCrystalExample(canApply);
      if (id === 'water-bending') return importFile(new File([TRAJECTORY_EXAMPLE], 'water-bending.xyz'), undefined, false, canApply);
      return showDemo(id, undefined, canApply, true);
    },
  });

  function captureResearchView():ResearchView|undefined {
    const camera=viewer.current?.getCameraState();
    if(!renderedScene||!camera||!ready)return;
    return {id:'current',title:`${renderedScene.name}${renderedScene.orbital?` · ${renderedScene.orbital.label}`:''}${scene?.trajectory?` · Frame ${(scene.trajectoryFrame??0)+1}`:''}`,
      scene:renderedScene,settings:JSON.parse(JSON.stringify({...viewerSettings,spinning:false})),workspace:JSON.parse(JSON.stringify(workspace)),camera,theme};
  }
  async function researchOrbital(id:string):Promise<Scene> {
    if(!manifest||!scene)throw new Error('Open an orbital example first.');
    const orbital=manifest.orbitals.find(o=>o.id===id);
    if(!orbital)throw new Error('Orbital is unavailable.');
    const volume=embeddedDemo.current?.volumes[id] ?? (await loadDemo.current(manifest.id,id)).volume;
    return {...scene,volume,orbital};
  }

  return <div className={`app-shell structure-workspace${leftCollapsed ? ' left-collapsed' : ''}${rightCollapsed ? ' right-collapsed' : ''}`} style={{ '--positive': phaseColors.positiveColor, '--negative': phaseColors.negativeColor } as CSSProperties}>
    <header className="app-header">
      <a className="brand" href="./" aria-label="IboView home"><span className="brand-mark"><Atom size={25} strokeWidth={1.6} /></span>
        <span>Ibo<span className="brand-light">View</span></span><span className="preview-badge">WEB PREVIEW</span>
      </a>
      <div className="header-center"><span>Workspace</span><ChevronRight size={13} /><strong>{scene?.crystal ? 'Crystal studio' : 'Structure studio'}</strong></div>
      <div className="header-actions">
        {mcp && <McpControl {...mcp} />}
        <button className="theme-toggle" aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to night mode'}
          onClick={() => setTheme(previous => previous === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}<span>{theme === 'dark' ? 'Light mode' : 'Night mode'}</span>
        </button>
        <button className="icon-button" aria-label="About this demo" onClick={() => about.current?.showModal()}><Info size={19} /></button>
      </div>
    </header>

    <main className="page-body">
      <section className="page-heading">
        <div className="workspace-title"><h1>{projectName || scene?.name || 'Structure studio'}</h1><p>Molecules · clusters · crystals</p></div>
        <div className="heading-actions">
          <button className="button secondary" aria-label="Open saved projects" disabled={saving || busy || configBusy || projectLibraryBusy}
            onClick={() => { projectLibraryDialog.current?.showModal(); void refreshSavedProjects(); }}><FolderOpen size={16} />Projects{savedProjects.length > 0 && <span className="project-count">{savedProjects.length}</span>}</button>
          <button className="button secondary" disabled={!ready || saving} onClick={() => void saveProject()} title="Save Project (⌘/Ctrl+S)">{saving ? <LoaderCircle size={16} className="loading-spin" /> : <Save size={16} />}{saving ? 'Saving…' : 'Save Project'}</button>
          <button className="button secondary" disabled={!ready || saving} onClick={() => void saveProject(true)} title="Save As (⌘/Ctrl+Shift+S)"><Copy size={16} />Save As</button>
          <button className="icon-button" aria-label="Undo appearance edit" title="Undo appearance edit" data-revision={historyRevision} disabled={!history.current.length || busy || saving} onClick={() => restoreEdit('undo')}><Undo2 size={17} /></button>
          <button className="icon-button" aria-label="Redo appearance edit" title="Redo appearance edit" disabled={!future.current.length || busy || saving} onClick={() => restoreEdit('redo')}><Redo2 size={17} /></button>
          <button className="button secondary" disabled={!ready} onClick={() => { const canvas = document.querySelector<HTMLCanvasElement>('.native-gl-canvas'); setExportDimensions([canvas?.width ?? 0, canvas?.height ?? 0]); exportDialog.current?.showModal(); }}><Download size={16} />Export</button>
          <button className="button primary" disabled={saving || busy || configBusy || resettingMolecule} onClick={() => void openFile()}><Upload size={16} />Open file</button>
          <input ref={input} className="visually-hidden" type="file" accept=".xyz,.cube,.cub,.cif,.vasp,.poscar,.json" aria-label="Open molecular file or project" onChange={event => void importFile(event.target.files?.[0])} />
        </div>
      </section>

      {projectName && <div className="project-file-line"><FileText size={13} /><span title={projectName}>{projectName}</span>{browserProjectId && <small>Browser project</small>}<button disabled={!ready || saving} onClick={() => void saveProjectFile()}><Download size={12} />{projectHandle.current ? 'Save file' : 'Export project file'}</button></div>}

      {error && <div className="error-banner" role="alert"><Info size={17} /><span>{error}</span><button className="icon-button" aria-label="Dismiss error" onClick={() => setError('')}><X size={16} /></button></div>}

      <div className="workspace">
        <aside className="library-panel panel" aria-label="Scene explorer">
          <div className="panel-label"><Layers3 size={15} /><span>SCENE</span><button className="icon-button" aria-label="Collapse scene panel" onClick={() => setLeftCollapsed(true)}><PanelLeftClose size={15} /></button></div>
          <div className="scene-heading"><strong>{scene?.name ?? 'Loading…'}</strong><span><Formula value={scene?.formula ?? ''} /> · {renderedScene?.structure.atoms.length ?? 0} atoms</span></div>
          <SceneObjects scene={scene} workspace={workspace} target={appearanceTab} surface={settings.surface} onTarget={chooseTarget} onWorkspace={changeWorkspace} onSurface={() => update('surface', !settings.surface)} />
          {hasVolume && <details className="scene-section" open><summary><Layers3 size={13} />{isDemo ? 'Orbitals' : 'Volume data'}<span>{manifest?.orbitals.length ?? 1}</span></summary>
          <div className="orbital-list">
            {(isDemo || !scene) && manifest?.orbitals.map(orbital => <button key={orbital.id}
              className={`orbital-item ${scene?.orbital?.id === orbital.id ? 'selected' : ''}`}
              title={orbital.description} disabled={saving || configBusy || resettingMolecule} aria-pressed={scene?.orbital?.id === orbital.id} onClick={() => { chooseTarget('orbital'); void showDemo(manifest.id, orbital.id); }}>
              <span className={`orbital-glyph ${orbital.label.startsWith('σ') ? 'sigma' : ''}`} aria-hidden="true"><i /><i /></span>
              <span className="orbital-copy"><strong>{orbital.label}</strong><small>{orbitalKind(orbital)}<span>{orbital.occupation} electrons</span></small></span>
              {pendingId === orbital.id ? <LoaderCircle size={15} className="loading-spin" /> : scene?.orbital?.id === orbital.id ? <Eye size={15} /> : null}
            </button>)}
            {scene && !isDemo && <div className="imported-item"><FileText size={20} /><div><strong>{hasVolume ? 'Scalar field' : 'Molecular geometry'}</strong><p>{hasVolume ? 'One dataset · Cube' : 'XYZ · coordinates in Å'}</p></div></div>}
          </div>
          </details>}
          <SelectionTools atoms={renderedScene?.structure.atoms ?? []} selected={selectedAtoms} workspace={workspace} onSelect={selectAtoms} onWorkspace={changeWorkspace} onExtract={exportSelection} />
          <details className="scene-section" open><summary>Research tools</summary>
            <ComparisonStudio capture={captureResearchView} namedViews={namedViews} renderQuality={renderQuality} orbitalOptions={manifest?.orbitals??[]} loadOrbital={researchOrbital}/>
            <CoordinationTool scene={renderedScene} settings={viewerSettings} selectedAtoms={selectedAtoms} theme={theme} renderQuality={renderQuality}/>
          </details>
          <details className="scene-section"><summary>Named views <span>{namedViews.length}</span></summary><NamedViewsControl views={namedViews} onChange={changeNamedViews} getCamera={()=>viewer.current?.getCameraState()} getCenter={()=>atomCenter(renderedScene?.structure.atoms??[])} onRestore={camera=>{update('spinning',false);viewer.current?.restoreCameraState(camera);}}/></details>
          <details className="scene-section example-library"><summary>Example library</summary><div className="demo-selector">
            <label htmlFor="demo-example">Load example</label><select id="demo-example" value={selectedDemo} disabled={busy || saving || configBusy} onChange={event => void showDemo(event.target.value)}><option value="" disabled>Choose an example</option>{DEMOS.map(demo => <option key={demo.id} value={demo.id}>{demo.name}</option>)}</select><p>{demoDetail}</p>
            <button className="tool-button" disabled={busy} onClick={() => void loadCrystalExample()}>NaCl crystal</button>
            <button className="tool-button" disabled={busy||saving} onClick={()=>void importFile(new File([TRAJECTORY_EXAMPLE],'water-bending.xyz',{type:'text/plain'}))}>Water bending trajectory</button>
          </div></details>
          <div className="library-bottom"><div className="file-line"><FileText size={13} /><span title={scene?.fileName}>{scene?.fileName}</span></div><p className="tool-note">XYZ · CIF · POSCAR · Cube<br />{mcp?.status === 'connected' ? 'MCP can read this structure.' : 'Local files stay in your browser.'}</p></div>
        </aside>

        <section className="viewport-panel panel" aria-label="Molecular viewer" data-render-state={renderStatus}>
          <div className="viewport-header"><div className="viewport-title"><button className="icon-button" aria-label={leftCollapsed ? 'Show scene panel' : 'Hide scene panel'} onClick={() => setLeftCollapsed(!leftCollapsed)}><Layers3 size={15} /></button><span className="tiny-dot" /><strong>Structure studio</strong><button className="icon-button" aria-label={rightCollapsed ? 'Show properties panel' : 'Hide properties panel'} onClick={() => setRightCollapsed(!rightCollapsed)}><SlidersHorizontal size={15} /></button></div>
            <div className="viewport-render-options"><label className="render-quality-control" title="Perspective shows depth through near/far size changes. Orthographic keeps parallel lines parallel."><span>Projection</span><select aria-label="Camera projection" value={projection} disabled={!ready} onChange={event => viewer.current?.setProjection(event.target.value as CameraProjection)}><option value="orthographic">Orthographic</option><option value="perspective">Perspective</option></select></label><RenderQualityControl value={renderQuality} disabled={busy || saving} onChange={value => { setRenderQuality(value); saveRenderQuality(value); }} /></div></div>
          <div className="viewport-stage">
            <MoleculeViewer ref={viewer} renderQuality={renderQuality} scene={renderedScene} settings={viewerSettings} workspace={workspace} selectedAtoms={selectedAtoms} interactionMode={interactionMode} onAtomPick={(index, additive) => { if (index < 0) { if (!additive) selectAtoms([]); return; } selectAtoms(additive || interactionMode === 'measure' ? selectedAtoms.includes(index) ? selectedAtoms.filter(i => i !== index) : [...selectedAtoms, index] : [index]); }} theme={theme} initialCamera={initialCamera} cameraStorageKey={scene?.trajectory?surfaceKey:undefined} cameraResetRequest={cameraResetRequest} onProjectionChange={setProjection} onStatus={onRenderStatus} />
            <div className="scene-label"><span>{isDemo ? `${scene.name.toUpperCase()} / ${settings.surface ? 'IBO' : 'STRUCTURE'}` : scene?.kind === 'cube' ? 'LOCAL / CUBE' : scene?.crystal ? 'LOCAL / CRYSTAL' : scene ? 'LOCAL / XYZ' : 'BENZENE / IBO'}</span><strong>{hasVolume && settings.surface ? scene?.orbital?.label ?? 'Scalar field' : scene?.name ?? 'Loading structure…'}</strong></div>
            <div className="interaction-tools" role="group" aria-label="Interaction mode">{(['rotate', 'select', 'measure'] as const).map(mode => <button key={mode} aria-pressed={interactionMode === mode} onClick={() => { setInteractionMode(mode); if (mode !== 'rotate') update('spinning', false); }}>{mode === 'rotate' ? <RotateCcw size={13} /> : mode === 'select' ? <MousePointer2 size={13} /> : <Ruler size={13} />}{mode[0].toUpperCase() + mode.slice(1)}</button>)}</div>
            <div className="viewport-tools">
              <button className="icon-button" aria-label="Zoom in" disabled={!ready} onClick={() => viewer.current?.zoom(1.15)}><Plus size={17} /></button>
              <button className="icon-button" aria-label="Zoom out" disabled={!ready} onClick={() => viewer.current?.zoom(0.87)}><Minus size={17} /></button>
              <span />
              <button className="icon-button" aria-label="Reset view" disabled={!ready} onClick={() => { update('spinning', false); viewer.current?.orient('default'); }}><RotateCcw size={16} /></button>
            </div>
            {hasVolume && settings.surface && <div className="phase-legend"><span><i className="phase positive" />{isDemo ? '+ψ' : '+ value'}</span><span><i className="phase negative" />{isDemo ? '−ψ' : '− value'}</span><span className="iso-legend">±{formatValue(settings.isovalue)}</span></div>}
            {(busy || (renderStatus === 'loading' && scene)) && <div className="loading-badge" role="status"><LoaderCircle size={14} className="loading-spin" />Preparing view…</div>}
            {(noSurface || renderNotice) && <div className="viewer-notice" role="status">{renderNotice || 'Lower the isovalue to see this field.'}</div>}
            {renderError && <div className="viewer-error" role="alert"><Info size={28} /><h3>Unable to display the 3D view</h3><p>{renderError}</p><button className="button secondary" onClick={() => window.location.reload()}>Reload viewer</button></div>}
            <div className="view-controls"><button aria-label={settings.spinning ? 'Pause rotation' : 'Rotate molecule'} aria-pressed={settings.spinning} disabled={!ready} className={settings.spinning ? 'active' : ''} onClick={() => update('spinning', !settings.spinning)}>{settings.spinning ? <Pause size={14} /> : <Play size={14} />}<span>{settings.spinning ? 'Pause' : 'Rotate'}</span></button>
              <span className="control-divider" /><button disabled={!ready} onClick={() => { update('spinning', false); viewer.current?.orient('top'); }}>Top</button><button disabled={!ready} onClick={() => { update('spinning', false); viewer.current?.orient('side'); }}>Side</button><button disabled={!ready} onClick={() => { update('spinning', false); viewer.current?.orient('default'); }}>3D</button></div>
          </div>
          {scene?.trajectory&&<TrajectoryControls key={scene.key} trajectory={scene.trajectory} index={scene.trajectoryFrame??0} onFrame={changeFrame} ready={ready} pauseRequest={pauseRequest}/>}
          <div className="viewport-footer"><span><MousePointer2 size={13} />{interactionMode === 'rotate' ? 'Drag to rotate · Scroll to zoom' : interactionMode === 'measure' ? measurement(renderedScene?.structure.atoms ?? [], selectedAtoms) : `${selectedAtoms.length} selected · Shift-click to add`}</span><span className={`render-indicator ${renderStatus === 'error' ? 'failed' : ''}`}><i />{renderStatus === 'error' ? 'WebGL unavailable' : ready ? 'Rendered locally' : 'Loading'}</span></div>
        </section>

        <aside className="appearance-panel panel" aria-label="Display settings">
          <div className="panel-label"><SlidersHorizontal size={15} /><span>PROPERTIES</span><button className="icon-button" aria-label="Collapse properties panel" onClick={() => setRightCollapsed(true)}><PanelRightClose size={15} /></button></div>
          <div className="edit-scope"><small>EDITING</small><strong>{inspectorTab === 'scene' ? 'Whole scene' : appearanceTab === 'molecule' ? selectedAtoms.length ? `${selectedAtoms.length} selected atoms` : 'Entire structure' : appearanceTab === 'cell' ? 'Unit cell' : appearanceTab === 'polyhedra' ? 'Coordination polyhedra' : scene?.orbital?.label ?? 'Orbital surface'}</strong>{selectedAtoms.length > 0 && appearanceTab === 'molecule' && <button onClick={() => selectAtoms([])}>Clear selection</button>}</div>
          <div className="inspector-tabs" role="tablist" aria-label="Inspector category">{(['object','scene'] as const).map(tab => <button key={tab} id={`${tab}-inspector-tab`} role="tab" aria-selected={inspectorTab === tab} aria-controls={`${tab}-inspector`} onClick={() => setInspectorTab(tab)}>{tab === 'object' ? 'Object' : 'Scene'}</button>)}</div>
          <div id="scene-inspector" role="tabpanel" aria-labelledby="scene-inspector-tab" hidden={inspectorTab !== 'scene'}>
            <section className="object-tools"><h3>Background & lighting</h3><label className="tool-row">Background<input type="color" aria-label="Scene background" value={workspace.background || (theme === 'dark' ? '#17171c' : '#ffffff')} onChange={event => changeWorkspace({ background: event.target.value })} /></label><button className="tool-button" onClick={() => changeWorkspace({ background: '' })}>Use theme background</button><label className="tool-slider">Light intensity <output>{workspace.lightIntensity.toFixed(2)}×</output><input aria-label="Light intensity" type="range" min=".3" max="1.8" step=".05" value={workspace.lightIntensity} onChange={event => changeWorkspace({ lightIntensity: Number(event.target.value) })} /></label><p className="tool-note">The same lighting illuminates atoms, bonds and orbitals. Each object keeps its own finish.</p></section>
            <DepthOpacityControl value={workspace.depthOpacity} onChange={depthOpacity => changeWorkspace({ depthOpacity })} onPreview={profile => viewer.current?.previewDepthOpacity(profile)} />
            <section className="object-tools"><h3>Camera</h3><div className="tool-actions" role="group" aria-label="Projection mode">{(["orthographic", "perspective"] as const).map(mode => <button key={mode} aria-pressed={projection === mode} disabled={!ready} onClick={() => viewer.current?.setProjection(mode)}>{mode === "orthographic" ? "Orthographic" : "Perspective"}</button>)}</div><p className="tool-note">{projection === "orthographic" ? "Parallel projection: equal sizes stay equal at different depths." : "Perspective: nearer atoms appear larger and parallel lines converge."}</p><div className="tool-actions"><button onClick={() => viewer.current?.orient('top')}>Top</button><button onClick={() => viewer.current?.orient('side')}>Side</button><button onClick={() => viewer.current?.orient('default')}>Fit / 3D</button></div></section>
          </div>
          <div id="object-inspector" role="tabpanel" aria-labelledby="object-inspector-tab" hidden={inspectorTab !== 'object'}>
          <details className="saved-style-details"><summary>Saved styles</summary>
          <div className="saved-config-control">
            <label htmlFor="saved-config">Saved configs</label>
            <div className="saved-config-row">
              <select id="saved-config" value={selectedConfig?.name ?? ''} disabled={busy || saving || configBusy || !savedConfigs.length}
                onChange={event => selectConfig(event.target.value)}>
                <option value="" disabled>{savedConfigs.length ? 'Custom appearance' : 'No saved configs yet'}</option>
                {savedConfigs.map(config => <option key={config.name} value={config.name}>{config.name}</option>)}
              </select>
              <button className="icon-button" disabled={!selectedConfig || busy || saving || configBusy} aria-label="Remove saved config" title="Remove saved config"
                onClick={() => { setRemoveConfigName(selectedConfig!.name); setConfigError(''); removeConfigDialog.current?.showModal(); }}><Trash2 size={15} /></button>
            </div>
          </div>
          <div className="config-controls" role="group" aria-label="Appearance configs">
            <button className="button secondary" disabled={busy || saving || configBusy} onClick={() => { setConfigName(selectedConfig?.name ?? configName); setConfigError(''); configDialog.current?.showModal(); }}><Save size={13} />Save Config</button>
            <button className="button secondary" disabled={busy || saving || configBusy} onClick={() => configInput.current?.click()}><Upload size={13} />{configBusy ? 'Loading…' : 'Load Config'}</button>
            <input ref={configInput} className="visually-hidden" type="file" accept=".json" aria-label="Load appearance config" onChange={event => void loadConfig(event.target.files?.[0])} />
          </div>
          <p className="config-caption">Saved in this browser. Switch in any project.</p>
          <button className="button secondary molecule-reset" disabled={!ready || saving} onClick={() => void resetCurrentMolecule()}
            title="恢复当前分子的默认外观、等值面、轨道选择和视角；其他分子的设置保持不变。"><RotateCcw size={13} />Reset structure settings</button>
          </details>
          {workspace.hiddenAtoms.length > 0 && <button className="tool-button" onClick={() => changeWorkspace({ hiddenAtoms: [] })}>Show all {workspace.hiddenAtoms.length} hidden atoms</button>}
          {scene?.crystal && (appearanceTab === 'cell' || appearanceTab === 'molecule' && !selectedAtoms.length) && <CrystalTools scene={scene} workspace={workspace} onWorkspace={changeWorkspace} onRepeats={changeRepeats} />}
          {appearanceTab === 'polyhedra' && <PolyhedraTools workspace={workspace} onWorkspace={changeWorkspace} />}
          <div className="appearance-content" id="molecule-appearance" role="region" aria-label="Structure appearance" hidden={appearanceTab !== 'molecule'}>
            {selectedAtoms.length ? <LocalAppearance atoms={renderedScene?.structure.atoms ?? []} settings={viewerSettings} selected={selectedAtoms} workspace={workspace} onWorkspace={changeWorkspace} onClear={() => selectAtoms([])} /> : <MolecularAppearanceControl value={settings} elements={[...new Set(scene?.structure.atoms.map(atom => atom.element) ?? [])]} onChange={value => setSettings(previous => ({ ...previous, ...normalizeMoleculeAppearance(value) }))} />}

          </div>
          <div className="appearance-content" id="orbital-appearance" role="region" aria-label="Orbital appearance" hidden={appearanceTab !== 'orbital'}>
          <div className="material-control"><label htmlFor="material">Orbital lighting & material</label><select id="material" value={settings.material} onChange={event => update('material', event.target.value as DisplaySettings['material'])}><option value="shiny">Shiny chic</option><option value="extra">Extra shiny</option><option value="soft">Soft studio</option></select></div>
          <div className="settings-section">
            <Toggle label="Orbital surface" checked={settings.surface && hasVolume} disabled={!hasVolume} onChange={() => update('surface', !settings.surface)} />
            <div className={`surface-settings ${!hasVolume || !settings.surface ? 'muted-controls' : ''}`}>
              <label className="slider-label" htmlFor="isovalue"><span>Isovalue <small>{isDemo ? 'a.u.' : 'file units'}</small></span><output>{formatValue(settings.isovalue)}</output></label>
              <input id="isovalue" type="range" dir="rtl" style={{ '--isovalue-position': isoPosition } as CSSProperties} min={isoMin} max={isoMax} step={isDemo ? 0.001 : 'any'} value={settings.isovalue} disabled={!hasVolume || !settings.surface} onChange={event => update('isovalue', Number(event.target.value))} />
              <div className="range-labels"><span>Compact</span><span>Diffuse</span></div>
              <label className="slider-label" htmlFor="opacity"><span>Opacity</span><output>{Math.round(settings.opacity * 100)}%</output></label>
              <input id="opacity" type="range" min="0.2" max="1" step="0.01" value={settings.opacity} disabled={!hasVolume || !settings.surface} onChange={event => update('opacity', Number(event.target.value))} />
              <OrbitalColorControl value={colors} onChange={setColors} disabled={!hasVolume || !settings.surface} isDemo={isDemo} />
            </div>
          </div>
          </div>
          </div>
          <details className="data-details"><summary>Source details</summary><div><div className="panel-label"><FileText size={14} /><span>DATA DETAILS</span></div>
            <dl><div><dt>Method</dt><dd>{isDemo ? manifest?.method.replace(/ · IBO$/, '') : 'Imported'}</dd></div><div><dt>Orbital type</dt><dd>{isDemo ? 'Localized IBO' : hasVolume ? 'Unspecified field' : 'Geometry only'}</dd></div>
              {isDemo && <div><dt>Occupation</dt><dd>{scene.orbital?.occupation.toFixed(1)} e⁻</dd></div>}
              {hasVolume && <div><dt>Volume grid</dt><dd>{scene.volume!.dimensions.join(' × ')}</dd></div>}
              <div><dt>Coordinates</dt><dd>Å</dd></div></dl>
            <button className="text-link" onClick={() => about.current?.showModal()}>About the data<ArrowUpRight size={13} /></button>
          </div></details>
        </aside>
      </div>

      <footer className="page-footer"><span><ShieldCheck size={14} />{mcp?.status === 'connected' ? 'MCP clients can read and edit this tab.' : 'Your files stay in this browser.'}</span><span>IboView Web <span className="footer-dot">·</span> v0.1<span className="footer-dot">·</span> Structure & orbital viewer</span></footer>
    </main>
    {toast && <div className="toast" role="status"><Check size={16} />{toast}</div>}
    <dialog ref={exportDialog} className="about-dialog export-dialog" aria-labelledby="export-title"><div className="dialog-heading"><h2 id="export-title">Export view</h2><button className="icon-button" aria-label="Close export" onClick={() => exportDialog.current?.close()}><X size={18} /></button></div><p>Save the current structure, colors and camera.</p>
          <div className="png-export-control" role="group" aria-label="PNG export">
            <button className="button secondary" disabled={!ready} onClick={exportPNG}><Download size={16} />Export PNG</button>
            <label className="png-export-resolution">Resolution
              <select aria-label="PNG resolution" value={pngScale} onChange={event => setPngScale(pngScaleValue(event.target.value))}
                title="Multiply the current view's pixel width and height">
                <option value="1">1×</option><option value="2">2×</option><option value="4">4×</option>
              </select>
            </label>
            <label className="png-export-option"><input type="checkbox" checked={transparentBackground}
              onChange={event => setTransparentBackground(event.target.checked)} />Transparent background</label>
            <label className="png-export-option" title="Requires Transparent background; removes only fully transparent margins">
              <input type="checkbox" checked={cropTransparent} disabled={!transparentBackground}
                onChange={event => setCropTransparent(event.target.checked)} />Crop transparent margins</label>
          </div>

      <p className="export-size">{exportDimensions[0] * pngScale} × {exportDimensions[1] * pngScale} pixels{cropTransparent ? ' before cropping' : ''}</p>
      <div className="export-divider" /><InteractiveExportControl disabled={!ready} getView={() => viewer.current?.getInteractiveView()} />
    </dialog>
    <dialog ref={configDialog} className="about-dialog save-dialog" aria-labelledby="save-config-title">
      <form onSubmit={event => { event.preventDefault(); saveConfig(); }}>
        <h2 id="save-config-title">Save appearance config</h2>
        <p>Keep your colors, sizes, materials, opacity, labels and theme in the Saved configs menu for any project.</p>
        <label htmlFor="config-file-name">Config name</label>
        <input id="config-file-name" value={configName} onChange={event => setConfigName(event.target.value)} required maxLength={180} autoFocus />
        <p className="save-download-note">{replacingConfig ? `Saving will replace “${savedConfigName(configName)}” in this browser.` : 'Save in this browser, or download a config file to use elsewhere.'}</p>
        {configError && <p className="config-error" role="alert">{configError}</p>}
        <div className="save-dialog-actions config-dialog-actions"><button type="button" className="button secondary" onClick={() => configDialog.current?.close()}>Cancel</button><button type="button" className="button secondary" disabled={!configName.trim()} onClick={() => saveConfig(true)}><Download size={14} />Download file</button><button type="submit" className="button primary" disabled={!configName.trim()}><Save size={14} />{replacingConfig ? 'Update config' : 'Save to browser'}</button></div>
      </form>
    </dialog>
    <dialog ref={removeConfigDialog} className="about-dialog save-dialog" aria-labelledby="remove-config-title">
      <form onSubmit={event => { event.preventDefault(); removeConfig(); }}>
        <h2 id="remove-config-title">Remove saved config?</h2>
        <p>Remove “{removeConfigName}” from this browser? Your current appearance will stay as it is.</p>
        {configError && <p className="config-error" role="alert">{configError}</p>}
        <div className="save-dialog-actions"><button type="button" className="button secondary" onClick={() => removeConfigDialog.current?.close()}>Cancel</button><button type="submit" className="button primary"><Trash2 size={14} />Remove config</button></div>
      </form>
    </dialog>
    <dialog ref={saveDialog} className="about-dialog save-dialog" aria-labelledby="save-project-title" onCancel={event => { if (saving) event.preventDefault(); }}>
      <form onSubmit={event => { event.preventDefault(); void saveProject(saveAsNew, saveName); }}>
        <h2 id="save-project-title">{saveAsNew ? 'Save project as' : 'Save project'}</h2>
        <p>Keep molecular data, all orbitals, appearance and your view together. Open it again from Projects.</p>
        <label htmlFor="project-file-name">Project name</label>
        <input id="project-file-name" value={saveName} onChange={event => setSaveName(event.target.value)} required maxLength={180} disabled={saving} autoFocus />
        <p className="save-download-note">{saveAsNew ? 'Save a separate copy in this browser. Your original project stays in the list.' : 'Save in this browser without downloading a file.'} Use a project file for a backup or another browser.</p>
        {projectSaveError && <p className="project-save-error" role="alert">{projectSaveError}</p>}
        <div className="save-dialog-actions project-save-actions"><button type="button" className="button secondary" disabled={saving} onClick={() => saveDialog.current?.close()}>Cancel</button><button type="button" className="button secondary" disabled={saving || !saveName.trim()} onClick={() => void saveProjectFile(true, saveName)}><Download size={14} />{supportsSavePicker() ? 'Save file as…' : 'Download file'}</button><button type="submit" className="button primary" disabled={saving || !saveName.trim()}>{saving ? <LoaderCircle size={14} className="loading-spin" /> : <Save size={14} />}{saving ? 'Saving…' : 'Save to browser'}</button></div>
      </form>
    </dialog>
    <dialog ref={projectLibraryDialog} className="about-dialog project-library-dialog" aria-labelledby="project-library-title" onCancel={event => { if (projectLibraryBusy) event.preventDefault(); }}>
      <ProjectLibrary projects={savedProjects} activeId={browserProjectId} loading={projectsLoading} busy={projectLibraryBusy}
        error={projectLibraryError} onOpen={id => void openSavedProject(id)} onDelete={id => void deleteSavedProject(id)}
        onRefresh={() => void refreshSavedProjects()} onClose={() => projectLibraryDialog.current?.close()} />
    </dialog>
    <dialog ref={about} className="about-dialog" onClick={event => { if (event.target === about.current) about.current.close(); }}>
      <div className="dialog-heading"><span className="brand-mark"><Atom size={23} /></span><button className="icon-button" aria-label="Close about dialog" onClick={() => about.current?.close()}><X size={20} /></button></div>
      <div className="eyebrow">IBOVIEW WEB / FIRST PREVIEW</div><h2>Real orbitals. A new perspective.</h2>
      <p>The examples use original Molpro wavefunctions bundled with IboView, with localized intrinsic bonding orbitals. Choose a molecule in the Demo example menu to explore its selected occupied orbitals.</p>
      {manifest && <p><strong>{manifest.name}</strong>{manifest.description ? ` — ${manifest.description}` : ''}<br />Source: <code>{manifest.source.file}</code>. {manifest.method}; {manifest.orbitals.length} selected IBOs on a {manifest.grid.spacingBohr.toFixed(2)}-bohr grid.</p>}
      <p>Orbitals are evaluated from their original Gaussian basis and coefficients. The two surface colors encode the sign of ψ; they do not represent positive and negative charge. Isovalues are orbital amplitudes in bohr<sup>−3/2</sup>.</p>
      <p>The renderer reuses IboView’s original lighting and transparency shaders in WebGL2, with its three-light setup, shiny material presets and layered depth peeling. The surface tracer follows the desktop viewer’s cube-edge algorithm.</p>
      <p>This first web version provides structure and volume visualization. The desktop SCF, IAO/IBO localization and bond-order analysis engines have not been ported. Uploaded Cube values retain their source units; XYZ provides geometry only. Bonds are inferred from interatomic distances.</p>
      <div className="dialog-links"><a href={assetURL(demoManifestURL(manifest?.id ?? 'benzene'))} target="_blank" rel="noreferrer">{manifest?.name ?? 'Benzene'} provenance<ArrowUpRight size={14} /></a></div>
      <button className="button primary dialog-done" onClick={() => about.current?.close()}>Back to exploring<ChevronRight size={15} /></button>
    </dialog>
  </div>;
}
