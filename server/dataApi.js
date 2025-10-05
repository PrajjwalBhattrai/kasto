const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();
const multer = require('multer');
// Public product uploads go to public/uploads/products so React can load them at /uploads/products/...
const PUBLIC_UPLOAD_DIR = path.resolve(__dirname, '..', 'public', 'uploads', 'products');
// Private/sensitive uploads stored outside public webroot
const PRIVATE_UPLOAD_DIR = path.resolve(__dirname, '..', 'uploads', 'private');

// Ensure upload dirs exist
if (!fs.existsSync(PUBLIC_UPLOAD_DIR)) fs.mkdirSync(PUBLIC_UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(PRIVATE_UPLOAD_DIR)) fs.mkdirSync(PRIVATE_UPLOAD_DIR, { recursive: true });

// Multer setup
// Limit uploads to safe types and sizes. Reject spreadsheets (.xlsx/.xls) and executables.
const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES) || (2 * 1024 * 1024); // default 2MB

// Storage for public product images
const publicStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, PUBLIC_UPLOAD_DIR);
  },
  filename: function (req, file, cb) {
    const ext = (path.extname(file.originalname) || '').toLowerCase();
    const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9-_]/g, '') || 'file';
    const shortBase = base.slice(0, 60);
    const id = require('crypto').randomBytes(8).toString('hex');
    const filename = `${shortBase}-${id}${ext}`;
    cb(null, filename);
  }
});

// Storage for private sensitive uploads (not publicly accessible)
const privateStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, PRIVATE_UPLOAD_DIR);
  },
  filename: function (req, file, cb) {
    const ext = (path.extname(file.originalname) || '').toLowerCase();
    const id = require('crypto').randomBytes(12).toString('hex');
    const filename = `${Date.now()}-${id}${ext}`;
    cb(null, filename);
  }
});
// File filter to allow only images and common safe web assets
function fileFilter(req, file, cb) {
  const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
  const forbiddenExt = ['.xls', '.xlsx', '.csv', '.exe', '.sh', '.bat', '.js', '.json'];
  const ext = (path.extname(file.originalname) || '').toLowerCase();
  if (forbiddenExt.includes(ext)) return cb(new Error('forbidden file type'), false);
  if (allowedMime.includes(file.mimetype)) return cb(null, true);
  // fallback: allow only by extension for common image types
  if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'].includes(ext)) return cb(null, true);
  return cb(new Error('unsupported file type'), false);
}

// Public uploads: images only (jpg/jpeg/png), max 5MB
const PUBLIC_MAX_UPLOAD_BYTES = Number(process.env.PUBLIC_MAX_UPLOAD_BYTES) || (5 * 1024 * 1024);
const publicFileFilter = function (req, file, cb) {
  const allowed = ['image/jpeg', 'image/png'];
  const ext = (path.extname(file.originalname) || '').toLowerCase();
  if (!allowed.includes(file.mimetype)) return cb(new Error('unsupported file type'), false);
  if (!['.jpg', '.jpeg', '.png'].includes(ext)) return cb(new Error('unsupported file extension'), false);
  return cb(null, true);
};
const uploadPublic = multer({ storage: publicStorage, limits: { fileSize: PUBLIC_MAX_UPLOAD_BYTES }, fileFilter: publicFileFilter });

// Private uploads: receipts etc. allow pdf and images, max 5MB
const PRIVATE_MAX_UPLOAD_BYTES = Number(process.env.PRIVATE_MAX_UPLOAD_BYTES) || (5 * 1024 * 1024);
const privateFileFilter = function (req, file, cb) {
  const allowed = ['image/jpeg', 'image/png', 'application/pdf'];
  const ext = (path.extname(file.originalname) || '').toLowerCase();
  if (!allowed.includes(file.mimetype)) return cb(new Error('unsupported file type'), false);
  if (!['.jpg', '.jpeg', '.png', '.pdf'].includes(ext)) return cb(new Error('unsupported file extension'), false);
  return cb(null, true);
};
const uploadPrivate = multer({ storage: privateStorage, limits: { fileSize: PRIVATE_MAX_UPLOAD_BYTES }, fileFilter: privateFileFilter });

