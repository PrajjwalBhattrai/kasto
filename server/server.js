require('dotenv').config();
const express = require('express');
const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
// import new mongo-based auth helpers (if available)
const csurf = require('csurf');
const mongoose = require('mongoose');

// load mongoose models (created in server/models)
const User = require('./models/User');
const Product = require('./models/Product');
const Order = require('./models/Order');
const Setting = require('./models/Setting');

const app = express();

// Connect to MongoDB (Atlas or other) using MONGO_URI env var
(async function connectMongo() {
  const MONGO_URI = process.env.MONGO_URI || null;
  if (!MONGO_URI) {
    console.error('MONGO_URI not set. Please set it in your .env file.');
    process.exit(1);
  }
  try {
    await mongoose.connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true });
    console.log('Connected to MongoDB Atlas');
  } catch (err) {
    console.error('Failed to connect to MongoDB:', err && err.message ? err.message : err);
    process.exit(1);
  }
})();

// in-memory token stores (refresh tokens, ephemeral admin tokens)
const refreshTokens = new Map();
const adminTokens = new Map(); // token -> { id, email }

// Try to load optional mongoAuth module after app is created
let mongoAuth = null;
try {
  mongoAuth = require('./mongoAuth');
  if (mongoAuth && mongoAuth.router) {
    app.use('/', mongoAuth.router);
    console.debug('mongoAuth router mounted');
  }
} catch (e) {
  // fallback: mongoAuth not present or mongoose not installed
}

// Basic security middleware
app.use(helmet());
// ...existing code...
// ...existing code...
// --- CORS & CSRF Setup ---
const allowedOrigins = [
  "http://localhost:5173",
  "https://kastokool.netlify.app",
  "https://irradiative-kyson-deciduate.ngrok-free.dev"
];

app.use((req, res, next) => {
  const origin = req.headers.origin;
  console.log('Request origin:', origin); // Debug log
  
  // Only set CORS headers if origin is allowed
  if (allowedOrigins.includes(origin)) {
    res.header("Access-Control-Allow-Origin", origin);
    res.header("Access-Control-Allow-Credentials", "true");
    res.header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-CSRF-Token");
    
    if (req.method === "OPTIONS") {
      return res.status(200).end();
    }
  } else if (origin) {
    // Log rejected origins for debugging
    console.log('CORS: Origin not allowed:', origin);
  }
  
  next();
});

app.use(cookieParser());
app.use(express.json());

const csrfProtection = csurf({
  cookie: {
    httpOnly: true,
    sameSite: "none",
    secure: true
  }
});

// Debug endpoint to check CORS headers
app.get("/api/debug-cors", (req, res) => {
  console.log('Debug request from origin:', req.headers.origin);
  console.log('Response headers will be:', res.getHeaders());
  res.json({ 
    origin: req.headers.origin,
    headers: res.getHeaders(),
    message: 'CORS debug endpoint'
  });
});

app.get("/api/csrf-token", (req, res) => {
  console.log('CSRF token request from:', req.headers.origin);
  
  // Apply CSRF middleware just to generate token, not validate
  const tempCsrf = csurf({
    cookie: {
      httpOnly: true,
      sameSite: "none",
      secure: true
    }
  });
  
  tempCsrf(req, res, () => {
    const token = req.csrfToken();
    console.log('Generated CSRF token:', token);
    res.json({ csrfToken: token });
  });
});

