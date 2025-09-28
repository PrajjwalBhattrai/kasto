Netlify deployment notes

This repository contains a Vite React frontend and an Express-based backend in `server/server.js`.

Static deploy (recommended):
- Build the frontend with `npm run build` (Netlify will run this during deploy).
- Set Netlify site `Build command` to `npm run build` and `Publish directory` to `dist` (already configured in `netlify.toml`).
- Deploy the Express backend separately (Railway, Render, Heroku, VPS) and set the environment variable `VITE_API_BASE` in Netlify to the backend URL.

Netlify Dev (local testing):
- `netlify dev` will run the command under `[dev]` in `netlify.toml`. We configured it to `npm run start:server`, which starts the Express server locally for API testing.
- If you prefer to run the Vite dev server as well, run `npm run dev` in a separate terminal and point the frontend to `http://localhost:3001` via `VITE_API_BASE`.

Serverless on Netlify (optional):
- To host API endpoints on Netlify itself, convert the Express routes you need to serverless functions under `netlify/functions/` and update `_redirects` or `netlify.toml` so `/api/*` routes to `/.netlify/functions/:splat`.

Troubleshooting:
- If you see HTML (index.html) returned from `/api/*` endpoints on Netlify, it means the request hit the static site fallback. Ensure `/api/*` is routed to your backend or functions before the SPA catch-all.
