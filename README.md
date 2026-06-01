# ivory-fang

Interactive Treatment Planner + SVG Odontogram frontend MVP built with Vue 3.

## Features

- 2D inline SVG odontogram with 32 teeth and independent M/D/O/B/L surface state
- Multi-selection via drag-box, Shift+Click, Ctrl/Cmd+Click
- Decoupled pricing matrix with material tier comparison (Good/Better/Best)
- Local persistence using browser `localStorage`
- One-click PDF export using `jsPDF` (odontogram snapshot + itemized procedures)

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## GitHub Pages deployment

This repository now includes `.github/workflows/deploy-pages.yml` and a Pages-safe Vite base path.

To deploy:

1. In GitHub, open **Settings → Pages**.
2. Set **Build and deployment** source to **GitHub Actions**.
3. Push to `main` (or run the workflow manually).
4. Open a PR targeting `main` to trigger a Pages preview deployment for review.

Production URL:

`https://<owner>.github.io/ivory-fang/`

PR previews are exposed through the workflow run `deploy` job output URL.