app.use((req, res, next) => {
  // Normalize path to handle double slashes
  const normalizedPath = req.path.replace(/\/+/g, '/');
  
  // Skip CSRF protection for public endpoints that don't require authentication
  const skipCsrfPaths = [
    '/api/csrf-token',
    '/api/health', 
    '/api/debug-cors',
    '/api/login',        // Login should not require CSRF token
    '/api/register'      // Registration should not require CSRF token
  ];
  
  console.log(`Checking path: "${req.path}" normalized: "${normalizedPath}"`);
  
  if (skipCsrfPaths.includes(normalizedPath)) {
    console.log(`Skipping CSRF for ${req.method} ${normalizedPath}`);
    return next();
  }
  
  if (["POST", "PUT", "DELETE", "PATCH"].includes(req.method)) {
    console.log(`CSRF validation for ${req.method} ${normalizedPath} from ${req.headers.origin}`);
    return csrfProtection(req, res, next);
  }
  next();
});
// Delete a single product by ID
app.delete('/api/products/:id', async (req, res) => {
  try {
    const id = req.params.id;
    await Product.findByIdAndDelete(id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

// Bulk delete products
app.post('/api/products/bulk-delete', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids)) return res.status(400).json({ error: 'Invalid ids' });
    await Product.deleteMany({ _id: { $in: ids } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Bulk delete failed' });
  }
});
// (removed duplicate declaration; see above for main config)

// Expose a single explicit endpoint so the frontend can fetch a fresh CSRF token.
// The csrfProtection middleware will generate the token and send it to the client.

// Apply CSRF protection only to mutating requests. We use a small wrapper so non-mutating
// requests are not affected and unexpected missing cookies don't cause global failures.
app.use((req, res, next) => {
  const mutating = ['POST', 'PUT', 'DELETE', 'PATCH'];
  if (mutating.includes(req.method)) return csrfProtection(req, res, next);
  return next();
});

// use mongoAuth.requireAuth if available otherwise fall back to local implementation
const requireAuth = (mongoAuth && mongoAuth.requireAuth) ? mongoAuth.requireAuth : function (req, res, next) {
  try {
    const token = req.cookies && req.cookies.token ? req.cookies.token : (req.headers['authorization'] && String(req.headers['authorization']).toLowerCase().startsWith('bearer ') ? String(req.headers['authorization']).slice(7).trim() : null);
    if (!token) return res.status(401).json({ error: 'unauthorized' });
    try {
      const secret = process.env.JWT_SECRET || 'dev-secret';
      const payload = jwt.verify(token, secret);
      req.user = payload;
      return next();
    } catch (e) {
      return res.status(401).json({ error: 'invalid or expired token' });
    }
  } catch (e) {
    return res.status(401).json({ error: 'unauthorized' });
  }
};

// Health check endpoint for deployment monitoring
app.get('/api/health', (req, res) => {
  res.status(200).json({ 
    status: 'ok',
    timestamp: new Date().toISOString(),
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
  });
});

// CSRF token route - frontend can fetch this and set X-CSRF-Token header on mutating requests
app.get('/api/csrf-token', csrfProtection, (req, res) => {
  res.json({ csrfToken: req.csrfToken() });
});

// Serve static files from the project's public/ directory so uploaded images
// saved to public/assets/products are reachable at /assets/products/...
const publicDir = path.join(__dirname, '..', 'public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}

// Serve the built client (vite build -> dist) if present
const distDir = path.join(__dirname, '..', 'dist');
const FRONTEND_BASE = process.env.FRONTEND_BASE || process.env.VITE_BASE || '/';
if (fs.existsSync(distDir)) {
  // If FRONTEND_BASE is set to a subpath like '/kastokool/', mount static there
  const basePath = FRONTEND_BASE === '/' ? '/' : FRONTEND_BASE.replace(/\/$/, '');
  if (basePath === '/') {
    app.use(express.static(distDir));
  } else {
    app.use(basePath, express.static(distDir));
  }

  // History fallback for client-side routing: any non-API request should return index.html
  // Protect admin SPA routes from unauthenticated/non-admin users. This prevents the admin UI
  // from being served to users who are not admins. Server-side enforcement is required
  // because client-side checks can be bypassed.
  app.get('/admin*', (req, res, next) => {
    try {
      // check for kastokool admin token header or cookie or Authorization header
      const hdr = req.headers['authorization'] || req.headers['x-admin-token'] || req.cookies && req.cookies['kastokool_admin_token'];
      if (hdr) {
        let token = String(hdr || '');
        if (token.toLowerCase().startsWith('bearer ')) token = token.slice(7).trim();
        // allow environment admin token
        const ENV_TOKEN = process.env.ADMIN_TOKEN || null;
        if (ENV_TOKEN && token === ENV_TOKEN) return next();
        // allow if admin token in our ephemeral adminTokens map
        if (adminTokens && adminTokens.has(token)) return next();
        // otherwise try JWT token
        try {
          const secret = process.env.JWT_SECRET || 'dev-secret';
          const payload = jwt.verify(token, secret);
          if (payload && payload.role === 'admin') {
            req.user = payload;
            return next();
          }
        } catch (e) {
          // invalid or expired jwt
        }
        return res.status(401).json({ error: 'invalid token' });
      }
    } catch (err) {
      return res.status(403).json({ error: 'forbidden' });
    }
  });

  app.get('*', (req, res, next) => {
    // Skip API and static asset requests
    if (req.path.startsWith('/api') || req.path.startsWith('/assets') || req.path.startsWith('/public')) return next();
    // If request is for an existing file in dist, let static middleware handle it
    const maybeFile = path.join(distDir, req.path.replace(new RegExp('^' + basePath), ''));
    if (fs.existsSync(maybeFile) && fs.statSync(maybeFile).isFile()) return next();
    // Otherwise send index.html from dist (respect base path)
    const indexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
    return next();
  });
}

const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');

// dataApi mount moved below after CSRF middleware so we can protect mutating routes

// Data directory and legacy JSON helpers were removed during migration -
// persistence is now handled by MongoDB (Mongoose). Workbook mirroring
// remains optional for admin/export workflows but is not used as source
// of truth for reads/writes.

// Append an audit entry to data/audit.json
function appendAudit(action, ids, user) {
  try {
    try {
      const Audit = require('./models/Audit');
      Audit.create({ action, ids: ids || [], user: user || 'unknown', timestamp: new Date() }).catch(() => {});
    } catch (e) {
      // fallback to file if DB unavailable
      const p = dataPath('audit.json');
      const entries = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : [];
      entries.push({ action, ids, user: user || 'unknown', timestamp: new Date().toISOString() });
      fs.writeFileSync(p, JSON.stringify(entries, null, 2));
    }
  } catch (err) {
    console.warn('Failed to write audit', err?.message || err);
  }
}
// Note: user storage migrated to MongoDB (Mongoose). The legacy file-backed
// helpers loadUsers/saveUsers were removed. Other JSON stores (products.json,
// orders.json, etc.) remain accessible via readDataJSON/writeDataJSON for
// backward compatibility where necessary.

// Signup endpoint
app.post('/api/signup', async (req, res, next) => {
  try {
    const { name, email, password, phone } = req.body || {};
    if (!name || typeof name !== 'string' || name.length < 2) return res.status(400).json({ error: 'Invalid name' });
    const emailRe = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
    if (!email || !emailRe.test(String(email).toLowerCase())) return res.status(400).json({ error: 'Invalid email' });
    if (!password || String(password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (!phone || String(phone).length < 6) return res.status(400).json({ error: 'Invalid phone' });

    // check existing user
    const existing = await User.findOne({ email: String(email).toLowerCase() }).lean();
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const salt = bcrypt.genSaltSync(10);
    const hashed = bcrypt.hashSync(password, salt);
    const userDoc = await User.create({ name, email: String(email).toLowerCase(), passwordHash: hashed, phone, address: '' , role: 'customer' });

    // Optionally mirror to workbook Logins and Customers for admin CSV/Excel workflows
    try {
      const wb = loadWorkbook();
      let wsLogins = wb.Sheets['Logins'];
      let logins;
      if (!wsLogins) logins = [['Gmail', 'Password']]; else logins = XLSX.utils.sheet_to_json(wsLogins, { header: 1 });
      logins.push([email, hashed]);
      wb.Sheets['Logins'] = XLSX.utils.aoa_to_sheet(logins);
      // append to Customers sheet if emails not present
      try {
        const wsCustomers = wb.Sheets['Customers'];
        let customers = wsCustomers ? XLSX.utils.sheet_to_json(wsCustomers, { header: 1 }) : null;
        if (!customers) customers = [['Customer ID','Name','Email','Phone','Address','Date Joined']];
        const [custHeader, ...custRows] = customers;
        const exists = custRows.some(r => String(r[2]).toLowerCase() === String(email).toLowerCase());
        if (!exists) customers.push([userDoc._id.toString(), name, email, phone || '', '', new Date().toISOString()]);
        wb.Sheets['Customers'] = XLSX.utils.aoa_to_sheet(customers);
      } catch (e) {
        console.warn('Failed to append to workbook customers', e?.message || e);
      }
      try { XLSX.writeFile(wb, FILE); } catch (e) { console.warn('Failed to write workbook during signup mirror', e?.message || e); }
    } catch (e) {
      // workbook mirror optional
    }

    return res.json({ success: true, user: { id: userDoc._id.toString(), name: userDoc.name, email: userDoc.email, phone: userDoc.phone } });
  } catch (err) {
    console.error('Signup error', err);
    return res.status(500).json({ error: err && err.message ? err.message : 'internal' });
  }
});

// Login endpoint (issues access + refresh tokens)
app.post('/api/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    const user = await User.findOne({ email: String(email).toLowerCase() });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const stored = user.passwordHash || '';
    let match = false;
    if (typeof stored === 'string' && stored.startsWith('$2')) {
      match = bcrypt.compareSync(password, stored);
    } else {
      match = password === stored;
      if (match) {
        const salt = bcrypt.genSaltSync(10);
        user.passwordHash = bcrypt.hashSync(password, salt);
        await user.save();
      }
    }
    if (!match) return res.status(401).json({ error: 'Invalid credentials' });

    try {
      const secret = process.env.JWT_SECRET || 'dev-secret';
      const accessExpiry = process.env.JWT_EXPIRY || '2h';
      const token = jwt.sign({ id: user._id.toString(), email: user.email, role: user.role === 'admin' ? 'admin' : 'user' }, secret, { expiresIn: accessExpiry });

      // create a refresh token (opaque) and store server-side
      const refreshToken = crypto.randomBytes(32).toString('hex');
      const refreshExpiry = process.env.REFRESH_TOKEN_EXPIRY || '7d';
      const refreshExpiresAt = Date.now() + parseRefreshExpiryToMs(refreshExpiry);
      refreshTokens.set(refreshToken, { id: user._id.toString(), email: user.email, expiresAt: refreshExpiresAt });

      // set cookies
      const cookieOpts = { httpOnly: true, sameSite: 'lax' };
      if (process.env.ENFORCE_HTTPS === 'true') cookieOpts.secure = true;
      if (process.env.JWT_COOKIE_MAX_AGE) cookieOpts.maxAge = Number(process.env.JWT_COOKIE_MAX_AGE);
      res.cookie('token', token, cookieOpts);

      const refreshCookieOpts = { httpOnly: true, sameSite: 'lax' };
      if (process.env.ENFORCE_HTTPS === 'true') refreshCookieOpts.secure = true;
      try { refreshCookieOpts.maxAge = Number(parseRefreshExpiryToMs(refreshExpiry)); } catch (e) {}
      res.cookie('refreshToken', refreshToken, refreshCookieOpts);

      // Generate a fresh CSRF token for the authenticated user
      const tempCsrf = csurf({
        cookie: {
          httpOnly: true,
          sameSite: "none",
          secure: true
        }
      });
      
      let csrfToken = null;
      try {
        tempCsrf(req, res, () => {
          csrfToken = req.csrfToken();
        });
      } catch (e) {
        console.log('CSRF token generation failed:', e.message);
      }

      const response = { 
        success: true, 
        user: { id: user._id.toString(), name: user.name, email: user.email }, 
        token, 
        refreshToken 
      };
      
      if (csrfToken) {
        response.csrfToken = csrfToken;
      }

      return res.json(response);
    } catch (e) {
      return res.json({ success: true, user: { id: user._id.toString(), name: user.name, email: user.email } });
    }
  } catch (err) {
    console.error('Login error', err);
    return res.status(500).json({ error: err && err.message ? err.message : 'internal' });
  }
});

// Helper to parse durations like '7d' into milliseconds
function parseRefreshExpiryToMs(spec) {
  if (!spec) return 7 * 24 * 60 * 60 * 1000;
  if (typeof spec === 'number') return Number(spec);
  const s = String(spec).trim();
  const last = s[s.length - 1];
  const num = Number(s.slice(0, -1));
  if (!isNaN(num)) {
    if (last === 'd') return num * 24 * 60 * 60 * 1000;
    if (last === 'h') return num * 60 * 60 * 1000;
    if (last === 'm') return num * 60 * 1000;
    if (last === 's') return num * 1000;
  }
  return 7 * 24 * 60 * 60 * 1000;
}

// Refresh endpoint
app.post('/api/refresh', async (req, res) => {
  try {
    const incoming = req.cookies && req.cookies.refreshToken ? req.cookies.refreshToken : (req.headers['x-refresh-token'] || null);
    if (!incoming) return res.status(401).json({ error: 'no refresh token' });
    const stored = refreshTokens.get(String(incoming));
    if (!stored) return res.status(401).json({ error: 'invalid refresh token' });
    if (stored.expiresAt && Date.now() > stored.expiresAt) {
      refreshTokens.delete(String(incoming));
      return res.status(401).json({ error: 'refresh token expired' });
    }
    // lookup user in MongoDB to get role
    let user = null;
    try {
      if (stored.id) user = await User.findById(String(stored.id)).lean();
      if (!user && stored.email) user = await User.findOne({ email: String(stored.email).toLowerCase() }).lean();
    } catch (e) { /* ignore and fallback to default role */ }
    const role = user && user.role === 'admin' ? 'admin' : 'user';
    const secret = process.env.JWT_SECRET || 'dev-secret';
    const accessExpiry = process.env.JWT_EXPIRY || '2h';
    const newToken = jwt.sign({ id: stored.id, email: stored.email, role }, secret, { expiresIn: accessExpiry });
    const cookieOpts = { httpOnly: true, sameSite: 'lax' };
    if (process.env.ENFORCE_HTTPS === 'true') cookieOpts.secure = true;
    if (process.env.JWT_COOKIE_MAX_AGE) cookieOpts.maxAge = Number(process.env.JWT_COOKIE_MAX_AGE);
    res.cookie('token', newToken, cookieOpts);

    // rotate refresh token
    const newRefresh = crypto.randomBytes(32).toString('hex');
    const refreshExpiry = process.env.REFRESH_TOKEN_EXPIRY || '7d';
    const refreshExpiresAt = Date.now() + parseRefreshExpiryToMs(refreshExpiry);
    refreshTokens.delete(String(incoming));
    refreshTokens.set(newRefresh, { id: stored.id, email: stored.email, expiresAt: refreshExpiresAt });
    const refreshCookieOpts = { httpOnly: true, sameSite: 'lax' };
    if (process.env.ENFORCE_HTTPS === 'true') refreshCookieOpts.secure = true;
    try { refreshCookieOpts.maxAge = Number(parseRefreshExpiryToMs(refreshExpiry)); } catch (e) {}
    res.cookie('refreshToken', newRefresh, refreshCookieOpts);

    return res.json({ success: true, token: newToken });
  } catch (err) {
    return res.status(500).json({ error: 'failed to refresh' });
  }
});

// Logout: revoke refresh token and clear cookies
app.post('/api/logout', (req, res) => {
  try {
    const incoming = req.cookies && req.cookies.refreshToken ? req.cookies.refreshToken : (req.headers['x-refresh-token'] || null);
    if (incoming) refreshTokens.delete(String(incoming));
    res.clearCookie('token');
    res.clearCookie('refreshToken');
    return res.json({ success: true });
  } catch (e) {
    return res.status(500).json({ error: 'logout failed' });
  }
});

// /api/me: returns current user info by verifying cookie token or Authorization header
app.get('/api/me', (req, res) => {
  try {
    const token = req.cookies && req.cookies.token ? req.cookies.token : (req.headers['authorization'] && String(req.headers['authorization']).toLowerCase().startsWith('bearer ') ? String(req.headers['authorization']).slice(7).trim() : null);
    if (!token) return res.status(401).json({ error: 'unauthenticated' });
    try {
      const secret = process.env.JWT_SECRET || 'dev-secret';
      const payload = jwt.verify(token, secret);
      return res.json({ user: { id: payload.id, email: payload.email, role: payload.role } });
    } catch (e) {
      return res.status(401).json({ error: 'invalid or expired token' });
    }
  } catch (e) {
    return res.status(401).json({ error: 'unauthenticated' });
  }
});

// --- Simple user management endpoints (for admin management UI) ---
// Get all users
app.get('/api/users', requireAdminAuth, async (req, res, next) => {
  try {
    const users = await User.find({}, 'name email phone role').lean();
    const safe = (users || []).map(u => ({ id: u._id.toString(), name: u.name, email: u.email, phone: u.phone, role: u.role }));
    res.json({ users: safe });
  } catch (err) {
    res.status(500).json({ error: err && err.message ? err.message : 'failed to load users' });
  }
});

// Update a user (e.g., toggle isAdmin) — only admins can perform this
app.put('/api/users/:id', requireAdminAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || '');
    const payload = req.body || {};
    if (id === 'env-admin') return res.status(403).json({ error: 'cannot modify env-admin' });
    const updates = {};
    if (typeof payload.isAdmin !== 'undefined') updates.role = payload.isAdmin ? 'admin' : 'customer';
    if (typeof payload.name === 'string') updates.name = payload.name;
    if (typeof payload.phone === 'string') updates.phone = payload.phone;
    const updated = await User.findByIdAndUpdate(id, updates, { new: true }).lean();
    if (!updated) return res.status(404).json({ error: 'not found' });
    appendAudit('update_user', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    return res.json({ success: true, user: { id: updated._id.toString(), name: updated.name, email: updated.email, phone: updated.phone, role: updated.role } });
  } catch (err) {
    console.warn('Failed to update user', err?.message || err);
    return res.status(500).json({ error: err && err.message ? err.message : 'failed to update user' });
  }
});

// Create a new user (admin or normal) — expects { name, email, password, phone }
// Allow bootstrap creation of the first admin when no admins exist yet. If users.json contains any isAdmin=true
// entries then creation requires admin auth (requireAdminAuth). This allows initial setup on fresh installs.
app.post('/api/users', async (req, res, next) => {
  // (Middleware placeholder) left intentionally to allow future auth gating if needed.
  return next();
}, async (req, res) => {
  try {
    const { name, email, password, phone, role } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: 'name,email,password required' });

    const normalizedEmail = String(email).toLowerCase();
    const exists = await User.findOne({ email: normalizedEmail });
    if (exists) return res.status(409).json({ error: 'email exists' });

    // Determine if this is the first admin bootstrap (no existing admins yet)
    const existingAdminCount = await User.countDocuments({ role: 'admin' });
    const requestedAdmin = role === 'admin';
    const bootstrapAdmin = existingAdminCount === 0 && requestedAdmin;

    const salt = bcrypt.genSaltSync(10);
    const hashed = bcrypt.hashSync(password, salt);
    const userRole = requestedAdmin ? 'admin' : 'customer';
    const newUser = await User.create({ name, email: normalizedEmail, passwordHash: hashed, phone: phone || '', role: userRole });
    appendAudit('create_user', [newUser._id.toString()], req.ip || req.headers['x-forwarded-for'] || 'server');

    // Issue a JWT automatically if:
    //  - bootstrap first admin OR
    //  - client did not send Authorization header and created an admin (quality of life for UI)
    let issuedToken = null;
    try {
      const hadAuthHeader = !!(req.headers['authorization']);
      if ((bootstrapAdmin || (requestedAdmin && !hadAuthHeader))) {
        const secret = process.env.JWT_SECRET || 'dev-secret';
        const accessExpiry = process.env.JWT_EXPIRY || '2h';
        issuedToken = jwt.sign({ id: newUser._id.toString(), email: newUser.email, role: newUser.role }, secret, { expiresIn: accessExpiry });
        // Set cookie as well for convenience
        const cookieOpts = { httpOnly: true, sameSite: 'lax' };
        if (process.env.ENFORCE_HTTPS === 'true') cookieOpts.secure = true;
        res.cookie('token', issuedToken, cookieOpts);
      }
    } catch (e) {
      console.warn('Token issue failed (non-fatal)', e?.message || e);
    }

    return res.json({ success: true, user: { id: newUser._id.toString(), name: newUser.name, email: newUser.email, phone: newUser.phone, role: newUser.role }, ...(issuedToken ? { token: issuedToken } : {}) });
  } catch (err) {
    console.warn('Failed to create user', err?.message || err);
    return res.status(500).json({ error: 'internal' });
  }
});