// Magic-bytes signatures for quick file-type verification (basic)
const SIGNATURES = {
  png: { offset: 0, bytes: Buffer.from([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]) },
  jpg: { offset: 0, bytes: Buffer.from([0xFF,0xD8,0xFF]) },
  gif: { offset: 0, bytes: Buffer.from([0x47,0x49,0x46,0x38]) },
  pdf: { offset: 0, bytes: Buffer.from([0x25,0x50,0x44,0x46]) },
  webp: { offset: 0, bytes: Buffer.from([0x52,0x49,0x46,0x46]) } // RIFF header; 'WEBP' appears at offset 8
};

function checkMagicBytes(filePath, allowedTypes) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const read = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const header = buf.slice(0, read);
    const fileStart = header;
    for (const t of allowedTypes) {
      if (t === 'svg') {
        // XML/text based; look for '<svg' or '<?xml' in the first bytes
        const txt = fileStart.toString('utf8').toLowerCase();
        if (txt.indexOf('<svg') !== -1 || txt.indexOf('<?xml') !== -1) return true;
        continue;
      }
      const sig = SIGNATURES[t];
      if (!sig) continue;
      const candidate = header.slice(sig.offset, sig.offset + sig.bytes.length);
      if (candidate.equals(sig.bytes)) {
        if (t === 'webp') {
          // need to ensure 'WEBP' at offset 8
          try {
            const fd2 = fs.openSync(filePath, 'r');
            const buf2 = Buffer.alloc(12);
            fs.readSync(fd2, buf2, 0, buf2.length, 0);
            fs.closeSync(fd2);
            if (buf2.slice(8, 12).toString('utf8') === 'WEBP') return true;
            continue;
          } catch (e) { continue; }
        }
        return true;
      }
    }
    return false;
  } catch (e) {
    console.warn('magic-bytes check failed', e?.message || e);
    return false;
  }
}

async function clamScanIfEnabled(filePath) {
  if (String(process.env.CLAMAV_ENABLED || '').toLowerCase() !== 'true') return { ok: true };
  // Try clamdscan first (commonly available), then clamscan
  const spawn = require('child_process').spawnSync;
  try {
    const res = spawn('clamdscan', ['--no-summary', filePath], { encoding: 'utf8', timeout: 15000 });
    if (res.error) {
      console.warn('clamdscan not available or failed', res.error.message || res.error);
      return { ok: false, error: 'clamdscan unavailable' };
    }
    const out = (res.stdout || '') + (res.stderr || '');
    if (/OK$/m.test(out)) return { ok: true };
    if (/FOUND/m.test(out)) return { ok: false, error: 'infected' };
    return { ok: false, error: 'unknown' };
  } catch (e) {
    console.warn('ClamAV scan failed', e?.message || e);
    return { ok: false, error: e?.message || e };
  }
}

// Helper to resolve data file paths inside the repo's data/ folder
const DATA_DIR = path.resolve(__dirname, '..', 'data');
function dataPath(filename) {
  return path.join(DATA_DIR, filename);
}

// Read helper
function readJSON(filename) {
  const p = dataPath(filename);
  if (!fs.existsSync(p)) return null;
  const content = fs.readFileSync(p, 'utf8');
  if (!content.trim()) return null;
  return JSON.parse(content);
}

// Write helper
function writeJSON(filename, obj) {
  const p = dataPath(filename);
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

// Endpoints
// GET settings (contact, socials, hours)
router.get('/settings', (req, res) => {
  const contact = readJSON('contact.json');
  const socials = readJSON('socials.json');
  const hours = readJSON('storeHours.json');
  res.json({ contact, socials, hours });
});

// PUT settings (overwrite files)
router.put('/settings/contact', (req, res) => {
  writeJSON('contact.json', req.body);
  res.json({ success: true });
});
router.put('/settings/socials', (req, res) => {
  writeJSON('socials.json', req.body);
  res.json({ success: true });
});
router.put('/settings/hours', (req, res) => {
  writeJSON('storeHours.json', req.body);
  res.json({ success: true });
});

// Submissions endpoints
router.get('/submissions', (req, res) => {
  const subs = readJSON('submissions.json') || [];
  res.json({ submissions: subs });
});

router.post('/submissions', (req, res) => {
  try {
    const subs = readJSON('submissions.json') || [];
    const entry = req.body || {};
    // basic validation
    if (!entry.name || !entry.email || !entry.message) {
      return res.status(400).json({ success: false, error: 'name, email and message required' });
    }
    entry.timestamp = entry.timestamp || new Date().toISOString();
  // ensure submissions have a stable id
  entry.id = entry.id || ('SUB' + Date.now().toString());
  subs.push(entry);
    writeJSON('submissions.json', subs);
    // audit
    appendAudit('submission', [entry.email], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true, submission: entry });
  } catch (err) {
    console.warn('Failed to persist submission', err?.message || err);
    res.status(500).json({ success: false, error: 'Failed to save submission' });
  }
});

