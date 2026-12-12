# IboView Web

A first browser version of IboView's structure and orbital viewer. The interface
uses Dr.XAS's Figtree typography, warm white surfaces and violet accents.
Night mode follows Dr.XAS's charcoal surfaces and lighter violet accents, including
the 3D background, depth fade, atom labels and PNG export. The header toggle remembers
your choice locally; the first visit follows the system appearance.

## Run

From this directory, with Node.js 20.19+ or 22.12+:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. The server binds only to the local machine. For a
production build, run `npm run build`, then `npm run preview`. The `dist/`
directory can be served by an ordinary static web server, including under a
subdirectory. No API server, external fonts, CDN scripts or Python runtime is
needed by the browser.

## Local MCP for Codex and other clients

On macOS or Linux, an MCP client can inspect and edit a **connected browser
tab**. Start IboView with `npm run dev`, `npm run preview` after a build, or
the macOS launcher. Restart older running servers after installing this version.
The normal viewer still works on static hosts. MCP needs the local Vite server.

1. Run `npm ci` once in `webapp/` after updating dependencies. From that directory,
   register the stdio server in Codex with the following command.

   ```sh
   codex mcp add iboview -- "$(command -v node)" "$PWD/mcp/server.mjs"
   codex mcp get iboview
   ```

   For another stdio client, use the absolute path to Node as its command and
   the absolute path to `webapp/mcp/server.mjs` as its argument. The client
   starts the process on demand. If the viewer uses another port, append
   `--port 5174` (or the actual port) after the script path.
