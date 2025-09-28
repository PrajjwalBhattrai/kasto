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
    console.warn('MONGO_URI not set - running in file-backed compatibility mode');
    return;
  }
  try {
    await mongoose.connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true });
    console.log('Connected to MongoDB');
  } catch (err) {
    console.error('Failed to connect to MongoDB:', err && err.message ? err.message : err);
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

      return res.json({ success: true, user: { id: user._id.toString(), name: user.name, email: user.email }, token, refreshToken });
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
  try {
    const adminCount = await User.countDocuments({ role: 'admin' });
    if (adminCount > 0) {
      // require admin auth if admins already exist
      return requireAdminAuth(req, res, () => app._router.handle(req, res, next));
    }
  } catch (e) {
    return requireAdminAuth(req, res, () => app._router.handle(req, res, next));
  }
}, async (req, res) => {
  try {
    const { name, email, password, phone } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: 'name,email,password required' });
    const exists = await User.findOne({ email: String(email).toLowerCase() });
    if (exists) return res.status(409).json({ error: 'email exists' });
    const salt = bcrypt.genSaltSync(10);
    const hashed = bcrypt.hashSync(password, salt);
    const newUser = await User.create({ name, email: String(email).toLowerCase(), passwordHash: hashed, phone: phone || '', role: 'admin' });
    appendAudit('create_user', [newUser._id.toString()], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true, user: { id: newUser._id.toString(), name: newUser.name, email: newUser.email, phone: newUser.phone } });
  } catch (err) {
    console.warn('Failed to create user', err?.message || err);
    res.status(500).json({ error: 'internal' });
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

    try { XLSX.writeFile(wb, FILE); } catch (e) { console.warn('Failed writing workbook during order', e?.message || e); }
    console.log('Order and customer saved to', FILE);

    // Persist order in MongoDB
    try {
      const customerId = customer && customer.id ? customer.id : null;
      const orderDoc = await Order.create({ customerId: customerId ? customerId : null, items: (order.products || []).map(p => ({ productId: p.id || p.productId, quantity: Number(p.qty || p.quantity || 1), size: p.size, color: p.color })), total: Number(order.total || priceSum || 0), status: order.paymentStatus || order.status || 'new' });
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
      return res.json({ success: true, orderId: order.id });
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
app.get('/api/orders/json', async (req, res) => {
  try {
    const orders = await Order.find({}).lean();
    return res.json({ orders });
  } catch (err) {
    console.warn('Failed to read orders from DB', err?.message || err);
    const orders = readDataJSON ? (readDataJSON('orders.json') || []) : [];
    return res.json({ orders });
  }
});

// Get all customers (DB-backed; fall back to workbook/file if DB fails)
app.get('/api/customers', async (req, res) => {
  try {
    const customers = await User.find({}).lean();
    const custObjs = customers.map(u => ({ id: u._id.toString(), name: u.name, email: u.email, phone: u.phone, role: u.role }));
    return res.json({ customers: custObjs });
  } catch (e) {
    console.warn('Failed to read customers from DB, falling back to workbook/file', e?.message || e);
    const wb = loadWorkbook();
    const wsCustomers = wb.Sheets['Customers'];
    const customers = XLSX.utils.sheet_to_json(wsCustomers, { header: 1 });
    const [header, ...rows] = customers;
    const custObjs = rows.map(row => { const obj = {}; header.forEach((key, i) => { obj[key] = row[i]; }); return obj; });
    return res.json({ customers: custObjs });
  }
});

// JSON-backed customers (file fallback)
app.get('/api/customers/json', async (req, res) => {
  try {
    const customers = await User.find({}).lean();
    return res.json({ customers });
  } catch (e) {
    console.warn('Failed to read customers from DB, falling back to file', e?.message || e);
    const customers = typeof readDataJSON === 'function' ? (readDataJSON('customers.json') || []) : [];
    return res.json({ customers });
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
    try { await Order.findByIdAndDelete(id); } catch (e) { /* ignore DB errors */ }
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
  // update orders.json too
  try {
    // also remove from MongoDB orders collection
    try { await Order.deleteMany({ _id: { $in: ids } }); } catch (e) { /* ignore */ }
    // fallback: update orders.json if present
    try {
      let ordersJson = typeof readDataJSON === 'function' ? (readDataJSON('orders.json') || []) : [];
      ordersJson = ordersJson.filter(o => !ids.includes(String(o.orderId || o.id)));
      if (typeof writeDataJSON === 'function') writeDataJSON('orders.json', ordersJson);
    } catch (e) { /* ignore */ }
  } catch (e) { }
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
    try { await User.deleteMany({ _id: { $in: ids } }); } catch (e) { /* ignore */ }
    let customersJson = typeof readDataJSON === 'function' ? (readDataJSON('customers.json') || []) : [];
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
      try { if (typeof writeDataJSON === 'function') writeDataJSON('customers.json', filtered); } catch (e) { console.warn('Failed to write customers.json after bulk delete', e?.message || e); }
    }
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
    console.warn('Failed to read products from DB, falling back to file', err?.message || err);
    const products = typeof readDataJSON === 'function' ? (readDataJSON('products.json') || []) : [];
    return res.json({ products });
  }
});

// Public products API used by frontend adapter
app.get('/api/products', async (req, res) => {
  try {
    // Prefer DB-backed store for performance
    try {
      const prods = await Product.find({}).lean();
      if (Array.isArray(prods) && prods.length) return res.json({ products: prods });
    } catch (e) {
      // fallthrough to file-backed/excel fallback
    }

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
    try { await Product.deleteMany({ _id: { $in: ids } }); } catch (e) { /* ignore */ }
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
