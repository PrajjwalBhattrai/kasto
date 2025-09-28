const http = require('http');
const fetch = require('node-fetch');
const { spawn } = require('child_process');

// Archived: original server/tests/admin.spec.js
// This is a lightweight smoke test that starts the server and performs a few checks.
// Run with: node server/tests/admin.spec.js

(async () => {
  console.log('Starting test...');
  // assume server.js will start on port 3001
  const base = process.env.TEST_API_BASE || 'http://localhost:3001';

  const waitFor = (ms) => new Promise(r => setTimeout(r, ms));

  // Check protected admin API (/api/users) returns 401/403 when unauthenticated
  try {
    const r = await fetch(`${base}/api/users`);
    if (r.status === 401 || r.status === 403) console.log('/api/users unauthenticated ->', r.status, 'OK');
    else console.warn('/api/users unauthenticated expected 401/403 got', r.status);
  } catch (e) {
    console.error('Failed to fetch /api/users - is server running?', e.message);
    process.exit(1);
  }

  // Simple cookie jar helper
  const cookieJar = {};
  function storeSetCookie(setCookieHeader) {
    if (!setCookieHeader) return;
    // handle multiple Set-Cookie headers concatenated by node-fetch as single string separated by ,
    const parts = Array.isArray(setCookieHeader) ? setCookieHeader : String(setCookieHeader).split(/,(?=[^ ;]+=)/);
    parts.forEach(part => {
      const kv = part.split(';')[0].trim();
      const eq = kv.indexOf('=');
      if (eq !== -1) {
        const name = kv.slice(0, eq).trim();
        const val = kv.slice(eq + 1).trim();
        cookieJar[name] = val;
      }
    });
  }

  function cookieHeader() {
    return Object.keys(cookieJar).map(k => `${k}=${cookieJar[k]}`).join('; ');
  }

  // Try admin login using env creds but first fetch CSRF token and include cookies
  const adminUser = process.env.ADMIN_USER || 'admin';
  const adminPass = process.env.ADMIN_PASS || 'password';
  try {
    // get CSRF token and cookies
    const tRes = await fetch(`${base}/api/csrf-token`, { method: 'GET' });
    const setCookie = tRes.headers.raw && tRes.headers.raw()['set-cookie'] ? tRes.headers.raw()['set-cookie'] : tRes.headers.get('set-cookie');
    const ct = tRes.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      console.error('/api/csrf-token did not return JSON - got', ct);
      process.exit(1);
    }
    const tjson = await tRes.json();
    const csrf = tjson?.csrfToken;
    storeSetCookie(setCookie);
    const cookieHdr = cookieHeader();

    const r = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf, 'Cookie': cookieHdr },
      body: JSON.stringify({ email: adminUser, password: adminPass })
    });
    const j = await r.json();
    if (!r.ok) {
      console.error('Admin login failed', r.status, j);
      process.exit(1);
    }
    console.log('Admin login OK; token returned length:', (j.token || '').length);
    // store any cookies set by login
    storeSetCookie(r.headers.raw && r.headers.raw()['set-cookie'] ? r.headers.raw()['set-cookie'] : r.headers.get('set-cookie'));

    // check /api/me with Bearer token
  const me = await fetch(`${base}/api/me`, { headers: { 'Authorization': `Bearer ${j.token}`, 'Cookie': cookieHeader() } });
    const mj = await me.json();
    if (me.ok && mj.user && mj.user.role === 'admin') console.log('/api/me returned admin role OK');
    else console.error('/api/me did not return expected admin role', me.status, mj);

    // now check protected admin API with Authorization header
  const adminApi = await fetch(`${base}/api/users`, { headers: { 'Authorization': `Bearer ${j.token}`, 'Accept': 'application/json', 'Cookie': cookieHeader() } });
    if (adminApi.status === 200) console.log('/api/users with token -> 200 OK');
    else console.error('/api/users with token expected 200 got', adminApi.status, await adminApi.text());

  } catch (e) {
    console.error('Admin flow failed', e.message);
    process.exit(1);
  }

  console.log('Tests finished.');
})();
