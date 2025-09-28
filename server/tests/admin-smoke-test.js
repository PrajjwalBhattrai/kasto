// admin-smoke-test.js
// Simple smoke test to exercise admin endpoints with cookie + CSRF handling.
// Run: node server/tests/admin-smoke-test.js

const fetch = require('node-fetch');
const tough = require('tough-cookie');
const CookieJar = tough.CookieJar;

const jar = new CookieJar();

// simple wrapper to use tough-cookie Jar with node-fetch
async function sessionFetch(url, opts = {}) {
  opts = Object.assign({}, opts);
  // attach cookie header from jar for this URL
  const cookieHeader = await new Promise((resolve, reject) => jar.getCookieString(url, {}, (err, cookies) => err ? reject(err) : resolve(cookies)));
  opts.headers = Object.assign({}, opts.headers || {});
  if (cookieHeader) opts.headers['Cookie'] = cookieHeader;
  const res = await fetch(url, opts);
  // extract set-cookie headers and store into jar
  const setCookie = res.headers.raw()['set-cookie'];
  if (Array.isArray(setCookie)) {
    await Promise.all(setCookie.map(c => new Promise((res2, rej2) => jar.setCookie(c, url, {}, (err) => err ? rej2(err) : res2()))));
  }
  return res;
}

const BASE = process.env.BASE || 'http://localhost:3001';

async function getCsrf() {
  const res = await sessionFetch(`${BASE}/api/csrf-token`, { method: 'GET' });
  const j = await res.json().catch(() => ({}));
  console.log('CSRF token:', j.csrfToken);
  return j.csrfToken;
}

async function adminLogin(email, password) {
  const csrf = await getCsrf();
  const res = await sessionFetch(`${BASE}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ email, password }) });
  const j = await res.json().catch(() => ({}));
  console.log('/api/admin/login ->', res.status, j);
  return j;
}

async function listUsers() {
  const res = await sessionFetch(`${BASE}/api/users`, { method: 'GET', headers: { 'Content-Type': 'application/json' } });
  const j = await res.json().catch(() => ({}));
  console.log('/api/users ->', res.status, Array.isArray(j.users) ? j.users.length + ' users' : j);
  return j;
}

async function createAdmin(token, adminData) {
  const csrf = await getCsrf();
  const res = await sessionFetch(`${BASE}/api/users`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-CSRF-Token': csrf }, body: JSON.stringify(adminData) });
  const j = await res.json().catch(() => ({}));
  console.log('create admin ->', res.status, j);
  return j;
}

async function toggleAdmin(token, id) {
  const csrf = await getCsrf();
  const res = await sessionFetch(`${BASE}/api/users/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-CSRF-Token': csrf }, body: JSON.stringify({ isAdmin: true }) });
  const j = await res.json().catch(() => ({}));
  console.log('toggle admin ->', res.status, j);
  return j;
}

async function deleteAdmin(token, id) {
  const csrf = await getCsrf();
  const res = await sessionFetch(`${BASE}/api/users/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-CSRF-Token': csrf } });
  const j = await res.json().catch(() => ({}));
  console.log('delete admin ->', res.status, j);
  return j;
}

async function pinSample(type, id, pinned) {
  const csrf = await getCsrf();
  const res = await sessionFetch(`${BASE}/api/data/pin`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ type, id, pinned }) });
  const j = await res.json().catch(() => ({}));
  console.log('/api/data/pin ->', res.status, j);
  return j;
}

async function saveSettings(settings) {
  const csrf = await getCsrf();
  const res = await sessionFetch(`${BASE}/api/data/settings/contact`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(settings) });
  const j = await res.json().catch(() => ({}));
  console.log('save settings ->', res.status, j);
  return j;
}

(async () => {
  try {
    console.log('Starting admin smoke test against', BASE);
    const admin = await adminLogin(process.env.ADMIN_USER || 'admin', process.env.ADMIN_PASS || 'password');
    const token = admin.token || admin.legacyToken;
    await listUsers();
    if (token) {
      const newAdmin = await createAdmin(token, { name: 'Smoke Tester', email: `smoke${Date.now()}@test.local`, password: 'password', phone: '9800000000' });
      if (newAdmin?.id) {
        await toggleAdmin(token, newAdmin.id);
        await deleteAdmin(token, newAdmin.id);
      }
    }
    await pinSample('products', 'example-id', true);
    await saveSettings({ name: 'Smoke Test Store', email: 'smoke@test.local' });

    console.log('Smoke test finished');
  } catch (e) {
    console.error('Smoke test error', e);
    process.exitCode = 1;
  }
})();