2. Open [IboView](http://127.0.0.1:5173/) in a top-level tab, save your work,
   then choose **MCP → Connect this tab**. Each tab gets a separate session ID,
   visible under **MCP on**. Disconnect there or reload to end access.
3. In a client session with the new tools available, try “List IboView sessions.
   In the benzene tab, measure the C1–H2 distance, show the top view with atom
   labels and return a PNG.” If several tabs match, identify the one you want
   by its session ID.

Only connect trusted, non-sensitive structures. While connected, local programs
running as your user can request the scene name, atom coordinates, measurements
and rendered images, including from structures you open later in that tab. An
MCP client may forward results to its model provider. Disconnect before opening
private files. The adapter offers no file browsing, arbitrary paths, project
library access, disk writes or script execution. Display preferences persist
as they do for manual edits. Replacing a scene can discard unsaved changes.

| Tool (prefix each with `iboview_`) | Use |
| --- | --- |
| `sessions`, `get_state` | List connected tabs, then read the chosen tab’s current revision, scene, camera, field limits and orbital IDs. |
| `list_atoms`, `measure` | Read Cartesian coordinates in Å, up to 100 rows per page, or measure a distance or an angle at the middle atom. IDs start at 1, including hidden atoms. |
| `coordination` | Count neighbors and shells within a radius up to 12 Å. Crystals use periodic images. Results include all counts and the nearest 100 shells. |
| `select_atoms`, `style_atoms` | Select or annotate a measurement, or set individual colors, scales and visibility. |
| `set_view`, `set_appearance` | Adjust orientation, zoom, projection, rotation, representation, background and orbital appearance. |
| `set_orbital`, `set_frame` | Switch to a listed orbital or pause at a one-based trajectory frame. |
| `load_example`, `load_structure` | Replace the scene with a bundled example or inline XYZ, CIF, POSCAR or Cube text up to 131072 characters. Use Open file for larger structures. |
| `preview` | Return a 1× PNG through MCP with optional transparency and the current measurement labels. |

Every tool except `iboview_sessions` requires an explicit `sessionId`. For
edits, pass the latest `revision` as `expectedRevision`. Check the selected
tab’s `capabilities` before requesting `projection`, `hidden`, `background`,
`structureVisible`, `cellVisible` or `measureMode` (the on-screen measurement
overlay). Unsupported options reject the entire edit. Numerical distance and
angle measurements work independently of the overlay. Read state again
after a conflict or timeout. Commands run one at a time per tab. Close open
dialogs and wait for the renderer before editing. If no sessions appear,
check the port and reconnect the tab. The browser uses a same-origin loopback
WebSocket. The stdio adapter reaches Vite through a private per-user Unix socket
under `/tmp`. Both processes must run as the same user on the same machine.

## Included

- Benzene from `example-data/benzene.xml`: three occupied π IBOs and two σ IBOs.
- Three metal-complex demos, with four occupied IBOs each: iron carbonyl nitrosyl
  (9 atoms), a rhenium methyl dimer (34 atoms), and an iron-assisted SN2
  intermediate (32 atoms). Switch molecules with the **Demo example** menu.
- Interactive rotation, zoom, pan, top/side views and optional continuous rotation.
  **Render quality** above the view offers Fast, Balanced and Smooth, with Fast as
  the default. Lower quality uses fewer surface triangles for faster preparation
  and rotation. The choice is saved in this browser and applies to PNG and
  interactive HTML exports. It does not change source samples, isovalue or camera.
  The last view is remembered per molecular geometry, including after refresh;
  Reset view replaces it with the default view. The last demo reopens automatically;
  each demo remembers its own selected orbital when switching examples, refreshing,
  or reopening the page. Reopen an imported file to recover its view; browser preferences
  do not retain file contents. Save a project to keep the data and settings together.
- Shiny chic, Extra shiny and Soft studio lighting; opacity and isovalue controls.
  Isovalue and orbital-surface visibility are remembered separately for each
  molecular geometry, including across reloads and orbital changes. Reopening a
  Cube file restores these settings; XYZ-only imports do not replace them.
  Explicit settings in an opened project take precedence over browser preferences.
- Orbital color ramps from Dr.XAS, with palette reversal, adjustable color range,
  and individual positive/negative color pickers. Color changes preserve the
  isosurface geometry and camera; PNG exports use the selected colors.
  The picker groups solid phase pairs under Two-color and continuous maps under
  Gradient. Gradient maps add a gentle neighboring-color tint at lobe tips.
- Separate Molecule and Orbital appearance tabs, with six illustrated molecular
  presets: Original, Studio, Porcelain, Skeleton, Jewel and Silver.
- Ball-and-stick, sticks, wireframe, space filling and separate spheres. Adjust
  atom size, hydrogen size, bond thickness, sculpted/cylindrical bonds and visibility.
- Native, Studio, Pastel, Vivid and single-color atom palettes, editable element
  colors, element-colored or single-color bonds, and independent atom finishes.
  Each molecular geometry remembers its own palettes, gradient extent/strength,
  opacity, orbital and atom materials, representation, sizes, bonds and labels.
  Switching molecules, refreshing, or reopening a file restores that geometry's
  appearance. New geometries start from the previously saved global preferences;
  applying a config or opening a project updates only the current geometry's
  appearance. Reset molecular appearance with the Molecule panel's reset button.
  Sizes change display geometry, not coordinates or distance-inferred connectivity.
- Choose **Select** above the view and click an atom to edit its color and relative
  size in **Properties → Object**. Shift-click adds atoms; **Find & select atoms**
  also selects individual labels or every atom of an element. Only selected atoms
  change. The panel shows inherited colors, flags mixed selections, and offers a
  size slider or numeric multiplier (0.4–2×). **Use structure color** and **Reset
  atom size** restore each property independently; **Restore structure style**
  restores both. Local styles support Undo/Redo and are included in saved projects,
  PNGs and interactive HTML exports.
- Local single-frame or trajectory XYZ and single-field Gaussian Cube import, including Bohr/Å
  grids, skew grids and Fortran D exponents. Files are read in the browser.
- PNG export of the current rendered view, including labels when enabled.
  **Resolution** below **Export PNG** selects 1×, 2× or 4× the current view's
  pixel width and height, with a fresh render at the selected size. It defaults
  to 4× and remembers your last selection in this browser across reloads.
  **Transparent background** below **Export PNG** is enabled by default and
  remembers your choice in this browser across reloads. Uncheck it to use the
  current light/night background.
  **Crop transparent margins** trims fully transparent space around the rendered
  molecule, orbitals and labels. It is off by default and remembers your last
  choice across reloads. It is available when **Transparent background** is on;
  turning transparency off keeps your crop preference for the next transparent export.
- **Export HTML** downloads a single offline `.html` viewer of the current molecule
  and visible orbital. It embeds the exact rendered meshes, vertex colors, original
  shaders, materials, opacity, labels, font, theme and camera. No server, CDN,
  external files or browser storage is required; WebGL 2 is required. Drag to rotate,
  scroll or use +/− to zoom, and use Auto rotate / Pause rotation. Reset view restores
  the exported camera. The initial automatic-rotation state follows the workspace.
  The export dialog also provides an iframe snippet: upload the HTML alongside your
  webpage, or change its `src` to the hosted URL. The host must permit script-enabled
  iframes. Exported views are limited to 25 MB for Figure Editor import compatibility.
  Use **Import HTML chart** in Figure Editor, then double-click the placed view to
  interact. Save snapshot retains a static preview; Figure Editor's existing static
  exports, including HTML report, still use that snapshot. Reopening interaction
  restores the exported view. HTML includes only the selected, already-computed
  surface; use the editable project below to change orbitals or isovalue.
- **Save Project** stores the current project in this browser; later saves update
  the same project. **Save As** creates an independent named copy. **Projects**
  opens a searchable list with names, molecular formulas, sizes and saved times.
  Open a listed project after a reload without importing its file again. Removing
  a saved project requires confirmation and leaves the current workspace open.
  Projects use IndexedDB, with metadata listed separately from the larger data.
  Storage failures are reported without replacing the previous saved copy.
  Projects are local to this site and browser profile; clearing site data removes
  them. Use **Export project file** or **Save file as…** for a portable backup.
  A saved project includes molecular coordinates, scalar grids, the selected orbital, molecular and
  orbital appearance, isovalue, visibility, theme, and camera rotation/zoom/pan.
  Demo projects include every orbital in their list, so reopening and switching
  those orbitals does not require fetching demo data. **Open file** restores a
  `.iboview.json` project and adds it to the browser list; repeated imports of
  the same named file contents reuse its entry. Project files support up to 200 MB;
  molecular imports retain the 35 MB limit below.
  In browsers supporting native file access, **Save file** writes back to the file
  chosen or opened in this page session; **Save file as…** chooses another destination.
  Other browsers download a copy. File access is not retained across page reloads.
  Cmd/Ctrl+S saves to the browser; Cmd/Ctrl+Shift+S opens Save As.
- **Save Config** stores named presets in this browser. Use **Saved configs**
  to switch appearances in any project, including after a page reload. Saving
  the same name updates that preset; the menu shows Custom appearance after edits.
  **Load Config** imports a reusable `.iboview-config.json` file and adds it to the
  menu; a conflicting imported name gets a numbered suffix. **Download file** in
  the save dialog exports the current config for another browser or a backup.
  The trash button removes a saved preset after confirmation, keeping the current
  appearance. Browser presets are local to this site and browser profile; clearing
  site data removes them. Configs include molecular and
  orbital palettes, custom element/phase/bond colors, gradient ranges and effects,
  representation, sizes, materials, opacity, atom/bond visibility, labels and theme.
  Loading a config keeps the target project's molecular data, selected orbital,
  isovalue, orbital-surface visibility, rotation state and camera. Config files
  contain no molecular data and are limited to 64 KB. Up to 100 named configs can
  be saved in the browser; current settings also use the existing browser preferences.

The Cube parser rejects malformed input, multiple scalar fields, ghost atoms, files
over 35 MB, structures with 2,000 or more atoms and grids with 5,000,000 or more
points. Bonds are inferred from distances with IboView's native covalent radii
and cutoff; explicit bond orders and multiple-bond decorations are not imported.

## Rendering provenance

`src/render/NativeIboRenderer.ts` is a WebGL2 port of the rendering subset of
`src/IboView/IvView3D.cpp`. It imports these original files directly at build time:

- `shader/vertex5.glsl` and `shader/vertex5_pass.glsl`
- `shader/pixel_common.glsl` and `shader/pixel5.glsl`
- `shader/pixel5_orb_dp.glsl` and `shader/pixel5_combine_dp.glsl`
- `shader/pixel5_fakeAA2.glsl` for the final antialiasing pass

A GLSL ES 3.00 version/precision prelude is added to the original shader bodies;
the FXAA shader also has C-style float literal suffixes removed for GLSL ES. The
browser adapter makes the depth-fade target a background-color uniform for night
mode. This preserves the three-light shading, 16/64-power specular highlights,
view-dependent rim opacity, depth fade and back-to-front depth peeling. The web
renderer uses 32-bit float depth textures and 12 layers, with native back-face
culling and blending. Material registers come from the bundled `resources/`
presets. It requires WebGL2 and renders at device pixel ratio, capped at 2× and
4096 pixels per axis. The original FXAA postpass smooths the final image.

`src/render/geometry.ts` ports the original cube-edge links, contour tracing and
triangle fans from `IvIsoSurface.cpp`. Atom icospheres, tapered bond cylinders,
element colors and radii follow `IvMesh.cpp`, `IvView3D.cpp` and the native atom
tables. In Smooth mode, atom spheres use subdivision level 4 for up to 256 visible atoms and
native level 3 for larger imports; bonds use 48 radial segments for smoother
close-up silhouettes without changing radii or connectivity.
Orbital surfaces use a tensor Catmull–Rom interpolant with three subdivisions
per source-grid axis and analytic interpolant gradients transformed by the
inverse-transpose grid matrix. Shared fine-grid edges keep neighboring cells
connected. A local-sampling workload limit uniformly lowers subdivision to
two or one for large fields; it is not an exact triangle-count limit.
`buildOrbital(parsed, isovalue, 1)` retains the native grid mesher and its
interpolated finite-difference normals for comparisons.

Interpolation preserves every source sample and estimates values between them;
it does not add wavefunction data. It can introduce between-sample extrema and
additional contours, especially for coarse or noisy imported fields. Surface
phases remain gated by the original sampled minimum and maximum. The desktop
can evaluate analytic orbital gradients directly. Consequently the sampling,
antialiasing and exact pixel output are not identical to every desktop preset.
The Qt widget and SCF/IAO/localization engines have not been compiled to WebAssembly.

The web app has no third-party molecular renderer. It uses React for the
interface and Vite for bundling; the original C++ application is unchanged.

## Scientific data

The demos evaluate the original bundled Molpro wavefunctions without changing
orbital coefficients or signs. These are localized occupied
IBOs, not canonical HOMO/LUMO orbitals. The two surface colors encode the sign of ψ, not
charge. Demo isovalues are amplitudes in bohr^(-3/2); imported Cube fields keep
their original scalar units and are labeled as unspecified fields.

The benzene visual grid is 111 × 117 × 59 with 0.16-bohr spacing. Its lower isovalue
limit of 0.015 keeps the surfaces inside the sampled box. A larger, finer grid
gives a maximum selected-orbital overlap error of 1.19e-4. These grids are for
visualization, not quantitative integration.

See [`public/data/benzene/PROVENANCE.md`](public/data/benzene/PROVENANCE.md) and
the accompanying JSON manifest for the source hash and numerical checks.

The iron carbonyl nitrosyl and rhenium demos also use 0.16-bohr display grids,
about 11.8 points/Å, close to native IboView's default 12 points/Å. The larger
SN2 example uses 0.18 bohr to keep each Cube below the 35 MiB limit. These are
direct evaluations of the source wavefunctions; the stored Cube samples use
no interpolation or amplitude rescaling. Larger, finer grids check the overlaps at 0.14 bohr
(iron/rhenium) and 0.1575 bohr (SN2). Each folder under `public/data/` includes
its original-source hashes, occupations, grid bounds, normalization checks and
selection notes in `manifest.json` and `PROVENANCE.md`. Rhenium uses the source's
ECP valence wavefunction; replaced core orbitals are not reconstructed.
New Cube files are gzip compressed and decoded on demand with the browser's
`DecompressionStream` API. An up-to-date browser supporting WebGL2 and gzip
decompression is required. Only four recently viewed grids are retained in the
demo cache; color choices persist across examples and the camera refits when
switching molecules.

## Structure studio

The Scene inspector includes **Depth opacity**: enable it and drag the line or
the near/middle/far handles to fade geometry with viewing depth. Numeric fields
and arrow keys provide precise control; a drag is one undo step. The curve follows
camera rotation in both projections and multiplies existing object opacity while
preserving element colors and gradients. Projects and interactive HTML retain the
profile; transparent PNGs retain its alpha. Enabled profiles use up to 32 nearest
transparent surface layers per pixel, so exceptionally dense overlaps are approximate.
Disabling the effect retains the curve and restores the original rendering path.

The scene tree controls structure, orbital, unit-cell and coordination-surface
visibility. Select atoms in the canvas or searchable atom list; Shift-click adds
to a selection. Save named selection groups, hide atoms, apply local colors and
relative sizes, or export the selected atoms as XYZ. Measure mode displays the
distance between two atoms or the angle at the middle of three selected atoms.
The Object inspector shows the editing scope; Scene controls background and
lighting. Both side panels can collapse to give the canvas more space.

The canvas header and Scene camera controls switch between **Orthographic**
(parallel, without perspective) and **Perspective** projections. Switching keeps
the rotation, pan and focal-plane scale. Projects and per-geometry camera memory
retain the choice; PNG and interactive HTML exports use the same projection.
Legacy projects open with their original orthographic camera. Perspective uses
a 35° vertical field of view at the fitted scale, with lens zoom for closer views.

Structure color modes include element colors, a uniform color, a gradient on
each atom and a continuous gradient across the whole structure. Two- or
three-color ramps support model-coordinate axes, reversal, strength and extent.
These decorative gradients do not encode chemical properties. Material finish
remains an independent setting. Local colors override the global color mode.

CIF and POSCAR imports support explicit symmetry expansion, triclinic cells and
supercells of up to 1999 atoms. CIF support is limited to ordered CIF1 structures
with fractional coordinates and explicit symmetry operations, except declared
P1. Partial occupancy/disorder, CIF2 and VASP4 without element labels are rejected
with an explanation. No space-group database is used to invent missing symmetry.
The NaCl example provides a starting point for exploring these controls.

Crystal controls expose repeats, cell appearance and an optional upper distance
limit for inferred bonds. Coordination faces are convex hulls of visible neighbors
within the chosen cutoff (maximum 32 neighbors per center). Only the displayed
finite supercell participates: increase repeats and select an interior center
for complete coordination. These displays are not bond-order calculations.

Saved projects include the original crystal source, supercell, groups, local
styles, hidden atoms and scene settings. Undo/redo covers appearance and workspace
edits. The Export dialog groups PNG and interactive HTML output; both include
cell lines and coordination surfaces, with measurements when Measure mode is
active. PNG resolution and transparency preferences remain available.

## Research workflows

The Scene explorer's **Research tools** section opens the following workspaces.

- **Pin current** captures a structure, orbital or trajectory frame with its current
  appearance. **Compare & batch export** displays up to four pins. Add another
  listed orbital directly, or close the dialog, import/switch a structure and pin
  it. Pins and their adjusted cameras survive closing the dialog within this page
  session; they are not stored in projects. Linked cameras share rotation, pan,
  projection and physical scale while retaining independent structure centers.
  Structures are not automatically aligned by atom correspondence. Optional shared
  appearance/isovalue uses the first pin's settings; only compare isovalues for
  fields with compatible physical units.
- **Named views** saves up to 30 camera bookmarks per molecular geometry. Select
  one to restore the same-scene camera immediately. Saving an existing name updates
  it. Views are kept in browser storage and included in project saves; project
  cameras and named views remain separate from reusable appearance configs.
- **Batch figures** exports pinned views or all orbitals listed in the current
  demo/project, optionally at every named view. A single ZIP contains equally sized
  PNGs, a compact two-column panel sheet and `views.json` with camera, appearance,
  source and isovalue metadata. Widths are 1024, 1536 or 2048 pixels; each image has
  a 4:3 scene area plus a white 48-pixel title band. The scene can be transparent.
  Individual cropping is disabled to preserve comparable dimensions. Up to 24
  images and 200 MB may be exported per batch. A rendered panel preview appears
  after export. Independent offscreen rendering leaves the main camera unchanged.
- **Local coordination / XAS** takes a snapshot of the current structure and
  selected absorber (or the first atom). Choose a radius up to 12 Å, an optional
  neighbor element and a shell tolerance. Crystal neighbors are enumerated from
  the full periodic lattice, including triclinic cells and images outside the
  displayed supercell. Finite molecules use their supplied atoms. Shells are
  grouped by element and a bounded distance spread, not by inferred chemical
  bonds. These are structural neighbor counts, not EXAFS fitting results. The
  table, distance distribution and cluster preview share shell colors; selecting
  a shell highlights its atoms. XYZ exports place the absorber at the origin;
  CSV includes site/image identities and relative coordinates; JSON also retains
  cutoff, tolerance, center and lattice provenance. Calculations exceeding one
  million image candidates or 10,000 neighbors report an error without truncating
  counts. Clusters above 1999 atoms remain exportable but cannot be previewed.

**Trajectory XYZ** files open through the normal Open file button. All frames
must retain atom count and element order. Limits are 35 MB, 1000 frames and
200,000 total atom records. A timeline supports stepping, scrubbing, 1–10 fps
playback and looping; rendering readiness controls the actual playback rate.
Selection indices, appearance and camera stay stable between frames. Project
saves embed the full source and current frame, and reopen paused. Reset structure
settings returns to the first frame. Pin any paused frame for comparisons.

An optional energy curve reads explicit comment metadata such as
`energy=-152.34 Hartree`, `E=-123.4 eV` or `energy_eV=-123.4`. Recognized units are
eV, Hartree/Ha/Eh, kJ/mol and kcal/mol. Energies are shown relative to the lowest
supplied value; missing values remain gaps and mixed units suppress the curve.
Unlabelled numbers are never assigned energy units. Click the curve or use its
arrow keys to select a frame. The water-bending example is an illustrative geometry
sequence with no calculated energies. Orbital tracking along a trajectory is not
included.

## Verify

```sh
npm test
npm run build
```

Importer and geometry tests cover invalid inputs, units, field signs, mesh
winding, normal directions, skew and reflected grids, and the bundled demo
orbitals. Demo-loader tests cover gzip assets, retries and equal orbital IDs
across different molecules. To regenerate the data or check the original basis evaluator, install
NumPy in a Python environment and run from the repository root:

```sh
python3 webapp/scripts/generate_demo.py --check
python3 webapp/scripts/generate_complex_demos.py --check
python3 -m unittest discover -s webapp/tests -p '*_test.py' -v
```

The scientific checks compile the actual IrCore harmonic function when a C++
compiler is available, independently compare it with the converter, and verify
Cube axis ordering, source coordinates, s–g harmonics and π/σ reflection symmetry.

Browser acceptance checks: initial π IBO render; switching between all four
examples and their orbitals; switching to σ IBO; changing
material/isovalue/opacity; rotation/zoom and top/side views; hydrogen/label toggles;
XYZ/Cube import; invalid-file recovery; PNG export; narrow-screen layout;
light/night switching and persistence after reload.
Rendering still requires a browser with working WebGL2; a successful build
alone is not a rendering check.

The color-ramp picker and palette definitions are adapted from Dr.XAS's
`frontend/components/xraylarch-web/artefact-viewers/athena-ramp-picker.tsx` and
`frontend/lib/xraylarch-web/athena-{colormaps,plot-colors}.ts` (vendored there
from xraylarch-web). The palette modules in `src/lib/palettes/` retain the
original color stops and interpolation, including Classic and Okabe–Ito.
The ramp's left selected color maps to +ψ and its right selected color to −ψ;
categorical palettes use their first two colors. These are phase colors, not
a continuous scalar scale over the surface. Gradient mode applies a cosmetic
transition over the outer 20% of each connected lobe's length along its outward
axis, from the molecular atom centroid toward the lobe centroid. Centered or
flat lobes without a defined outward extent stay uniform. The tail moves at most
8% along the cmap toward the other phase's selected color (limited to a quarter
of the selected color range). It does not encode amplitude, charge or density.
The spatial weights are cached with the geometry and are independent of the
camera. Palette selection is retained while switching orbitals and is remembered
separately for each molecular geometry across page sessions.

## License

The native-derived viewer and data follow the repository's GPL-3.0 license and
Gerald Knizia's IboView attribution. Self-hosted Figtree is licensed under SIL
OFL 1.1; its full license is in `public/fonts/OFL-Figtree.txt`. React, Lucide,
TypeScript, Vite and Vitest retain their respective package licenses. The FXAA
shader retains its original NVIDIA license notice and contributor credits.