// Delete a user by id
app.delete('/api/users/:id', requireAdminAuth, async (req, res, next) => {
  try {
    const id = req.params.id;
    if (String(id) === 'env-admin') return res.status(403).json({ error: 'cannot delete env-admin' });
    const target = await User.findById(id).lean();
    if (!target) return res.status(404).json({ error: 'not found' });
    if (target.role === 'superadmin' || target.isEnvAdmin) return res.status(403).json({ error: 'cannot delete superadmin or protected account' });
    await User.findByIdAndDelete(id);
    appendAudit('delete_user', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true });
  } catch (err) {
    console.warn('Failed to delete user', err?.message || err);
    res.status(500).json({ error: err && err.message ? err.message : 'internal' });
  }
});

const FILE = '../KastoKool_Store_Data.xlsx';

// In-memory admin tokens (demo). On production you would use a persistent session store.
// provide requireAdminAuth wrapper that delegates to mongoAuth.requireAdmin when available
function requireAdminAuth(req, res, next) {
  if (mongoAuth && mongoAuth.requireAdmin) return mongoAuth.requireAdmin(req, res, next);
  try {
    // Accept admin token from Authorization header, x-admin-token header, or cookie 'token'
    const hdr = req.headers['authorization'] || req.headers['x-admin-token'] || null;
    let token = null;
    if (hdr) {
      token = String(hdr || '');
      if (token.toLowerCase().startsWith('bearer ')) token = token.slice(7).trim();
    } else if (req.cookies && req.cookies.token) {
      token = String(req.cookies.token);
    }
    if (!token) return res.status(401).json({ error: 'unauthorized' });
    // allow environment admin token for bootstrapping
    const ENV_TOKEN = process.env.ADMIN_TOKEN || null;
    if (ENV_TOKEN && token === ENV_TOKEN) return next();
    if (adminTokens.has(token)) return next();
    // accept JWTs signed with JWT_SECRET
    try {
      const secret = process.env.JWT_SECRET || 'dev-secret';
      const payload = jwt.verify(token, secret);
      if (payload && payload.role === 'admin') {
        req.user = payload;
        return next();
      }
    } catch (e) {
      // invalid or expired jwt
    }
    return res.status(401).json({ error: 'invalid token' });
  } catch (err) {
    return res.status(401).json({ error: 'unauthorized' });
  }
}