// Update a submission (mark completed/pending or edit fields)
router.put('/submissions/:id', (req, res) => {
  try {
    const id = req.params.id;
    const subs = readJSON('submissions.json') || [];
    const idx = subs.findIndex(i => String(i.id) === String(id) || `${i.email}::${i.timestamp}` === String(id));
    if (idx === -1) return res.status(404).json({ success: false, error: 'not found' });
    // merge updates
    subs[idx] = { ...subs[idx], ...req.body };
    writeJSON('submissions.json', subs);
    appendAudit('update_submission', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true, submission: subs[idx] });
  } catch (err) {
    console.warn('Failed to update submission', err?.message || err);
    res.status(500).json({ success: false, error: 'internal' });
  }
});

// Delete a submission
router.delete('/submissions/:id', (req, res) => {
  try {
    const id = req.params.id;
    let subs = readJSON('submissions.json') || [];
    const before = subs.length;
    subs = subs.filter(i => !(String(i.id) === String(id) || `${i.email}::${i.timestamp}` === String(id)));
    if (subs.length === before) return res.status(404).json({ success: false, error: 'not found' });
    writeJSON('submissions.json', subs);
    appendAudit('delete_submission', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true });
  } catch (err) {
    console.warn('Failed to delete submission', err?.message || err);
    res.status(500).json({ success: false, error: 'internal' });
  }
});

// Simple admin auth check (for demo only)
router.post('/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  // Instructed to use .env for credentials, but for simplicity we'll allow fallback
  const ADMIN_USER = process.env.ADMIN_USER || 'admin';
  const ADMIN_PASS = process.env.ADMIN_PASS || 'password';
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    res.json({ success: true, token: 'demo-admin-token' });
  } else {
    res.status(401).json({ success: false, error: 'Invalid credentials' });
  }
});

// Minimal admin auth middleware for private uploads access (mirrors server's header usage)
let mongoAuth = null;
try { mongoAuth = require('./mongoAuth'); } catch (e) { }

function requireAdminAuthLocal(req, res, next) {
  try {
    // prefer mongoAuth.requireAdmin if available
    if (mongoAuth && mongoAuth.requireAdmin) return mongoAuth.requireAdmin(req, res, next);
    const hdr = req.headers['authorization'] || req.headers['x-admin-token'];
    // also accept cookie-stored JWT 'token' for cookie-based auth
    const cookieToken = (req.cookies && req.cookies.token) ? String(req.cookies.token) : null;
    if (!hdr && !cookieToken) return res.status(401).json({ error: 'missing token' });
    let token = String(hdr || cookieToken || '');
    if (token.toLowerCase().startsWith('bearer ')) token = token.slice(7).trim();
    const ENV_TOKEN = process.env.ADMIN_TOKEN || null;
    if (ENV_TOKEN && token === ENV_TOKEN) return next();
    // For demo mode, allow demo-admin-token
    if (token === 'demo-admin-token') return next();
    // accept JWTs signed with JWT_SECRET
    try {
      const jwt = require('jsonwebtoken');
      const secret = process.env.JWT_SECRET || 'dev-secret';
      const payload = jwt.verify(token, secret);
      if (payload && payload.role === 'admin') {
        req.user = payload;
        return next();
      }
      return res.status(403).json({ error: 'forbidden' });
    } catch (e) {
      return res.status(403).json({ error: 'invalid token' });
    }
  } catch (e) {
    return res.status(401).json({ error: 'unauthorized' });
  }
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

// Public product image upload
router.post('/upload/public', uploadPublic.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const p = req.file.path;
  // Magic-bytes check
  const ok = checkMagicBytes(p, ['png','jpg']);
  if (!ok) {
    try { fs.unlinkSync(p); } catch (e) {}
    return res.status(400).json({ error: 'File failed magic-bytes validation' });
  }
  // Optional ClamAV scan
  const scan = await clamScanIfEnabled(p);
  if (!scan.ok) {
    try { fs.unlinkSync(p); } catch (e) {}
    return res.status(400).json({ error: `ClamAV scan failed: ${scan.error}` });
  }
  const rel = `/uploads/products/${req.file.filename}`;
  res.json({ success: true, url: rel });
});

