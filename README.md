# Kitchen Studio

A zero-dependency 2D & 3D kitchen layout planner that runs directly in the browser.

## Features

- **2D Floor Plan Designer**
  - Drag and drop (or click to add) cabinets, upper cabinets, appliances, islands, countertops, dining tables, and wall openings (doors, windows, sliding doors, open passways).
  - Grid and magnetic snapping (`1"`, `3"`, `6"`, or Free) with live alignment guides and wall-distance callouts.
  - Rotate (`R`), resize via handles or inspector inputs, duplicate (`Cmd/Ctrl+D`), nudge (`Arrow` keys; `Shift+Arrow` = `6"`), delete, and undo/redo (`Cmd/Ctrl+Z`).
  - Editable room dimensions (rectangle or L-shape corner cutout), wall thickness, wall labels, and unit switching (`ft / in`, `in`, `cm`, `mm`).
  - Built-in presets: `L-Shape + Island`, `U-Shape Kitchen`, `Galley Kitchen`, and `Empty Room`.
  - Ergonomic and real-world checks:
    - Sink–Range–Fridge **work triangle** measurement (`12'–26'` target).
    - Walkway and appliance door-swing clearance overlays (`36"–42"` recommended around islands).
    - Cross-layer rules (countertops sit over base cabinets without false overlaps while warning on tall units/ranges; upper cabinets warn over tall units or windows while allowing over-fridge bridge cabinets and wall-microwave-over-wall-oven stacks).
    - Automatic **dining chair capacity** clamping (`24"` per side chair, `30"+` depth required for end chairs).
- **Interactive 3D WebGL View**
  - Live 1:1 3D model generated from your 2D layout with procedural floor plank, tile backsplash, stone countertop, and brushed stainless textures.
  - Orbit, pan (right/Shift-drag), scroll zoom, camera presets (`Corner A`, `Corner B`, `Sink View`, `Island View`, `Overview`), and auto-hide front walls.
  - Finish themes (`Warm Modern Oak`, `Classic White & Brass`, `Moody Sage & Walnut`, `Coastal Slate Blue`, `Matte Charcoal Loft`) plus custom color pickers and vertical height sliders (ceiling & upper cabinets).
  - PNG snapshot capture for the current angle or all 4 preset angles (`1280×720`).
- **Local Save, Export & Import**
  - Auto-saves layout, theme, and heights to browser `localStorage`.
  - Unified **Export** dialog: download the complete bundle (JSON with theme + 4 3D angle PNGs), JSON only, 2D PNG, or 2D SVG, and import saved JSON layouts back into the planner.

## Getting Started

No build step or dependencies are required. Open `index.html` directly in a browser, or serve the folder locally:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Then visit `http://127.0.0.1:8765`.

## Project Structure

- `index.html` — App shell, 2D SVG canvas, 3D WebGL viewport, and dialogs.
- `styles.css` — Studio layout and responsive styling.
- `catalog.js` — Standard kitchen component presets and starter layouts.
- `app.js` — Interactive 2D engine, snapping, validation checks, inspector, persistence, and export/import.
- `view3d.js` — Self-contained WebGL 3D renderer, procedural textures, camera presets, and snapshot exporter.
- `data/` — Optional local folder for exported layouts and snapshots (ignored by Git).
