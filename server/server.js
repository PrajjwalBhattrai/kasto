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

const app = express();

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
// If running behind a proxy (Render, Heroku, etc) we need to trust the first proxy
// so req.ip and secure detection work correctly. Do this before rate limiting.
app.set('trust proxy', 1);

// Parse cookies first (csurf needs cookies), then parse JSON bodies so req.body is available
app.use(cookieParser());
app.use(express.json());

// Rate limiter (apply globally)
const apiLimiter = rateLimit({ windowMs: 60 * 1000, max: Number(process.env.RATE_LIMIT_MAX) || 120 });
app.use(apiLimiter);

// CORS: restrict to FRONTEND_ORIGIN if set
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:5173';
app.use(cors({ origin: FRONTEND_ORIGIN, credentials: true }));

// HTTPS redirect middleware (trust proxy must be set if behind a proxy)
if (process.env.ENFORCE_HTTPS === 'true') {
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') return next();
    return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
  });
}

// CSRF protection for state-changing routes (stores token in cookie)
// csurf requires cookieParser (or session) and body parsing to be in place first.
const csrfProtection = csurf({ cookie: true });

// Provide an explicit endpoint so the frontend can fetch a fresh CSRF token.
// This route uses the csrfProtection middleware to generate a token and send it to the client.
app.get('/api/csrf-token', csrfProtection, (req, res) => {
  try {
    return res.json({ csrfToken: req.csrfToken() });
  } catch (e) {
    return res.status(500).json({ error: 'failed to generate csrf token' });
  }
});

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
          if (payload && payload.role === 'admin') return next();
        } catch (e) {
          // not a valid admin token
        }
      }
      // No admin auth -> 403 Forbidden
      // If this was an XHR/fetch expecting JSON, return JSON; otherwise return a simple HTML error page
      const acceptsJson = (req.headers['accept'] || '').includes('application/json') || (req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest';
      if (acceptsJson) return res.status(403).json({ error: 'forbidden' });
      return res.status(403).send('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Forbidden</title></head><body><h1>403 Forbidden</h1><p>Admin access required.</p></body></html>');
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

// Simple file-based user store for demo purposes
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const USERS_FILE = dataPath('users.json');
function dataPath(filename) {
  return path.join(DATA_DIR, filename);
}
function readDataJSON(filename) {
  const p = dataPath(filename);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}
function writeDataJSON(filename, obj) {
  const p = dataPath(filename);
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

// Append an audit entry to data/audit.json
function appendAudit(action, ids, user) {
  try {
    const p = dataPath('audit.json');
    const entries = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : [];
    entries.push({ action, ids, user: user || 'unknown', timestamp: new Date().toISOString() });
    fs.writeFileSync(p, JSON.stringify(entries, null, 2));
  } catch (err) {
    console.warn('Failed to write audit', err?.message || err);
  }
}
function loadUsers() {
  try {
    // Ensure data dir exists
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    // If file missing, create with []
    if (!fs.existsSync(USERS_FILE)) {
      fs.writeFileSync(USERS_FILE, '[]', 'utf8');
      return [];
    }
    const raw = fs.readFileSync(USERS_FILE, 'utf8') || '';
    if (!raw.trim()) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.warn('loadUsers: users.json is invalid JSON, returning empty list', e?.message || e);
      return [];
    }
  } catch (err) {
    console.warn('loadUsers: failed to read users file, returning empty list', err?.message || err);
    return [];
  }
}
function saveUsers(users) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(USERS_FILE, JSON.stringify(Array.isArray(users) ? users : [], null, 2), 'utf8');
  } catch (e) {
    console.warn('saveUsers: failed to write users file', e?.message || e);
  }
}