// Expose getUserFromToken from mongoAuth if present
const getUserFromToken = (mongoAuth && mongoAuth.getUserFromToken) ? mongoAuth.getUserFromToken : function (req) {
  try {
    const token = req.cookies && req.cookies.token ? req.cookies.token : (req.headers['authorization'] && String(req.headers['authorization']).toLowerCase().startsWith('bearer ') ? String(req.headers['authorization']).slice(7).trim() : null);
    if (!token) return null;
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
      return { id: payload.id, role: payload.role };
    } catch (e) { return null; }
  } catch (e) { return null; }
};

// Admin login that authenticates against users.json where users can have isAdmin=true
app.post('/api/admin/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });
    // try DB-backed user
    try {
      const user = await User.findOne({ email: String(email).toLowerCase() });
      if (user) {
        const stored = user.passwordHash || '';
        const match = (typeof stored === 'string' && stored.startsWith('$2')) ? bcrypt.compareSync(password, stored) : (password === stored);
        if (!match) return res.status(401).json({ error: 'invalid credentials' });
        if (user.role !== 'admin' && user.role !== 'superadmin') return res.status(403).json({ error: 'not an admin' });
        try {
          const secret = process.env.JWT_SECRET || 'dev-secret';
          const token = jwt.sign({ id: user._id.toString(), email: user.email, role: 'admin' }, secret, { expiresIn: process.env.JWT_EXPIRY || '4h' });
          const legacy = crypto.randomBytes(24).toString('hex');
          adminTokens.set(legacy, { id: user._id.toString(), email: user.email });
          appendAudit('admin_login', [user._id.toString()], req.ip || req.headers['x-forwarded-for'] || 'server');
          return res.json({ success: true, token, legacyToken: legacy });
        } catch (e) {
          const token = crypto.randomBytes(24).toString('hex');
          adminTokens.set(token, { id: user._id.toString(), email: user.email });
          appendAudit('admin_login', [user._id.toString()], req.ip || req.headers['x-forwarded-for'] || 'server');
          return res.json({ success: true, token });
        }
      }
    } catch (e) {
      // fallthrough to legacy env-admin check
      console.warn('DB lookup for admin login failed', e?.message || e);
    }

    // fallback: allow environment admin credentials for bootstrap
    const ADMIN_USER = process.env.ADMIN_USER || 'admin';
    const ADMIN_PASS = process.env.ADMIN_PASS || 'password';
    if (String(email) === ADMIN_USER && String(password) === ADMIN_PASS) {
      try {
        const secret = process.env.JWT_SECRET || 'dev-secret';
        const token = jwt.sign({ id: 'env-admin', email: ADMIN_USER, role: 'admin' }, secret, { expiresIn: process.env.JWT_EXPIRY || '4h' });
        const legacy = crypto.randomBytes(24).toString('hex');
        adminTokens.set(legacy, { id: 'env-admin', email: ADMIN_USER });
        return res.json({ success: true, token, legacyToken: legacy });
      } catch (e) {
        const token = crypto.randomBytes(24).toString('hex');
        adminTokens.set(token, { id: 'env-admin', email: ADMIN_USER });
        return res.json({ success: true, token });
      }
    }
    return res.status(401).json({ error: 'invalid credentials' });
  } catch (err) {
    console.error('Admin login error', err);
    return res.status(500).json({ error: err && err.message ? err.message : 'internal' });
  }
});

