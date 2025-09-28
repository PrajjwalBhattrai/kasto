require('dotenv').config();
const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

// Connect to MongoDB (if MONGO_URI not provided, the module will still export helpers but won't connect)
const MONGO_URI = process.env.MONGO_URI || process.env.MONGO_URL || null;
if (MONGO_URI) {
  mongoose.connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true }).catch(err => {
    console.warn('Failed to connect to MongoDB:', err?.message || err);
  });
}

// Schemas
const { Schema } = mongoose;
const userSchema = new Schema({
  email: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true },
  role: { type: String, default: 'user' }
}, { timestamps: true });

const adminSchema = new Schema({
  username: { type: String, required: true, unique: true, index: true },
  passwordHash: { type: String, required: true },
  role: { type: String, default: 'admin' }
}, { timestamps: true });

// Models (guard in case mongoose not connected in memory mode)
const User = mongoose.models.User || mongoose.model('User', userSchema);
const Admin = mongoose.models.Admin || mongoose.model('Admin', adminSchema);

// Helpers
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';

async function createUser({ name, email, password }) {
  const salt = await bcrypt.genSalt(10);
  const hash = await bcrypt.hash(password, salt);
  const user = new User({ name, email: String(email).toLowerCase(), passwordHash: hash, role: 'user' });
  await user.save();
  return user;
}

async function createAdmin({ username, password }) {
  const salt = await bcrypt.genSalt(10);
  const hash = await bcrypt.hash(password, salt);
  const admin = new Admin({ username, passwordHash: hash, role: 'admin' });
  await admin.save();
  return admin;
}

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

// Rate limiter for login endpoints
const loginLimiter = rateLimit({ windowMs: 60 * 1000, max: Number(process.env.LOGIN_RATE_LIMIT_MAX) || 6, standardHeaders: true, legacyHeaders: false });

// POST /api/auth/login (user login)
router.post('/api/auth/login', loginLimiter, express.json(), async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });
    const user = await User.findOne({ email: String(email).toLowerCase() }).exec();
    if (!user) return res.status(401).json({ error: 'invalid credentials' });
    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) return res.status(401).json({ error: 'invalid credentials' });
    const token = signToken({ id: user._id.toString(), role: user.role || 'user' });
    return res.json({ success: true, token, user: { id: user._id.toString(), email: user.email, name: user.name, role: user.role } });
  } catch (err) {
    console.warn('User login failed', err?.message || err);
    return res.status(500).json({ error: 'internal' });
  }
});

// POST /api/admin/login (admin login)
router.post('/api/admin/login', loginLimiter, express.json(), async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: 'username and password required' });
    const admin = await Admin.findOne({ username: String(username) }).exec();
    if (!admin) return res.status(401).json({ error: 'invalid credentials' });
    const match = await bcrypt.compare(password, admin.passwordHash);
    if (!match) return res.status(401).json({ error: 'invalid credentials' });
    const token = signToken({ id: admin._id.toString(), role: 'admin' });
    return res.json({ success: true, token, admin: { id: admin._id.toString(), username: admin.username, role: 'admin' } });
  } catch (err) {
    console.warn('Admin login failed', err?.message || err);
    return res.status(500).json({ error: 'internal' });
  }
});

// Middleware: verify JWT and attach user payload to req.user
function requireAuth(req, res, next) {
  try {
    const hdr = req.headers['authorization'] || '';
    let token = null;
    if (req.cookies && req.cookies.token) token = req.cookies.token;
    if (!token && hdr && String(hdr).toLowerCase().startsWith('bearer ')) token = String(hdr).slice(7).trim();
    if (!token) return res.status(401).json({ error: 'unauthorized' });
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      req.user = payload;
      return next();
    } catch (e) {
      return res.status(401).json({ error: 'invalid or expired token' });
    }
  } catch (e) {
    return res.status(401).json({ error: 'unauthorized' });
  }
}

function requireAdmin(req, res, next) {
  try {
    // allow environment admin token
    const hdr = req.headers['authorization'] || req.headers['x-admin-token'] || '';
    let token = null;
    if (req.cookies && req.cookies.token) token = req.cookies.token;
    if (!token && hdr && String(hdr).toLowerCase().startsWith('bearer ')) token = String(hdr).slice(7).trim();
    if (!token) return res.status(401).json({ error: 'unauthorized' });
    // env token
    const ENV_TOKEN = process.env.ADMIN_TOKEN || null;
    if (ENV_TOKEN && token === ENV_TOKEN) return next();
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (payload && payload.role === 'admin') {
        req.user = payload;
        return next();
      }
      return res.status(403).json({ error: 'forbidden' });
    } catch (e) {
      return res.status(401).json({ error: 'invalid or expired token' });
    }
  } catch (e) {
    return res.status(401).json({ error: 'unauthorized' });
  }
}

function getUserFromToken(req) {
  try {
    const hdr = req.headers['authorization'] || '';
    let token = null;
    if (req.cookies && req.cookies.token) token = req.cookies.token;
    if (!token && hdr && String(hdr).toLowerCase().startsWith('bearer ')) token = String(hdr).slice(7).trim();
    if (!token) return null;
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      return { id: payload.id, role: payload.role };
    } catch (e) {
      return null;
    }
  } catch (e) {
    return null;
  }
}

module.exports = { router, requireAuth, requireAdmin, getUserFromToken, createUser, createAdmin, User, Admin };