// Signup endpoint
app.post('/api/signup', (req, res, next) => {
  const { name, email, password, phone } = req.body;
  // Basic server-side validation
  if (!name || typeof name !== 'string' || name.length < 2) return res.status(400).json({ error: 'Invalid name' });
  const emailRe = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  if (!email || !emailRe.test(String(email).toLowerCase())) return res.status(400).json({ error: 'Invalid email' });
  if (!password || String(password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  if (!phone || String(phone).length < 6) return res.status(400).json({ error: 'Invalid phone' });
  let users;
  try { users = loadUsers(); } catch (e) { users = []; }
  if (users.find(u => u.email === email)) {
    return res.status(409).json({ error: 'Email already registered' });
  }
  // Hash the password before storing
  const salt = bcrypt.genSaltSync(10);
  const hashed = bcrypt.hashSync(password, salt);
  const newUser = { id: Date.now().toString(), name, email, phone, password: hashed };
  users.push(newUser);
  saveUsers(users);

  // Store gmail and password in Excel sheet 'Logins'
  const wb = loadWorkbook();
  let wsLogins = wb.Sheets['Logins'];
  let logins;
  if (!wsLogins) {
    // Create sheet with header
    logins = [['Gmail', 'Password']];
  } else {
    logins = XLSX.utils.sheet_to_json(wsLogins, { header: 1 });
  }
  // store email and hashed password in Logins sheet
  logins.push([email, hashed]);
  wb.Sheets['Logins'] = XLSX.utils.aoa_to_sheet(logins);
  XLSX.writeFile(wb, FILE);

  // Also append to Customers sheet so newly registered users show up in Admin customers
  try {
    const wsCustomers = wb.Sheets['Customers'];
    let customers = wsCustomers ? XLSX.utils.sheet_to_json(wsCustomers, { header: 1 }) : null;
    if (!customers) {
      // create header if missing
      customers = [['Customer ID','Name','Email','Phone','Address','Date Joined']];
    }
    const [custHeader, ...custRows] = customers;
    // only add if email not already present
    const exists = custRows.some(r => String(r[2]).toLowerCase() === String(email).toLowerCase());
    if (!exists) {
      const newRow = [Date.now().toString(), name, email, phone || '', '', new Date().toISOString()];
      customers.push(newRow);
      wb.Sheets['Customers'] = XLSX.utils.aoa_to_sheet(customers);
      XLSX.writeFile(wb, FILE);
    }
  } catch (err) {
    console.warn('Failed to append signup to Customers sheet', err?.message || err);
  }

  // Also persist to data/customers.json for editable JSON access
  try {
    const customersJson = readDataJSON('customers.json') || [];
    const existsJson = customersJson.some(c => String(c.email).toLowerCase() === String(email).toLowerCase());
    if (!existsJson) {
      customersJson.push({ id: newUser.id, name, email, phone: phone || '', address: '', dateJoined: new Date().toISOString() });
      writeDataJSON('customers.json', customersJson);
    }
  } catch (err) {
    console.warn('Failed to write customers.json', err?.message || err);
  }

  res.json({ success: true, user: { id: newUser.id, name, email, phone: newUser.phone } });
});

// Login endpoint (issues access + refresh tokens)
app.post('/api/login', (req, res, next) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
  let users;
  try { users = loadUsers(); } catch (e) { users = []; }
  const user = users.find(u => String(u.email).toLowerCase() === String(email).toLowerCase());
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });

  const stored = user.password || '';
  let match = false;
  if (typeof stored === 'string' && (stored.startsWith('$2a$') || stored.startsWith('$2b$') || stored.startsWith('$2y$'))) {
    match = bcrypt.compareSync(password, stored);
  } else {
    match = password === stored;
    if (match) {
      const salt = bcrypt.genSaltSync(10);
      user.password = bcrypt.hashSync(password, salt);
      saveUsers(users);
    }
  }

  if (!match) return res.status(401).json({ error: 'Invalid credentials' });

  try {
    const secret = process.env.JWT_SECRET || 'dev-secret';
    const accessExpiry = process.env.JWT_EXPIRY || '2h';
    const token = jwt.sign({ id: user.id, email: user.email, role: user.isAdmin ? 'admin' : 'user' }, secret, { expiresIn: accessExpiry });

    // create a refresh token (opaque) and store server-side
    const refreshToken = crypto.randomBytes(32).toString('hex');
    const refreshExpiry = process.env.REFRESH_TOKEN_EXPIRY || '7d';
    const refreshExpiresAt = Date.now() + parseRefreshExpiryToMs(refreshExpiry);
    refreshTokens.set(refreshToken, { id: user.id, email: user.email, expiresAt: refreshExpiresAt });

    // set cookies
    const cookieOpts = { httpOnly: true, sameSite: 'lax' };
    if (process.env.ENFORCE_HTTPS === 'true') cookieOpts.secure = true;
    if (process.env.JWT_COOKIE_MAX_AGE) cookieOpts.maxAge = Number(process.env.JWT_COOKIE_MAX_AGE);
    res.cookie('token', token, cookieOpts);

    const refreshCookieOpts = { httpOnly: true, sameSite: 'lax' };
    if (process.env.ENFORCE_HTTPS === 'true') refreshCookieOpts.secure = true;
    try { refreshCookieOpts.maxAge = Number(parseRefreshExpiryToMs(refreshExpiry)); } catch (e) {}
    res.cookie('refreshToken', refreshToken, refreshCookieOpts);

    // ensure token always returned in JSON (helps client-side role checks)
    return res.json({ success: true, user: { id: user.id, name: user.name, email: user.email }, token, refreshToken });
  } catch (e) {
    return res.json({ success: true, user: { id: user.id, name: user.name, email: user.email } });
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
app.post('/api/refresh', (req, res) => {
  try {
    const incoming = req.cookies && req.cookies.refreshToken ? req.cookies.refreshToken : (req.headers['x-refresh-token'] || null);
    if (!incoming) return res.status(401).json({ error: 'no refresh token' });
    const stored = refreshTokens.get(String(incoming));
    if (!stored) return res.status(401).json({ error: 'invalid refresh token' });
    if (stored.expiresAt && Date.now() > stored.expiresAt) {
      refreshTokens.delete(String(incoming));
      return res.status(401).json({ error: 'refresh token expired' });
    }
    // lookup user to get role
    const users = loadUsers();
    const user = users.find(u => String(u.id) === String(stored.id) || String(u.email).toLowerCase() === String(stored.email).toLowerCase());
    const role = user && user.isAdmin ? 'admin' : 'user';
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
app.get('/api/users', requireAdminAuth, (req, res, next) => {
  try {
    const users = loadUsers();
    // do not return passwords but include isAdmin so UI can render and manage roles
    const safe = users.map(u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, isAdmin: !!u.isAdmin }));
    res.json({ users: safe });
  } catch (err) {
    res.status(500).json({ error: 'failed to load users' });
  }
});

// Update a user (e.g., toggle isAdmin) — only admins can perform this
app.put('/api/users/:id', requireAdminAuth, (req, res, next) => {
  try {
    const id = String(req.params.id || '');
    const payload = req.body || {};
    // protect environment admin account
    if (id === 'env-admin') return res.status(403).json({ error: 'cannot modify env-admin' });
  let users;
  try { users = loadUsers(); } catch (e) { users = []; }
    const idx = users.findIndex(u => String(u.id) === id);
    if (idx === -1) return res.status(404).json({ error: 'not found' });
    const user = users[idx];
    // allow toggling isAdmin
    if (typeof payload.isAdmin !== 'undefined') {
      user.isAdmin = !!payload.isAdmin;
    }
    // allow updating phone/name if provided (safe fields only)
    if (typeof payload.name === 'string') user.name = payload.name;
    if (typeof payload.phone === 'string') user.phone = payload.phone;
    users[idx] = user;
    saveUsers(users);
    appendAudit('update_user', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    return res.json({ success: true, user: { id: user.id, name: user.name, email: user.email, phone: user.phone, isAdmin: !!user.isAdmin } });
  } catch (err) {
    console.warn('Failed to update user', err?.message || err);
    return res.status(500).json({ error: 'failed to update user' });
  }
});

// Create a new user (admin or normal) — expects { name, email, password, phone }
// Allow bootstrap creation of the first admin when no admins exist yet. If users.json contains any isAdmin=true
// entries then creation requires admin auth (requireAdminAuth). This allows initial setup on fresh installs.
app.post('/api/users', async (req, res, next) => {
  try {
  let users;
  try { users = loadUsers(); } catch (e) { users = []; }
    const hasAnyAdmin = Array.isArray(users) && users.some(u => !!u.isAdmin);
    if (hasAnyAdmin) {
      // If there are existing admins, enforce admin auth
      return requireAdminAuth(req, res, () => app._router.handle(req, res, next));
    }
    // otherwise allow to continue to creation handler below without requireAdminAuth
  } catch (e) {
    // On error reading users, fall back to requiring auth
    return requireAdminAuth(req, res, () => app._router.handle(req, res, next));
  }
}, (req, res) => {
  try {
    const { name, email, password, phone } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: 'name,email,password required' });
    const users = loadUsers();
    if (users.find(u => String(u.email).toLowerCase() === String(email).toLowerCase())) return res.status(409).json({ error: 'email exists' });
    const salt = bcrypt.genSaltSync(10);
    const hashed = bcrypt.hashSync(password, salt);
    // mark accounts created here as admin accounts
    const newUser = { id: Date.now().toString(), name, email, phone: phone || '', password: hashed, isAdmin: true };
    users.push(newUser);
    saveUsers(users);
    appendAudit('create_user', [newUser.id], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true, user: { id: newUser.id, name: newUser.name, email: newUser.email, phone: newUser.phone } });
  } catch (err) {
    console.warn('Failed to create user', err?.message || err);
    res.status(500).json({ error: 'internal' });
  }
});

// Delete a user by id
app.delete('/api/users/:id', requireAdminAuth, (req, res, next) => {
  try {
    const id = req.params.id;
    // protect environment admin and superadmins from deletion
    if (String(id) === 'env-admin') return res.status(403).json({ error: 'cannot delete env-admin' });
  let users;
  try { users = loadUsers(); } catch (e) { users = []; }
    const before = users.length;
    const target = users.find(u => String(u.id) === String(id));
    if (target && (target.role === 'superadmin' || target.isEnvAdmin)) return res.status(403).json({ error: 'cannot delete superadmin or protected account' });
    users = users.filter(u => String(u.id) !== String(id));
    if (users.length === before) return res.status(404).json({ error: 'not found' });
  saveUsers(users);
    appendAudit('delete_user', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true });
  } catch (err) {
    console.warn('Failed to delete user', err?.message || err);
    res.status(500).json({ error: 'internal' });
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
app.post('/api/admin/login', (req, res, next) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });
  let users;
  try { users = loadUsers(); } catch (e) { users = []; }
  const user = users.find(u => String(u.email).toLowerCase() === String(email).toLowerCase());
  // If user exists in file, check password and isAdmin flag
  if (user) {
    const stored = user.password || '';
    let match = false;
    if (typeof stored === 'string' && (stored.startsWith('$2a$') || stored.startsWith('$2b$') || stored.startsWith('$2y$'))) {
      match = bcrypt.compareSync(password, stored);
    } else {
      match = password === stored;
      if (match) {
        // re-hash legacy plaintext
        const salt = bcrypt.genSaltSync(10);
        user.password = bcrypt.hashSync(password, salt);
        saveUsers(users);
      }
    }
    if (!match) return res.status(401).json({ error: 'invalid credentials' });
    if (!user.isAdmin) return res.status(403).json({ error: 'not an admin' });
    try {
      const secret = process.env.JWT_SECRET || 'dev-secret';
      const token = jwt.sign({ id: user.id, email: user.email, role: 'admin' }, secret, { expiresIn: process.env.JWT_EXPIRY || '4h' });
      const legacy = crypto.randomBytes(24).toString('hex');
      adminTokens.set(legacy, { id: user.id, email: user.email });
      appendAudit('admin_login', [user.id], req.ip || req.headers['x-forwarded-for'] || 'server');
      return res.json({ success: true, token, legacyToken: legacy });
    } catch (e) {
      const token = crypto.randomBytes(24).toString('hex');
      adminTokens.set(token, { id: user.id, email: user.email });
      appendAudit('admin_login', [user.id], req.ip || req.headers['x-forwarded-for'] || 'server');
      return res.json({ success: true, token });
    }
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

app.post('/api/order', (req, res) => {
  // use let so we can reassign order if missing
  let { order, customer, productUpdates } = req.body;
  console.log('Received order:', order);
  console.log('Received customer:', customer);
  console.log('Received productUpdates:', productUpdates);
  const wb = loadWorkbook();

  // Ensure order object and id exist (generate server-side if frontend didn't provide one)
  if (!order || typeof order !== 'object') {
    order = {};
    req.body.order = order;
  }
  if (!order.id) {
    order.id = 'ORD' + Date.now().toString();
    console.log('Generated order id server-side:', order.id);
  }

  // Add order to Excel: we store a human-readable summary of products in one column
  const wsOrders = wb.Sheets['Orders'];
  const orders = XLSX.utils.sheet_to_json(wsOrders, { header: 1 });
  const productsSummary = (order.products || []).map(p => `${p.name} x${p.qty} @${p.price}`).join(' | ');
  const qtySum = (order.products || []).reduce((s, p) => s + (Number(p.qty) || 0), 0);
  const priceSum = order.total ?? (order.products || []).reduce((s, p) => s + (Number(p.subtotal) || 0), 0);
  orders.push([
    order.id,
    order.customerName,
    order.email,
    order.phone,
    productsSummary,
    '', // size column left blank when multiple products
    qtySum,
    priceSum,
    order.paymentStatus || order.status || 'new',
    order.deliveryAddress || '',
    order.date || new Date().toISOString()
  ]);
  wb.Sheets['Orders'] = XLSX.utils.aoa_to_sheet(orders);

  // Add/update customer
  const wsCustomers = wb.Sheets['Customers'];
  const customers = XLSX.utils.sheet_to_json(wsCustomers, { header: 1 });
  if (!customers.some(row => row[2] === customer.email)) {
    customers.push([customer.id, customer.name, customer.email, customer.phone, customer.address, customer.dateJoined]);
    wb.Sheets['Customers'] = XLSX.utils.aoa_to_sheet(customers);
  }

  // Update product stock
  const wsProducts = wb.Sheets['Products'];
  const products = XLSX.utils.sheet_to_json(wsProducts, { header: 1 });
  for (const update of productUpdates) {
    const idx = products.findIndex(row => row[0] === update.productId);
    if (idx > 0) products[idx][4] = update.newStock;
  }
  wb.Sheets['Products'] = XLSX.utils.aoa_to_sheet(products);

  XLSX.writeFile(wb, FILE);
  console.log('Order and customer saved to', FILE);

  try {
    // update customers.json too
    const customersJson = readDataJSON('customers.json') || [];
    const exists = customersJson.some(c => String(c.email).toLowerCase() === String(customer.email).toLowerCase());
    if (!exists) {
      customersJson.push({ id: customer.id, name: customer.name, email: customer.email, phone: customer.phone || '', address: customer.address || '', dateJoined: customer.dateJoined || new Date().toISOString() });
    } else {
      // if exists, append order history field if needed
      for (let c of customersJson) {
        if (String(c.email).toLowerCase() === String(customer.email).toLowerCase()) {
          c.phone = customer.phone || c.phone || '';
          c.address = customer.address || c.address || '';
        }
      }
    }
    writeDataJSON('customers.json', customersJson);
    console.log('customers.json updated');
  } catch (err) {
    console.warn('Failed to update customers.json', err?.message || err);
  }

  // Also append to data/orders.json for JSON store (store full structured order)
  try {
    const ordersJson = readDataJSON('orders.json') || [];
    const toStore = {
      orderId: order.id,
      customerId: order.customerId || (customer && customer.id) || null,
      customerName: order.customerName,
      email: order.email,
      phone: order.phone,
      products: order.products || [],
      total: order.total ?? priceSum,
      timestamp: order.date || new Date().toISOString(),
      status: order.paymentStatus || order.status || 'new'
    };
    ordersJson.push(toStore);
    writeDataJSON('orders.json', ordersJson);
    console.log('orders.json updated');
  } catch (err) {
    console.warn('Failed to write orders.json', err?.message || err);
  }

  // Persist product stock updates to data/products.json if productUpdates provided
  try {
    if (Array.isArray(productUpdates) && productUpdates.length) {
      const productsJson = readDataJSON('products.json') || [];
      let mutated = false;
      for (const upd of productUpdates) {
        const pid = upd.productId || upd.id || upd.productId;
        const newStock = typeof upd.newStock !== 'undefined' ? Number(upd.newStock) : (typeof upd.newStock === 'undefined' && typeof upd.newStock !== 'number' ? undefined : upd.newStock);
        if (typeof newStock === 'number') {
          const idx = productsJson.findIndex(p => String(p.id) === String(pid) || String(p.productId) === String(pid));
          if (idx !== -1) {
            productsJson[idx].stock = newStock;
            mutated = true;
          }
        }
      }
      if (mutated) {
        writeDataJSON('products.json', productsJson);
        console.log('products.json updated');
      }
    }
  } catch (err) {
    console.warn('Failed to update products.json', err?.message || err);
  }

  appendAudit('create_order', [order.id], req.ip || req.headers['x-forwarded-for'] || 'server');
  res.json({ success: true, orderId: order.id });
});

// Global JSON error handler: ensure any uncaught errors return JSON (not HTML)
app.use((err, req, res, next) => {
  console.error(err && err.stack ? err.stack : err);
  // respect existing status if set by previous handlers
  const status = err && err.status ? err.status : 500;
  res.status(status).json({ error: 'Internal Server Error', details: err && err.message ? err.message : String(err) });
});

const LISTEN_PORT = Number(process.env.PORT) || 3001;
app.listen(LISTEN_PORT, () => console.log(`Server running on port ${LISTEN_PORT}`));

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

// Get all orders
app.get('/api/orders', (req, res) => {
  const wb = loadWorkbook();
  const wsOrders = wb.Sheets['Orders'];
  const orders = XLSX.utils.sheet_to_json(wsOrders, { header: 1 });
  // Remove header row and map to objects
  const [header, ...rows] = orders;
  const orderObjs = rows.map(row => {
    const obj = {};
    header.forEach((key, i) => { obj[key] = row[i]; });
    return obj;
  });
  res.json({ orders: orderObjs });
});

// Also provide JSON-backed orders endpoint
app.get('/api/orders/json', (req, res) => {
  const orders = readDataJSON('orders.json') || [];
  res.json({ orders });
});

// Get all customers
app.get('/api/customers', (req, res) => {
  const wb = loadWorkbook();
  const wsCustomers = wb.Sheets['Customers'];
  const customers = XLSX.utils.sheet_to_json(wsCustomers, { header: 1 });
  const [header, ...rows] = customers;
  const custObjs = rows.map(row => {
    const obj = {};
    header.forEach((key, i) => { obj[key] = row[i]; });
    return obj;
  });
  res.json({ customers: custObjs });
});

// JSON-backed customers
app.get('/api/customers/json', (req, res) => {
  const customers = readDataJSON('customers.json') || [];
  res.json({ customers });
});

// Update order status or fields by Order ID
app.put('/api/order/:id', (req, res) => {
  const id = req.params.id;
  const updates = req.body || {};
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
  XLSX.writeFile(wb, FILE);
  res.json({ success: true });
});

// Delete order by Order ID
app.delete('/api/order/:id', (req, res) => {
  const id = req.params.id;
  const wb = loadWorkbook();
  const wsOrders = wb.Sheets['Orders'];
  const orders = XLSX.utils.sheet_to_json(wsOrders, { header: 1 });
  const [header, ...rows] = orders;
  const idx = rows.findIndex(r => String(r[0]) === String(id));
  if (idx !== -1) {
    rows.splice(idx, 1);
    wb.Sheets['Orders'] = XLSX.utils.aoa_to_sheet([header, ...rows]);
    XLSX.writeFile(wb, FILE);
    console.log('Order deleted from Excel:', id);
  } else {
    console.log('Order id not found in Excel, will still attempt to remove from JSON store:', id);
  }
  // Also remove from JSON-backed orders if present
  try {
    let ordersJson = readDataJSON('orders.json') || [];
    const before = ordersJson.length;
    ordersJson = ordersJson.filter(o => String(o.orderId || o.id) !== String(id));
    if (ordersJson.length !== before) writeDataJSON('orders.json', ordersJson);
    appendAudit('delete_order', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
  } catch (e) {
    console.warn('Failed to update orders.json on delete', e?.message || e);
  }
  res.json({ success: true });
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
app.put('/api/submission/:id', (req, res) => {
  try {
    const id = req.params.id;
    const subs = readDataJSON('submissions.json') || [];
    const idx = subs.findIndex(i => String(i.id) === String(id) || `${i.email}::${i.timestamp}` === String(id));
    if (idx === -1) return res.status(404).json({ success: false, error: 'Submission not found' });
    subs[idx] = { ...subs[idx], ...req.body };
    writeDataJSON('submissions.json', subs);
    appendAudit('update_submission', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true, submission: subs[idx] });
  } catch (err) {
    console.warn('Failed to update submission', err?.message || err);
    res.status(500).json({ success: false, error: 'internal' });
  }
});

// Delete submission by id or generated key (email::timestamp)
app.delete('/api/submission/:id', (req, res) => {
  try {
    const id = req.params.id;
    let subs = readDataJSON('submissions.json') || [];
    const before = subs.length;
    subs = subs.filter(i => !(String(i.id) === String(id) || `${i.email}::${i.timestamp}` === String(id)));
    if (subs.length === before) return res.status(404).json({ success: false, error: 'not found' });
    writeDataJSON('submissions.json', subs);
    appendAudit('delete_submission', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    console.log('Deleted submission:', id);
    res.json({ success: true });
  } catch (err) {
    console.warn('Failed to delete submission', err?.message || err);
    res.status(500).json({ success: false, error: 'internal' });
  }
});

// Bulk delete orders (body: { ids: [] })
app.post('/api/orders/bulk-delete', (req, res) => {
  const ids = req.body && Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
  if (!ids.length) return res.status(400).json({ error: 'No ids' });
  const wb = loadWorkbook();
  const wsOrders = wb.Sheets['Orders'];
  const orders = XLSX.utils.sheet_to_json(wsOrders, { header: 1 });
  const [header, ...rows] = orders;
  const remaining = rows.filter(r => !ids.includes(String(r[0])));
  wb.Sheets['Orders'] = XLSX.utils.aoa_to_sheet([header, ...remaining]);
  XLSX.writeFile(wb, FILE);
  // update orders.json too
  try {
    let ordersJson = readDataJSON('orders.json') || [];
    ordersJson = ordersJson.filter(o => !ids.includes(String(o.orderId || o.id)));
    writeDataJSON('orders.json', ordersJson);
  } catch (e) { }
  appendAudit('bulk_delete_orders', ids, req.ip || req.headers['x-forwarded-for'] || 'server');
  res.json({ success: true });
});

// Bulk delete customers
app.post('/api/customers/bulk-delete', (req, res) => {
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
    let customersJson = readDataJSON('customers.json') || [];
    // remove any entries that match any of the provided ids using tolerant matching
    const filtered = customersJson.filter(c => {
      try {
        for (const id of ids) {
          if (String(c.id) === String(id)) return false;
          if (String(c['Customer ID'] || '') === String(id)) return false;
          if (c.email && String(c.email).toLowerCase() === String(id).toLowerCase()) return false;
          const a = Number(String(c.id));
          const b = Number(String(id));
          if (!Number.isNaN(a) && !Number.isNaN(b) && a === b) return false;
        }
      } catch (e) {}
      return true;
    });
    if (filtered.length !== customersJson.length) {
      writeDataJSON('customers.json', filtered);
    }
  } catch (e) { console.warn('Failed to update customers.json during bulk delete', e?.message || e); }
  appendAudit('bulk_delete_customers', ids, req.ip || req.headers['x-forwarded-for'] || 'server');
  res.json({ success: true });
});

// Products JSON endpoints (products are stored in Excel 'Products' sheet and optionally data/products.json)
app.get('/api/products/json', (req, res) => {
  const products = readDataJSON('products.json') || [];
  res.json({ products });
});

// Public products API used by frontend adapter
app.get('/api/products', (req, res) => {
  try {
    // Prefer JSON-backed store for performance
    const productsJson = readDataJSON('products.json');
    if (Array.isArray(productsJson) && productsJson.length) return res.json({ products: productsJson });

    // Fallback: read Excel 'Products' sheet and map to objects
    const wb = loadWorkbook();
    const ws = wb.Sheets['Products'];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
    const [header, ...dataRows] = rows;
    const objs = dataRows.map(r => {
      const obj = {};
      header.forEach((h, i) => { obj[String(h).trim()] = r[i]; });
      // normalize expected fields
      return {
        id: obj['Product ID'] || obj['id'] || obj['ProductId'] || String(obj['Product ID'] || '') ,
        name: obj['Product Name'] || obj['Product'] || obj['name'] || '',
        category: obj['Category'] || obj['category'] || '',
        price: Number(obj['Price'] || obj['price'] || 0),
        stock: Number(obj['Stock'] || obj['stock'] || 0),
        description: obj['Description'] || obj['description'] || ''
      };
    });
    return res.json({ products: objs });
  } catch (e) {
    console.warn('Failed to read products for /api/products', e?.message || e);
    return res.json({ products: [] });
  }
});

// Admin-only: replace products (body: { products: [...] })
app.put('/api/products', requireAdminAuth, (req, res) => {
  try {
    const incoming = req.body && Array.isArray(req.body.products) ? req.body.products : (Array.isArray(req.body) ? req.body : null);
    if (!Array.isArray(incoming)) return res.status(400).json({ error: 'products array required' });

    // write JSON store first
    try {
      writeDataJSON('products.json', incoming);
    } catch (e) {
      console.warn('Failed to write products.json', e?.message || e);
    }

    // Also try to update Excel 'Products' sheet: create header if missing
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

app.post('/api/products/bulk-delete', (req, res) => {
  const ids = req.body && Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
  if (!ids.length) return res.status(400).json({ error: 'No ids' });
  // update products.json
  try {
    let productsJson = readDataJSON('products.json') || [];
    productsJson = productsJson.filter(p => !ids.includes(String(p.id)));
    writeDataJSON('products.json', productsJson);
  } catch (e) {}
  // update Excel sheet as well
  try {
    const wb = loadWorkbook();
    const wsProducts = wb.Sheets['Products'];
    const products = XLSX.utils.sheet_to_json(wsProducts, { header: 1 });
    const [header, ...rows] = products;
    const remaining = rows.filter(r => !ids.includes(String(r[0])));
    wb.Sheets['Products'] = XLSX.utils.aoa_to_sheet([header, ...remaining]);
    XLSX.writeFile(wb, FILE);
  } catch (e) {}
  appendAudit('bulk_delete_products', ids, req.ip || req.headers['x-forwarded-for'] || 'server');
  res.json({ success: true });
});

// Delete customer by Customer ID
app.delete('/api/customer/:id', (req, res) => {
  const id = req.params.id;
  // Try to delete from both stores (workbook and JSON). Return success if deleted from either.
  let removedFromWorkbook = false;
  let removedFromJson = false;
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
    let customersJson = readDataJSON('customers.json') || [];
    const before = customersJson.length;
    // find by multiple possible fields: id, Customer ID, email (case-insensitive), numeric equality
    let removedReason = null;
    const idxJson = customersJson.findIndex(c => {
      try {
        if (String(c.id) === String(id)) { removedReason = 'id'; return true; }
        if (String(c['Customer ID'] || '') === String(id)) { removedReason = 'Customer ID'; return true; }
        if (c.email && String(c.email).toLowerCase() === String(id).toLowerCase()) { removedReason = 'email'; return true; }
        // numeric compare if both parse as numbers
        const a = Number(String(c.id));
        const b = Number(String(id));
        if (!Number.isNaN(a) && !Number.isNaN(b) && a === b) { removedReason = 'numeric id'; return true; }
      } catch (e) {}
      return false;
    });
    if (idxJson !== -1) {
      const removed = customersJson.splice(idxJson, 1);
      try { writeDataJSON('customers.json', customersJson); } catch (e) { console.warn('Failed to write customers.json after delete', e?.message || e); }
      removedFromJson = true;
      console.log('Deleted customer from customers.json:', id, 'matched by', removedReason, 'removedEntry=', removed[0]);
    } else {
      console.log('Customer delete: not found in customers.json for id=', id);
    }
  } catch (e) {
    console.warn('Failed to delete customer from customers.json', e?.message || e);
  }

  if (removedFromWorkbook || removedFromJson) {
    appendAudit('delete_customer', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    return res.json({ success: true, removedFromWorkbook, removedFromJson });
  }

  return res.status(404).json({ error: 'Customer not found' });
});
