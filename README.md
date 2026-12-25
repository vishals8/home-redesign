# Home Studio

A zero-dependency 2D & 3D kitchen and bathroom layout planner that runs directly in the browser (Dark Studio theme, desktop & mobile friendly).

## Features

- **Multi-Room Projects (Kitchen & Bathroom)**
  - Organize multiple independent **Kitchen** and **Bathroom** rooms as tabs inside a single project.
  - Add rooms from the tab bar (`+ Add Room`), switch room types on startup, and rename, duplicate, or delete rooms (directly via each tab's `×` button or inside **Room Size**, protected by an in-app confirmation modal).
  - Independent per-room undo/redo history, finish themes, vertical heights, and starter presets.
  - Forward-compatible `v3` multi-room JSON format that automatically converts legacy single-room (`v1`/`v2`) `localStorage` saves and imported `.json` files into a 1-room project without data loss.
- **Onboarding & Project Naming**
  - Startup welcome modal outlining the workflow (`Plan in 2D` → `View in 3D` → `Export`) with a **Kitchen / Bathroom** picker.
  - Name your project on startup (or anytime in **Room Size**); the name saves to `localStorage` and JSON exports, restores on import, and prefixes downloaded filenames.
  - Upload a saved `.json` layout directly from the welcome modal (with an in-app overwrite warning before replacing your current project), or click **Start Empty**.
  - Reopen anytime via the `?` button in the top bar (or opt out with **Don't show on startup**).
- **2D Floor Plan Designer**
  - **Kitchen catalog:** base & upper cabinets, appliances, islands, countertops, dining tables, and wall openings (doors, windows, sliding doors, open passways).
  - **Bathroom catalog:** single & double vanities, drop-in basin, walk-in showers, alcove & freestanding tubs, shower bench, glass partition, standard & wall-hung toilets, bidet, linen towers, floating shelf, framed mirrors, medicine cabinets, heated towel bar, and shared openings.
  - **Ruler tool:** measure distance along any axis with point snapping.
  - **Multi-Select tool:** marquee box selection plus group move and rotate.
  - Grid and magnetic snapping (`1"`, `3"`, `6"`, or Free) with live alignment guides and wall-distance callouts.
  - Rotate (`R`), resize via handles or inspector inputs, duplicate (`Cmd/Ctrl+D`), nudge (`Arrow` keys; `Shift+Arrow` = `6"`), delete, and per-room undo/redo (`Cmd/Ctrl+Z`).
  - Editable room dimensions (rectangle or L-shape corner cutout), wall thickness, wall labels, and unit switching (`ft / in`, `in`, `cm`, `mm`).
  - **Kitchen presets:** `L-Shape + Island`, `U-Shape Kitchen`, `Galley Kitchen`, and `Empty Room`.
  - **Bathroom presets:** `Primary Bath`, `Full Guest Bath`, `Powder Room`, and `Empty Bathroom`.
  - Ergonomic and real-world checks:
    - Sink–Range–Fridge **work triangle** measurement (`12'–26'` target, hidden on bathroom tabs).
    - High-contrast walkway and appliance door-swing clearance overlays (`36"–42"` recommended around islands).
    - Cross-layer rules (countertops sit over base cabinets without false overlaps while warning on tall units/ranges; upper cabinets/mirrors warn over tall units, linen towers, or windows while allowing over-fridge bridge cabinets and wall-microwave-over-wall-oven stacks).
    - Bathroom plumbing checks (toilet `15"` min centerline to side walls/adjacent fixtures and `21"` min front clearance).
    - Automatic **dining chair capacity** clamping (`24"` per side chair, `30"+` depth required for end chairs).
- **Interactive 3D WebGL View**
  - Live 1:1 3D model generated from your 2D layout using WebGL 1.0 with procedural floor plank/tile, backsplash/shower tile, stone countertop/vanity top, and brushed metal textures.
  - Full 3D fixtures for both kitchens and bathrooms (vanities, tubs, walk-in showers, toilets, mirrors, medicine cabinets, towel bars, etc.).
  - **Layout-aware camera presets** (`Corner A`, `Corner B`, `Sink View` / `Vanity View`, `Island View` / `Shower / Tub`, `Overview`) that automatically frame the room from its open viewing side with smart wall auto-cutaway.
  - Orbit, pan (right/Shift-drag or 2-finger pan), scroll/pinch zoom, and proper over-fridge bridge cabinet clearance.
  - **Kitchen finish themes:** `Warm Modern Oak`, `Classic White & Brass`, `Moody Sage & Walnut`, `Coastal Slate Blue`, `Matte Charcoal Loft`.
  - **Bathroom finish themes:** `Spa Marble`, `Terrazzo & Brass`, `Moody Green Bath`, `Matte Black Bath`, `Warm Travertine`.
  - Custom color pickers, vertical height sliders (ceiling & upper cabinet/mirror top), and PNG snapshot capture for the current angle or all 4 preset angles (`1280×720`).
- **Mobile Support**
  - Full-screen canvas stage at `≤ 780px` with a bottom tab bar (**Add** · **Plan** · **Edit/Theme**) and safe-area inset support.
  - Scrollable room tabs strip, 2-finger pinch-to-zoom and 2-finger pan in both 2D and 3D views, native vertical scrolling + tap-to-add in the catalog, mobile-friendly modals, and larger touch targets.
- **Export, Import & AI Render Prompt Builder**
  - Auto-saves project name, all rooms, themes, and heights to browser `localStorage`.
  - **Export & AI Renders** dialog displays exactly which room(s) are included (active room for the 4 3D PNGs + prompt, all rooms in the project JSON), with a **Coming Soon** notice for built-in AI renders and a 2-step workflow:
    1. **Export All (JSON + 4 PNGs)** — downloads the full multi-room `v3` layout JSON plus 4 `1280×720` 3D angle PNGs for the active room.
    2. **Copy AI Prompt** — copies a dynamically generated, layout-exact prompt for the active room (dimensions, heights, theme hex colors, wall-by-wall item order, openings, and angle framing).
  - Collapsible **More options** section for individual exports (**JSON**, **2D PNG**, **2D SVG**), **Import Layout JSON** (with in-app confirmation modal), raw prompt preview, and JSON snapshot copy.

## Getting Started

No build step or dependencies are required. Open `index.html` directly in a browser, or serve the folder locally:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Then visit `http://127.0.0.1:8765`.

## Project Structure

- `index.html` — App shell, toolbar, room tabs bar, 2D SVG canvas, 3D WebGL viewport, mobile tab bar, and dialogs (including in-app confirm/notice modal).
- `styles.css` — Dark Studio theme variables, room tab bar, responsive/mobile layout, and modal styling.
- `catalog.js` — Standard kitchen & bathroom component catalogs and starter layouts.
- `app.js` — Multi-room state & `v1`/`v2`→`v3` migration, interactive 2D engine (snapping, ruler, multi-select), validation checks, inspector, project naming, dynamic AI prompt builder, persistence, and export/import.
- `view3d.js` — Self-contained WebGL 3D renderer, kitchen & bathroom procedural meshes/textures, finish themes, layout-aware camera presets, multi-touch controls, and snapshot exporter.
- `data/` — Optional local folder for exported layouts and snapshots (ignored by Git).