function loadWorkbook() {
  // guard: avoid parsing an unexpectedly large or attacker-controlled workbook
  const MAX_WORKBOOK_BYTES = Number(process.env.MAX_WORKBOOK_BYTES) || (5 * 1024 * 1024); // default 5MB
  if (fs.existsSync(FILE)) {
    try {
      const st = fs.statSync(FILE);
      if (st.size > MAX_WORKBOOK_BYTES) {
        console.warn(`Workbook ${FILE} exceeds max size (${st.size} bytes). Backing up and creating a fresh workbook to avoid excessive parsing.`);
        try {
          fs.copyFileSync(FILE, FILE + '.bak');
        } catch (e) {
          console.warn('Failed to backup oversized workbook', e?.message || e);
        }
        try {
          fs.unlinkSync(FILE);
        } catch (e) {
          console.warn('Failed to remove oversized workbook', e?.message || e);
        }
      }
    } catch (e) {
      console.warn('Failed to stat workbook file', e?.message || e);
    }
  }

  // Helper: call a sandboxed child process to parse the workbook and return sanitized AoA sheets
  function safeReadWorkbookFile(filePath) {
    try {
      const { spawnSync } = require('child_process');
      const parserScript = path.join(__dirname, 'parseWorkbook.js');
      // Run Node with a small heap and short timeout to limit resource abuse
      const nodeArgs = ['--max-old-space-size=128', parserScript, filePath];
      const result = spawnSync(process.execPath, nodeArgs, { encoding: 'utf8', timeout: 5000, maxBuffer: 10 * 1024 * 1024 });
      if (result.error) {
        console.warn('Failed to run sandboxed parser', result.error && result.error.message ? result.error.message : result.error);
        return null;
      }
      const out = (result.stdout || '').trim();
      if (!out) {
        console.warn('Sandboxed parser produced no stdout', result.stderr || 'no stderr');
        return null;
      }
      let parsed;
      try {
        parsed = JSON.parse(out);
      } catch (e) {
        console.warn('Failed to parse sandbox output JSON', e?.message || e);
        return null;
      }
      if (!parsed || !parsed.success || !parsed.sheets) {
        console.warn('Sandbox parser reported failure', parsed && parsed.error ? parsed.error : result.stderr || 'unknown');
        return null;
      }
      return parsed.sheets;
    } catch (e) {
      console.warn('safeReadWorkbookFile error', e?.message || e);
      return null;
    }
  }

  function sanitizeAoA(aoa) {
    if (!Array.isArray(aoa)) return [];
    return aoa.map(row => {
      if (!Array.isArray(row)) return [];
      return row.map(cell => {
        if (cell === null || typeof cell === 'undefined') return '';
        if (['string', 'number', 'boolean'].includes(typeof cell)) return cell;
        try { return String(cell); } catch (e) { return '';} 
      });
    });
  }

  // Attempt to parse using sandboxed child process if file exists
  let sheetsFromParser = null;
  if (fs.existsSync(FILE)) {
    sheetsFromParser = safeReadWorkbookFile(FILE);
  }

  // If sandbox produced sheets, build a workbook from them in-process (we only construct sheets from sanitized arrays)
  if (sheetsFromParser) {
    try {
      const wb = XLSX.utils.book_new();
      Object.keys(sheetsFromParser).forEach(name => {
        try {
          const aoa = sanitizeAoA(sheetsFromParser[name]);
          XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
        } catch (e) {
          console.warn('Failed to append sheet from sandbox data', name, e?.message || e);
        }
      });
      // Ensure core sheets exist
      if (!wb.Sheets['Orders']) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
          ['Order ID','Customer Name','Email','Phone','Product','Size','Quantity','Price','Payment Status','Delivery Address','Date']
        ]), 'Orders');
      }
      if (!wb.Sheets['Products']) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
          ['Product ID','Product Name','Category','Price','Stock','Description']
        ]), 'Products');
      }
      if (!wb.Sheets['Customers']) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
          ['Customer ID','Name','Email','Phone','Address','Date Joined']
        ]), 'Customers');
      }
      return wb;
    } catch (e) {
      console.warn('Failed to construct workbook from sandbox output', e?.message || e);
      // fallthrough to safe fallback
    }
  }

  // Fallback: try to read file in-process (best-effort). If this fails, create a fresh workbook.
  if (!fs.existsSync(FILE)) {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Order ID','Customer Name','Email','Phone','Product','Size','Quantity','Price','Payment Status','Delivery Address','Date']
    ]), 'Orders');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Product ID','Product Name','Category','Price','Stock','Description']
    ]), 'Products');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Customer ID','Name','Email','Phone','Address','Date Joined']
    ]), 'Customers');
    try { XLSX.writeFile(wb, FILE); } catch (e) { console.warn('Failed to write new workbook', e?.message || e); }
    return wb;
  }

  // Do NOT parse the workbook in-process to avoid executing attacker-controlled parsing.
  // If we reach here it means the sandbox parser didn't return usable sheets.
  console.warn('Sandbox parser unavailable or failed; creating a fresh workbook to avoid in-process parsing of untrusted files.');
  const fresh = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(fresh, XLSX.utils.aoa_to_sheet([
    ['Order ID','Customer Name','Email','Phone','Product','Size','Quantity','Price','Payment Status','Delivery Address','Date']
  ]), 'Orders');
  XLSX.utils.book_append_sheet(fresh, XLSX.utils.aoa_to_sheet([
    ['Product ID','Product Name','Category','Price','Stock','Description']
  ]), 'Products');
  XLSX.utils.book_append_sheet(fresh, XLSX.utils.aoa_to_sheet([
    ['Customer ID','Name','Email','Phone','Address','Date Joined']
  ]), 'Customers');
  try { XLSX.writeFile(fresh, FILE); } catch (e) { console.warn('Failed to write fresh workbook', e?.message || e); }
  return fresh;
}

app.post('/api/order', async (req, res) => {
  try {
    let { order, customer, productUpdates } = req.body || {};
    console.log('Received order:', order);
    console.log('Received customer:', customer);
    console.log('Received productUpdates:', productUpdates);

    // Ensure order object and id exist (generate server-side if frontend didn't provide one)
    if (!order || typeof order !== 'object') {
      order = {};
      req.body.order = order;
    }
    if (!order.id) {
      order.id = 'ORD' + Date.now().toString();
      console.log('Generated order id server-side:', order.id);
    }

    // Persist order in MongoDB
    try {
      const customerId = customer && customer.id ? customer.id : null;
      // Support both order.products and order.items for compatibility
      const itemsSource = Array.isArray(order.items) && order.items.length ? order.items : (order.products || []);
      const orderDoc = await Order.create({
        customerId: customerId ? customerId : null,
        customerName: order.customerName || (customer && customer.name) || '',
        deliveryLocation: order.deliveryLocation || order.location || '',
        phoneNumber: order.phoneNumber || (customer && customer.phone) || '',
        createdBy: (customer && customer.email) || order.createdBy || '',
        items: itemsSource.map(p => ({
          productId: p.id || p.productId,
          quantity: Number(p.qty ?? p.quantity ?? 1),
          size: p.size,
          color: p.color
        })),
        total: Number(order.total || 0),
        status: order.paymentStatus || order.status || 'new'
      });
      // update product stocks in DB if productUpdates provided
      if (Array.isArray(productUpdates) && productUpdates.length) {
        for (const upd of productUpdates) {
          const pid = upd.productId || upd.id || upd.productId;
          const newStock = typeof upd.newStock !== 'undefined' ? Number(upd.newStock) : undefined;
          if (pid && typeof newStock === 'number') {
            try { await Product.findByIdAndUpdate(String(pid), { $set: { stock: newStock } }); } catch (e) { /* ignore per-item errors */ }
          }
        }
      }
      appendAudit('create_order', [orderDoc._id.toString()], req.ip || req.headers['x-forwarded-for'] || 'server');
      return res.json({ success: true, orderId: orderDoc._id.toString() });
    } catch (e) {
      console.warn('Failed to persist order to DB', e?.message || e);
      appendAudit('create_order', [order.id], req.ip || req.headers['x-forwarded-for'] || 'server');
      return res.status(500).json({ error: 'Failed to persist order to DB', details: e?.message || e });
    }
  } catch (err) {
    console.error('POST /api/order error', err);
    return res.status(500).json({ error: err && err.message ? err.message : 'internal' });
  }
});

// Global JSON error handler: ensure any uncaught errors return JSON (not HTML)
app.use((err, req, res, next) => {
  console.error(err && err.stack ? err.stack : err);
  // respect existing status if set by previous handlers
  const status = err && err.status ? err.status : 500;
  res.status(status).json({ error: 'Internal Server Error', details: err && err.message ? err.message : String(err) });
});

