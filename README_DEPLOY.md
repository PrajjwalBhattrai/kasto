Deploy notes — build base path

If you deploy this app to a subpath (for example: https://example.com/kastokool/), you must tell Vite the base path so static assets and the router resolve correctly.

1) Build with base on the CLI

Windows (PowerShell):

npx vite build --base=/kastoKool/

This will produce a build that references `/kastokool/` as the root for assets.

2) Or set base in `vite.config.ts`

// vite.config.ts
export default defineConfig({
  base: '/kastoKool/',
  // ...other settings
});

3) Or set `VITE_BASE` env var when building and the app will pick up `import.meta.env.BASE_URL` automatically at runtime.

4) Router compatibility

`src/App.tsx` now sets the BrowserRouter basename from Vite's base URL:

const base = import.meta.env.BASE_URL || '/';
<BrowserRouter basename={base}>...

This ensures that React Router will generate and resolve client-side paths consistently with Vite's base.

5) Server configuration

When serving a single-page app from a subpath, ensure your server is configured to serve `index.html` for any requests under that subpath (HTML5 history fallback). For the included Express server, ensure static middleware is mounted and a fallback route for unknown paths returns the SPA index.

Server setup in this repo

The Express server (`server/server.js`) now attempts to serve the built client from `dist/` if it exists and provides an SPA fallback for non-API routes. It respects a `FRONTEND_BASE` (or `VITE_BASE`) environment variable:

- If `FRONTEND_BASE` is `/kastokool/`, static files are mounted at that subpath and unknown routes under that subpath return `dist/index.html`.
- If `FRONTEND_BASE` is `/` (default), `dist/` is served from the root and unknown non-API routes return `dist/index.html`.

Example server env before starting server (PowerShell):

```powershell
$env:FRONTEND_BASE = '/kastokool/'
node server/server.js
```

This will make the server serve built files under the `/kastokool/` path and return `index.html` for client-side routes.

6) Quick tips

- Replace internal anchors (`<a href="/...">`) with `<Link to="/...">` for client-side navigation.
- Avoid `href="#"` anchors — use `<button>` or actual links instead.
- Add tests (Playwright/Cypress) that navigate to a few pages to catch routing regressions.

If you want, I can add a tiny Playwright smoke test to confirm navigation to `/`, `/shop`, `/contact`, and `/login` works in CI.

Running the Playwright smoke test locally

1) Install dependencies (dev deps include Playwright):

npm install

2) Build and preview in one terminal:

npm run build
npm run preview

3) In another terminal run the E2E tests:

npm run test:e2e

Note: Playwright will expect the preview server at `http://localhost:4173` by default. If `vite preview` runs on a different port, set `E2E_BASE_URL` before running the tests.

Dev API proxy & "Unexpected token '<'" error

If you see an error like:

  Unexpected token '<', "<!DOCTYPE "... is not valid JSON

This usually means your frontend tried to parse an HTML response (often `index.html`) as JSON. Common causes:

- The backend server isn't running, so the dev server's fallback served `index.html` instead of JSON.
- The frontend request is hitting the wrong origin/path (no proxy configured in dev).

Fixes:

1) Run the backend API during development:

  node server/server.js

2) Use the Vite dev proxy (already configured) so `/api` requests are forwarded to `http://localhost:3001` during `npm run dev`.

3) Optionally set VITE_API_BASE in your env and the client will use it for absolute API calls:

  $env:VITE_API_BASE = 'http://localhost:3001'

After ensuring the API server is running or the proxy is configured, the signup/login endpoints should return JSON and stop producing the "Unexpected token '<'" errors.