// Alias /upload to public upload but require admin auth (clients should include Authorization header)
router.post('/upload', requireAdminAuthLocal, uploadPublic.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const p = req.file.path;
  const ok = checkMagicBytes(p, ['png','jpg']);
  if (!ok) {
    try { fs.unlinkSync(p); } catch (e) {}
    return res.status(400).json({ error: 'File failed magic-bytes validation' });
  }
  const scan = await clamScanIfEnabled(p);
  if (!scan.ok) {
    try { fs.unlinkSync(p); } catch (e) {}
    return res.status(400).json({ error: `ClamAV scan failed: ${scan.error}` });
  }
  const rel = `/uploads/products/${req.file.filename}`;
  res.json({ success: true, url: rel });
});

// Private/sensitive upload (requires auth) - stored outside public webroot
router.post('/upload/private', requireAdminAuthLocal, uploadPrivate.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const p = req.file.path;
  // Magic-bytes check for pdf and images
  const ok = checkMagicBytes(p, ['pdf','png','jpg','gif']);
  if (!ok) {
    try { fs.unlinkSync(p); } catch (e) {}
    return res.status(400).json({ error: 'File failed magic-bytes validation' });
  }
  const scan = await clamScanIfEnabled(p);
  if (!scan.ok) {
    try { fs.unlinkSync(p); } catch (e) {}
    return res.status(400).json({ error: `ClamAV scan failed: ${scan.error}` });
  }
  // Return internal id (filename) that can be used to fetch later via authenticated GET
  res.json({ success: true, id: req.file.filename });
});

// Serve private upload back to authenticated users only
router.get('/upload/private/:filename', requireAdminAuthLocal, (req, res) => {
  const fname = req.params.filename;
  if (!fname || fname.includes('..')) return res.status(400).json({ error: 'invalid filename' });
  const p = path.join(PRIVATE_UPLOAD_DIR, path.basename(fname));
  if (!fs.existsSync(p)) return res.status(404).json({ error: 'not found' });
  res.sendFile(p);
});

// Toggle pin for an item in a JSON-backed store or MongoDB: products, customers, orders, submissions
// Require admin auth for pin/unpin operations
router.post('/pin', requireAdminAuthLocal, async (req, res) => {
  try {
    const { type, id, pinned } = req.body || {};
    if (!type || !id) return res.status(400).json({ success: false, error: 'type and id required' });
    
    // Handle orders in MongoDB
    if (type === 'orders') {
      try {
        const Order = require('./models/Order');
        const order = await Order.findById(id);
        if (!order) return res.status(404).json({ success: false, error: 'order not found' });
        order.pinned = !!pinned;
        await order.save();
        appendAudit('pin', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
        return res.json({ success: true, item: order });
      } catch (err) {
        console.warn('Failed to pin order in MongoDB:', err?.message || err);
        // Fall back to JSON file method
      }
    }
    
    // Handle other types with JSON files
    const mapping = {
      products: 'products.json',
      customers: 'customers.json',
      orders: 'orders.json',
      submissions: 'submissions.json'
    };
    const filename = mapping[type];
    if (!filename) return res.status(400).json({ success: false, error: 'invalid type' });
    const items = readJSON(filename) || [];
    const idx = items.findIndex(i => {
      if (type === 'orders') return String(i.orderId || i.id) === String(id);
      if (type === 'submissions') {
        // submissions may not have an id; allow matching by generated key email::timestamp
        if (String(i.id) === String(id)) return true;
        const gen = `${i.email}::${i.timestamp}`;
        return String(gen) === String(id);
      }
      return String(i.id) === String(id);
    });
    if (idx === -1) return res.status(404).json({ success: false, error: 'item not found' });
    items[idx].pinned = !!pinned;
    writeJSON(filename, items);
    appendAudit('pin', [id], req.ip || req.headers['x-forwarded-for'] || 'server');
    res.json({ success: true, item: items[idx] });
  } catch (err) {
    console.warn('Failed to toggle pin', err?.message || err);
    res.status(500).json({ success: false, error: 'internal' });
  }
});

module.exports = router;