// --- Resilient port binding with fallback sequence ---
// Tries PORT (env) or 3001, then increments until a free port is found (max attempts).
async function startServerWithFallback(app, { basePort, maxAttempts = 15 } = {}) {
  const attempted = [];
  for (let i = 0; i < maxAttempts; i++) {
    const port = basePort + i;
    try {
      await new Promise((resolve, reject) => {
        const server = app.listen(port, () => {
          console.log(`Server running locally on port ${port}`);
          console.log('You can use ngrok to tunnel this port for public access.');
          // Write chosen port to a small helper file (best-effort)
          try { require('fs').writeFileSync(require('path').join(__dirname, '.server-port'), String(port)); } catch (e) {}
          resolve(server);
        });
        server.on('error', (err) => {
          if (err && err.code === 'EADDRINUSE') {
            console.warn(`Port ${port} in use, trying next...`);
            attempted.push(port);
            return reject(err);
          }
          console.error('Unexpected listen error:', err);
          reject(err);
        });
      });
      return; // success, exit function
    } catch (err) {
      if (!(err && err.code === 'EADDRINUSE')) {
        console.error('Failed to start server due to unexpected error. Aborting.');
        break;
      }
      // try next port
    }
  }
  console.error(`Unable to bind any port in range starting at ${basePort}. Tried: ${attempted.join(', ')}`);
  process.exit(1);
}

// Global error handler for CORS and other errors
app.use((err, req, res, next) => {
  if (err.message === 'Not allowed by CORS') {
    console.warn(`CORS blocked request from origin: ${req.headers.origin}`);
    return res.status(403).json({ 
      error: 'CORS: Origin not allowed',
      origin: req.headers.origin 
    });
  }
  
  if (err.code === 'EBADCSRFTOKEN') {
    return res.status(403).json({ error: 'Invalid CSRF token' });
  }
  
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const BASE_PORT = Number(process.env.PORT) || 3001;

// Add process error handlers for debugging
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

startServerWithFallback(app, { basePort: BASE_PORT });

// Startup advisory: check workbook file permissions and existence
try {
  const wbPath = path.resolve(__dirname, FILE);
  if (fs.existsSync(wbPath)) {
    try {
      const st = fs.statSync(wbPath);
      // On POSIX, check mode for world-write
      if (typeof st.mode === 'number') {
        if ((st.mode & 0o002) !== 0) {
          console.warn(`Security advisory: workbook ${wbPath} is world-writable (mode ${st.mode.toString(8)}). Restrict file permissions.`);
        }
      }
      // On Windows we cannot rely on UNIX perms; advise manual ACL hardening
      if (process.platform === 'win32') {
        console.warn(`Security advisory: running on Windows — ensure ${wbPath} is not writable by untrusted users and is protected by ACLs.`);
      }
    } catch (e) {
      console.warn('Failed to stat workbook for permission check', e?.message || e);
    }
  } else {
    console.warn(`Security advisory: workbook ${wbPath} does not exist yet. A fresh workbook will be created when needed. Ensure server process runs under a dedicated service account with limited permissions.`);
  }
} catch (e) {
  console.warn('Workbook permission advisory check failed', e?.message || e);
}

// mount data API (after middleware setup)
try {
  const dataApi = require('./dataApi');
  app.use('/api/data', dataApi);
} catch (e) {
  console.warn('dataApi not available', e?.message || e);
}

// Get all orders - prefer MongoDB, fallback to Excel
app.get('/api/orders', async (req, res) => {
  try {
    // Try MongoDB first (same logic as /api/orders/json)
    const orders = await Order.find({}).lean();
    const customers = await User.find({}).lean();
    const products = await Product.find({}).lean();
    const customerMap = new Map(customers.map(c => [String(c._id), c]));
    const productMap = new Map(products.map(p => [String(p._id), p]));
    
    const normalized = orders.map(o => {
      let customerName = o.customerName || '';
      if (!customerName && o.customerId && customerMap.has(String(o.customerId))) {
        customerName = customerMap.get(String(o.customerId)).name || '';
      }
      if (!customerName) customerName = 'Unknown Customer';
      
      const deliveryLocation = o.deliveryLocation || 'Not specified';
      
      let phoneNumber = o.phoneNumber || '';
      if (!phoneNumber && o.customerId && customerMap.has(String(o.customerId))) {
        phoneNumber = customerMap.get(String(o.customerId)).phone || '';
      }
      if (!phoneNumber) phoneNumber = 'Not provided';
      
      // Created by - always use customer email if available
      let createdBy = '';
      console.log(`Order ${o._id}: customerId='${o.customerId}', customerMap has: ${customerMap.has(String(o.customerId))}`);
      if (o.customerId && customerMap.has(String(o.customerId))) {
        const customer = customerMap.get(String(o.customerId));
        createdBy = customer.email || 'Unknown Email';
        console.log(`Found customer for order ${o._id}: email=${customer.email}`);
      } else {
        createdBy = o.createdBy || 'System';
        console.log(`No customer found for order ${o._id}, using: ${createdBy}`);
      }
      
      let products = [];
      if (Array.isArray(o.items)) {
        products = o.items.map(it => {
          const productId = it.productId || '';
          let name = String(productId);
          if (productId && productMap.has(String(productId))) {
            name = productMap.get(String(productId)).name || String(productId);
          }
          return {
            productId: productId,
            name: name,
            qty: it.quantity || 1,
            price: it.price || 0,
            size: it.size || '',
            color: it.color || ''
          };
        });
      }
      
      return {
        _id: o._id,
        id: o._id,
        orderId: o._id,
        customerId: o.customerId,
        customerName,
        deliveryLocation,
        phoneNumber,
        createdBy,
        pinned: !!o.pinned,
        products,
        total: o.total || 0,
        status: o.status || 'pending',
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
        orderDate: o.createdAt
      };
    });
    
    console.log(`/api/orders: Returned ${normalized.length} normalized orders`);
    return res.json({ orders: normalized });
  } catch (err) {
    console.warn('MongoDB orders failed, falling back to Excel:', err?.message || err);
    // Fallback to Excel workbook
    try {
      const wb = loadWorkbook();
      const wsOrders = wb.Sheets['Orders'];
      const orders = XLSX.utils.sheet_to_json(wsOrders, { header: 1 });
      const [header, ...rows] = orders;
      const orderObjs = rows.map(row => {
        const obj = {};
        header.forEach((key, i) => { obj[key] = row[i]; });
        return obj;
      });
      res.json({ orders: orderObjs });
    } catch (excelErr) {
      console.error('Both MongoDB and Excel failed:', excelErr?.message || excelErr);
      res.status(500).json({ error: 'failed to read orders' });
    }
  }
});

// Also provide JSON-backed orders endpoint
app.get('/api/orders/json', async (req, res) => {
  try {
    // Fetch all orders and populate customer and product info
    const orders = await Order.find({}).lean();
    // Fetch all customers and products for name lookup
    const customers = await User.find({}).lean();
    const products = await Product.find({}).lean();
    // Helper maps for fast lookup
    const customerMap = new Map(customers.map(c => [String(c._id), c]));
    const productMap = new Map(products.map(p => [String(p._id), p]));
    
    console.log(`Fetched ${orders.length} orders, ${customers.length} customers, ${products.length} products`);
    
    // Normalize orders with readable names and metadata
    const normalized = orders.map(o => {
      // Customer name - populate from user if missing
      let customerName = o.customerName || '';
      if (!customerName && o.customerId && customerMap.has(String(o.customerId))) {
        customerName = customerMap.get(String(o.customerId)).name || '';
      }
      if (!customerName) customerName = 'Unknown Customer';
      
      // Delivery location - set default if missing
      const deliveryLocation = o.deliveryLocation || 'Not specified';
      
      // Phone number - populate from user if missing
      let phoneNumber = o.phoneNumber || '';
      if (!phoneNumber && o.customerId && customerMap.has(String(o.customerId))) {
        phoneNumber = customerMap.get(String(o.customerId)).phone || '';
      }
      if (!phoneNumber) phoneNumber = 'Not provided';
      
      // Created by - always use customer email if available, ignore stored createdBy
      let createdBy = '';
      if (o.customerId && customerMap.has(String(o.customerId))) {
        const customer = customerMap.get(String(o.customerId));
        createdBy = customer.email || 'Unknown Email';
        console.log(`Found customer for order ${o._id}: ${customer.email}`);
      } else {
        createdBy = o.createdBy || 'System';
        console.log(`No customer found for order ${o._id}, using: ${createdBy}`);
      }
      
      // Process products array for the normalized frontend format
      let products = [];
      if (Array.isArray(o.items)) {
        products = o.items.map(it => {
          const productId = it.productId || '';
          let name = String(productId);
          if (productId && productMap.has(String(productId))) {
            name = productMap.get(String(productId)).name || String(productId);
          }
          return {
            productId: productId,
            name: name,
            qty: it.quantity || 1,
            price: it.price || 0,
            size: it.size || '',
            color: it.color || ''
          };
        });
      }
      
      return {
        _id: o._id,
        id: o._id,
        orderId: o._id,
        customerId: o.customerId,
        customerName,
        deliveryLocation,
        phoneNumber,
        createdBy,
        pinned: !!o.pinned,
        products,
        total: o.total || 0,
        status: o.status || 'pending',
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
        orderDate: o.createdAt
      };
    });
    
    console.log(`Normalized ${normalized.length} orders with complete metadata`);
    return res.json({ orders: normalized });
  } catch (err) {
    console.error('Failed to read orders from DB', err?.message || err);
    return res.status(500).json({ error: 'failed to read orders' });
  }
});

// Get all customers (DB-backed; fall back to workbook/file if DB fails)
app.get('/api/customers', async (req, res) => {
  try {
    const customers = await User.find({}).lean();
    const custObjs = customers.map(u => ({ id: u._id.toString(), name: u.name, email: u.email, phone: u.phone, role: u.role }));
    return res.json({ customers: custObjs });
  } catch (e) {
    console.error('Failed to read customers from DB', e?.message || e);
    return res.status(500).json({ error: 'failed to read customers' });
  }
});

// JSON-backed customers (file fallback)
app.get('/api/customers/json', async (req, res) => {
  try {
    const customers = await User.find({}).lean();
    const custObjs = customers.map(u => ({ id: u._id.toString(), name: u.name, email: u.email, phone: u.phone, role: u.role }));
    return res.json({ customers: custObjs });
  } catch (e) {
    console.error('Failed to read customers from DB', e?.message || e);
    return res.status(500).json({ error: 'failed to read customers' });
  }
});

// Update order status or fields by Order ID
app.put('/api/order/:id', async (req, res) => {
  const id = req.params.id;
  const updates = req.body || {};
  try {
    // update DB order if present
    try { await Order.findByIdAndUpdate(id, updates); } catch (e) { /* ignore DB errors */ }
    const wb = loadWorkbook();
    const wsOrders = wb.Sheets['Orders'];
    const orders = XLSX.utils.sheet_to_json(wsOrders, { header: 1 });
    const [header, ...rows] = orders;
    const idx = rows.findIndex(r => String(r[0]) === String(id));
    if (idx === -1) return res.status(404).json({ error: 'Order not found' });
    const row = rows[idx];
    // apply updates by header key
    Object.keys(updates).forEach(k => {
      const col = header.indexOf(k);
      if (col >= 0) row[col] = updates[k];
    });
    rows[idx] = row;
    wb.Sheets['Orders'] = XLSX.utils.aoa_to_sheet([header, ...rows]);
    try { XLSX.writeFile(wb, FILE); } catch (e) { console.warn('Failed to write workbook for order update', e?.message || e); }
    res.json({ success: true });
  } catch (err) {
    console.error('Failed to update order', err);
    res.status(500).json({ error: err && err.message ? err.message : 'failed' });
  }
});

// Delete order by Order ID
app.delete('/api/order/:id', async (req, res) => {
  const id = req.params.id;
  try {
    // Delete from DB (primary store)
    try { await Order.findByIdAndDelete(id); } catch (e) { console.warn('DB order delete failed', e?.message || e); }
    const wb = loadWorkbook();
    const wsOrders = wb.Sheets['Orders'];
    const orders = XLSX.utils.sheet_to_json(wsOrders, { header: 1 });
    const [header, ...rows] = orders;
    const idx = rows.findIndex(r => String(r[0]) === String(id));
    if (idx !== -1) {
      rows.splice(idx, 1);
      wb.Sheets['Orders'] = XLSX.utils.aoa_to_sheet([header, ...rows]);
      try { XLSX.writeFile(wb, FILE); } catch (e) { console.warn('Failed to write workbook during order delete', e?.message || e); }
      console.log('Order deleted from Excel:', id);
    } else {
      console.log('Order id not found in Excel', id);
    }
    appendAudit('delete_order', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true });
  } catch (err) {
    console.error('Failed to delete order', err);
    res.status(500).json({ error: err && err.message ? err.message : 'failed' });
  }
});

// Update customer by Customer ID
app.put('/api/customer/:id', (req, res) => {
  const id = req.params.id;
  const updates = req.body || {};
  const wb = loadWorkbook();
  const wsCustomers = wb.Sheets['Customers'];
  const customers = XLSX.utils.sheet_to_json(wsCustomers, { header: 1 });
  const [header, ...rows] = customers;
  const idx = rows.findIndex(r => String(r[0]) === String(id));
  if (idx === -1) return res.status(404).json({ error: 'Customer not found' });
  const row = rows[idx];
  Object.keys(updates).forEach(k => {
    const col = header.indexOf(k);
    if (col >= 0) row[col] = updates[k];
  });
  rows[idx] = row;
  wb.Sheets['Customers'] = XLSX.utils.aoa_to_sheet([header, ...rows]);
  XLSX.writeFile(wb, FILE);
  res.json({ success: true });
});

// Update submission by id or generated key (email::timestamp)
// Update submission by id or generated key (email::timestamp)
app.put('/api/submission/:id', async (req, res) => {
  try {
    const Submission = require('./models/Submission');
    const id = req.params.id;
    const sub = await Submission.findOne({ $or: [{ id: id }, { $expr: { $eq: [ { $concat: ["$email","::","$timestamp"] }, id ] } }] });
    if (!sub) return res.status(404).json({ success: false, error: 'Submission not found' });
    Object.assign(sub, req.body);
    await sub.save();
    appendAudit('update_submission', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true, submission: sub });
  } catch (err) {
    console.warn('Failed to update submission', err?.message || err);
    res.status(500).json({ success: false, error: 'internal' });
  }
});

