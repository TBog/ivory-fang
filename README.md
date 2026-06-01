# ivory-fang

Frontend MVP prototype for an interactive dental treatment planner and 2D SVG odontogram.

## Features
- 32-tooth inline SVG odontogram with drag-box tooth selection.
- Shift/Ctrl/Meta click surface multi-select and toggle.
- Decoupled procedure pricing matrix with live material tier recalculation.
- Local browser persistence using `localStorage`.
- One-click client-side PDF export with odontogram snapshot + itemized totals.

## Run
```bash
npm install
npm run dev
```

## Quality checks
```bash
npm run lint
npm run build
```

## Technical assessment notes
1. **SVG + Three.js sync risk:** keep a single source of truth for selected tooth/surface IDs in a shared store and drive both views from it to avoid race conditions.
2. **3D asset optimization:** use `gltf-transform` (`prune`, `dedup`, `draco`, `meshopt`) and compressed texture formats (KTX2/BasisU).
3. **Persistence for demos:** `localStorage` is sufficient for one-profile loops; switch to IndexedDB (`Dexie`) for multiple patient slots and larger session data.
4. **UI toolkit suggestion:** a lightweight primitive kit (e.g., Radix + simple utility CSS) can speed up planner tables/forms while preserving focus on chart interactions.
