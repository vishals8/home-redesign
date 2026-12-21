# Kitchen Studio

A zero-dependency 2D & 3D kitchen layout planner that runs directly in the browser (Dark Studio theme, desktop & mobile friendly).

## Features

- **Onboarding & Project Naming**
  - Startup welcome modal outlining the 4-step workflow (`Plan in 2D` → `View in 3D` → `Export` → `AI renders`).
  - Name your project on startup (or anytime in **Room Size**); the name saves to `localStorage` and JSON exports, restores on import, and prefixes downloaded filenames.
  - Upload a saved `.json` layout directly from the welcome modal instead of starting with the default layout, or click **Start Empty**.
  - Reopen anytime via the `?` button in the top bar (or opt out with **Don't show on startup**).
- **2D Floor Plan Designer**
  - Drag and drop (or tap/click to add) cabinets, upper cabinets, appliances, islands, countertops, dining tables, and wall openings (doors, windows, sliding doors, open passways).
  - Grid and magnetic snapping (`1"`, `3"`, `6"`, or Free) with live alignment guides and wall-distance callouts.
  - Rotate (`R`), resize via handles or inspector inputs, duplicate (`Cmd/Ctrl+D`), nudge (`Arrow` keys; `Shift+Arrow` = `6"`), delete, and undo/redo (`Cmd/Ctrl+Z`).
  - Editable room dimensions (rectangle or L-shape corner cutout), wall thickness, wall labels, and unit switching (`ft / in`, `in`, `cm`, `mm`).
  - Built-in presets: `L-Shape + Island`, `U-Shape Kitchen`, `Galley Kitchen`, and `Empty Room`.
  - Ergonomic and real-world checks:
    - Sink–Range–Fridge **work triangle** measurement (`12'–26'` target).
    - High-contrast walkway and appliance door-swing clearance overlays (`36"–42"` recommended around islands).
    - Cross-layer rules (countertops sit over base cabinets without false overlaps while warning on tall units/ranges; upper cabinets warn over tall units or windows while allowing over-fridge bridge cabinets and wall-microwave-over-wall-oven stacks).
    - Automatic **dining chair capacity** clamping (`24"` per side chair, `30"+` depth required for end chairs).
- **Interactive 3D WebGL View**
  - Live 1:1 3D model generated from your 2D layout using WebGL 1.0 with procedural floor plank, tile backsplash, stone countertop, and brushed stainless textures.
  - **Layout-aware camera presets** (`Corner A`, `Corner B`, `Sink View`, `Island View`, `Overview`) that automatically frame the room from its open viewing side with smart wall auto-cutaway.
  - Orbit, pan (right/Shift-drag or 2-finger pan), scroll/pinch zoom, and proper over-fridge bridge cabinet clearance.
  - Finish themes (`Warm Modern Oak`, `Classic White & Brass`, `Moody Sage & Walnut`, `Coastal Slate Blue`, `Matte Charcoal Loft`) plus custom color pickers and vertical height sliders (ceiling & upper cabinets).
  - PNG snapshot capture for the current angle or all 4 preset angles (`1280×720`).
- **Mobile Support**
  - Full-screen canvas stage at `≤ 780px` with a bottom tab bar (**Add** · **Plan** · **Edit/Theme**) and safe-area inset support.
  - 2-finger pinch-to-zoom and 2-finger pan in both 2D and 3D views, native vertical scrolling + tap-to-add in the catalog, and larger touch targets.
- **Export, Import & AI Render Prompt Builder**
  - Auto-saves project name, layout, theme, and heights to browser `localStorage`.
  - Simplified **Export & AI Renders** dialog with a **Coming Soon** notice for built-in AI renders and a 2-step workflow for using your own AI tool:
    1. **Export All (JSON + 4 PNGs)** — downloads your versioned layout JSON (with theme & heights) plus 4 crisp `1280×720` 3D angle PNGs.
    2. **Copy AI Prompt** — copies a dynamically generated, layout-exact prompt (room dimensions, heights, theme hex colors, wall-by-wall item order, openings, island/table orientation & seating, and multi-angle instructions asking for 1 render per attached 3D angle).
  - Collapsible **More options** section for individual exports (**JSON**, **2D PNG**, **2D SVG**), **Import Layout JSON**, raw prompt preview, and JSON snapshot copy.

## Getting Started

No build step or dependencies are required. Open `index.html` directly in a browser, or serve the folder locally:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Then visit `http://127.0.0.1:8765`.

## Project Structure

- `index.html` — App shell, organized 3-zone toolbar, 2D SVG canvas, 3D WebGL viewport, mobile tab bar, and dialogs.
- `styles.css` — Dark Studio theme variables, responsive/mobile layout, and modal styling.
- `catalog.js` — Standard kitchen component presets and starter layouts.
- `app.js` — Interactive 2D engine, snapping, validation checks, inspector, project naming, dynamic AI prompt builder, persistence, and export/import.
- `view3d.js` — Self-contained WebGL 3D renderer, procedural textures, layout-aware camera presets, multi-touch controls, and snapshot exporter.
- `data/` — Optional local folder for exported layouts and snapshots (ignored by Git).