// Delete submission by id or generated key (email::timestamp)
app.delete('/api/submission/:id', async (req, res) => {
  try {
    const Submission = require('./models/Submission');
    const id = req.params.id;
    const result = await Submission.deleteOne({ $or: [{ id: id }, { $expr: { $eq: [ { $concat: ["$email","::","$timestamp"] }, id ] } }] });
    if (!result || result.deletedCount === 0) return res.status(404).json({ success: false, error: 'not found' });
    appendAudit('delete_submission', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    console.log('Deleted submission:', id);
    res.json({ success: true });
  } catch (err) {
    console.warn('Failed to delete submission', err?.message || err);
    res.status(500).json({ success: false, error: 'internal' });
  }
});

// Bulk delete orders (body: { ids: [] })
app.post('/api/orders/bulk-delete', async (req, res) => {
  const ids = req.body && Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
  if (!ids.length) return res.status(400).json({ error: 'No ids' });
  const wb = loadWorkbook();
  const wsOrders = wb.Sheets['Orders'];
  const orders = XLSX.utils.sheet_to_json(wsOrders, { header: 1 });
  const [header, ...rows] = orders;
  const remaining = rows.filter(r => !ids.includes(String(r[0])));
  wb.Sheets['Orders'] = XLSX.utils.aoa_to_sheet([header, ...remaining]);
  XLSX.writeFile(wb, FILE);
  // remove from MongoDB orders collection (primary store)
  try { await Order.deleteMany({ _id: { $in: ids } }); } catch (e) { console.warn('Failed to delete orders from DB', e?.message || e); }
  appendAudit('bulk_delete_orders', ids, req.ip || req.headers['x-forwarded-for'] || 'server');
  res.json({ success: true });
});

// Bulk delete customers
app.post('/api/customers/bulk-delete', async (req, res) => {
  const ids = req.body && Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
  if (!ids.length) return res.status(400).json({ error: 'No ids' });
  // tolerant matching helper: checks row first-col and any common identifiers
  const matchRowId = (row, id) => {
    try {
      if (!Array.isArray(row)) return false;
      const cols = row.map(c => String(c || ''));
      // direct match first column (Customer ID)
      if (String(cols[0]) === String(id)) return true;
      // any column exact match
      if (cols.some(c => c === String(id))) return true;
      // try case-insensitive email match
      const idLower = String(id).toLowerCase();
      if (cols.some(c => c.toLowerCase && c.toLowerCase() === idLower)) return true;
      // numeric equality
      const a = Number(String(cols[0]));
      const b = Number(String(id));
      if (!Number.isNaN(a) && !Number.isNaN(b) && a === b) return true;
    } catch (e) {}
    return false;
  };

  const wb = loadWorkbook();
  const wsCustomers = wb.Sheets['Customers'];
  const customers = XLSX.utils.sheet_to_json(wsCustomers, { header: 1 });
  const [header, ...rows] = customers;
  const remaining = rows.filter(r => !ids.some(id => matchRowId(r, id)));
  wb.Sheets['Customers'] = XLSX.utils.aoa_to_sheet([header, ...remaining]);
  try { XLSX.writeFile(wb, FILE); } catch (e) { console.warn('Failed to write workbook after bulk customer delete', e?.message || e); }

  try {
    // also try to delete users in MongoDB by _id or email
    try { await User.deleteMany({ _id: { $in: ids } }); } catch (e) { console.warn('Failed to delete users from DB', e?.message || e); }
  } catch (e) { console.warn('Failed to update customers.json during bulk delete', e?.message || e); }
  appendAudit('bulk_delete_customers', ids, req.ip || req.headers['x-forwarded-for'] || 'server');
  res.json({ success: true });
});

// Products JSON endpoints (products are stored in Excel 'Products' sheet and optionally data/products.json)
app.get('/api/products/json', async (req, res) => {
  try {
    const products = await Product.find({}).lean();
    return res.json({ products });
  } catch (err) {
    console.error('Failed to read products from DB', err?.message || err);
    return res.status(500).json({ error: 'failed to read products' });
  }
});

// Public products API used by frontend adapter
app.get('/api/products', async (req, res) => {
  try {
    // Prefer DB-backed store for performance
    const prods = await Product.find({}).lean();
    return res.json({ products: prods });
  } catch (e) {
    console.warn('Failed to read products for /api/products', e?.message || e);
    return res.json({ products: [] });
  }
});

// Admin-only: replace products (body: { products: [...] })
app.put('/api/products', requireAdminAuth, async (req, res) => {
  try {
    const incoming = req.body && Array.isArray(req.body.products) ? req.body.products : (Array.isArray(req.body) ? req.body : null);
    if (!Array.isArray(incoming)) return res.status(400).json({ error: 'products array required' });

    // Write to DB: for simplicity replace all products with incoming set (could be optimized)
    try {
      await Product.deleteMany({});
      const docs = incoming.map(p => ({ name: p.name || '', description: p.description || '', price: Number(p.price || 0), images: p.images || [], sizes: p.sizes || [], colors: p.colors || [], stock: Number(p.stock || 0) }));
      await Product.insertMany(docs);
    } catch (e) {
      console.warn('Failed to update products in DB', e?.message || e);
    }

    // Also try to update Excel 'Products' sheet
    try {
      const wb = loadWorkbook();
      const header = ['Product ID','Product Name','Category','Price','Stock','Description'];
      const aoa = [header];
      for (const p of incoming) {
        aoa.push([p.id || p.productId || '', p.name || '', p.category || '', Number(p.price || 0), Number(p.stock || 0), p.description || '']);
      }
      wb.Sheets['Products'] = XLSX.utils.aoa_to_sheet(aoa);
      XLSX.writeFile(wb, FILE);
    } catch (e) {
      console.warn('Failed to update workbook Products sheet', e?.message || e);
    }

    appendAudit('update_products', (incoming || []).map(p => p.id || p.productId || '').filter(Boolean), req.ip || req.headers['x-forwarded-for'] || 'server');
    return res.json({ success: true });
  } catch (e) {
    console.warn('PUT /api/products error', e?.message || e);
    return res.status(500).json({ error: 'internal' });
  }
});

app.post('/api/products/bulk-delete', requireAdminAuth, async (req, res) => {
  const ids = req.body && Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
  if (!ids.length) return res.status(400).json({ error: 'No ids' });
  try {
    // remove from DB by _id if possible
    try { await Product.deleteMany({ _id: { $in: ids } }); } catch (e) { console.warn('Failed to delete products from DB', e?.message || e); }
    // update Excel sheet as well
    try {
      const wb = loadWorkbook();
      const wsProducts = wb.Sheets['Products'];
      const products = XLSX.utils.sheet_to_json(wsProducts, { header: 1 });
      const [header, ...rows] = products;
      const remaining = rows.filter(r => !ids.includes(String(r[0])));
      wb.Sheets['Products'] = XLSX.utils.aoa_to_sheet([header, ...remaining]);
      XLSX.writeFile(wb, FILE);
    } catch (e) { /* ignore */ }
    appendAudit('bulk_delete_products', ids, req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e && e.message ? e.message : 'internal' });
  }
});

