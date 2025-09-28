This document shows recommended steps to deploy the Kastokool backend to Render (free plan) and connect it with a Netlify-hosted frontend.

1) Create a Render account and a new Web Service
   - Connect your GitHub repo and select the repository branch (e.g., main).
   - For the "Build Command" use: npm install --production
   - For the "Start Command" use: npm run start
   - Set the health check path to: /api/health (or remove if not supported)
   - Add environment variables (see .env.production.example)

2) Environment variables to set on Render (make values strong and secret where applicable)
   - JWT_SECRET (strong random string)
   - FRONTEND_ORIGIN = https://your-frontend.netlify.app
   - ADMIN_TOKEN (optional bootstrap token)
   - NODE_ENV=production
   - ENFORCE_HTTPS=true

3) In Netlify
   - Set site environment variable VITE_API_BASE to your Render service URL, e.g.
     VITE_API_BASE=https://kastokool-backend.onrender.com
   - Optionally add a redirect in netlify.toml to proxy /api/* to the Render service (see netlify.toml comments).

4) Security notes
   - Do NOT commit real secrets to the repo. Use Render's dashboard to store secrets.
   - Secure the workbook file: ensure proper file permissions and limit access.

5) After deploy
   - Confirm the backend is responding at https://<your-service>.onrender.com/api/products
   - Update the frontend Netlify site with VITE_API_BASE if not already set and trigger a redeploy.