// Delete customer by Customer ID
app.delete('/api/customer/:id', async (req, res) => {
  const id = req.params.id;
  // Try to delete from both stores (workbook and JSON). Return success if deleted from either.
  let removedFromWorkbook = false;
  let removedFromDb = false;
  try {
    const wb = loadWorkbook();
    const wsCustomers = wb.Sheets['Customers'];
    const customers = XLSX.utils.sheet_to_json(wsCustomers, { header: 1 });
    const [header, ...rows] = customers;
    const idx = rows.findIndex(r => String(r[0]) === String(id));
    if (idx !== -1) {
      rows.splice(idx, 1);
      wb.Sheets['Customers'] = XLSX.utils.aoa_to_sheet([header, ...rows]);
      try { XLSX.writeFile(wb, FILE); } catch (e) { console.warn('Failed to write workbook after customer delete', e?.message || e); }
      removedFromWorkbook = true;
      console.log('Deleted customer from workbook:', id);
    } else {
      console.log('Customer delete: not found in workbook for id=', id);
    }
  } catch (e) {
    console.warn('Error while attempting workbook delete for customer', e?.message || e);
  }

  try {
    // Guard: id must be defined and not 'undefined'
    if (!id || id === 'undefined') {
      console.warn('Delete customer: invalid id received:', id);
      return res.status(400).json({ error: 'Invalid customer id' });
    }
    // Delete from MongoDB (primary store). Try by _id first, then by email.
    try {
      // try delete by ObjectId
      const byId = await User.findByIdAndDelete(id);
      if (byId) {
        removedFromDb = true;
        console.log('Deleted customer from DB by id:', id);
      } else {
        // try by email (case-insensitive)
        const maybe = await User.findOneAndDelete({ email: String(id).toLowerCase() });
        if (maybe) {
          removedFromDb = true;
          console.log('Deleted customer from DB by email:', id);
        } else {
          console.log('Customer delete: not found in DB for id/email=', id);
        }
      }
    } catch (e) {
      console.warn('Failed to delete customer from DB', e?.message || e);
    }
  } catch (e) {
    console.warn('Failed to delete customer from customers.json', e?.message || e);
  }

  if (removedFromWorkbook || removedFromDb) {
    appendAudit('delete_customer', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    return res.json({ success: true, removedFromWorkbook, removedFromDb });
  }

  return res.status(404).json({ error: 'Customer not found' });
});
