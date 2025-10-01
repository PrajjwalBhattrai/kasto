const fetch = require('node-fetch');

const BASE = process.env.BASE_URL || 'http://localhost:3001';

// Very small cookie jar: stores cookieName -> value and attaches Cookie header on requests
const cookieJar = {};
function storeSetCookieHeaders(res) {
  try {
    const raw = res.headers.raw();
    const setCookie = raw['set-cookie'];
    if (Array.isArray(setCookie)) {
      setCookie.forEach((c) => {
        const parts = c.split(';')[0];
        const eq = parts.indexOf('=');
        if (eq > 0) {
          const name = parts.slice(0, eq).trim();
          const val = parts.slice(eq + 1).trim();
          cookieJar[name] = val;
        }
      });
    }
  } catch (e) {
    // ignore
  }
}

function cookieHeader() {
  return Object.keys(cookieJar).map((k) => `${k}=${cookieJar[k]}`).join('; ');
}

async function req(path, opts) {
  const url = BASE + path;
  const options = Object.assign({}, opts || {});
  options.headers = Object.assign({}, options.headers || {});
  const ch = cookieHeader();
  if (ch) options.headers['Cookie'] = ch;

  try {
    const res = await fetch(url, options);
    // store cookies for subsequent requests
    storeSetCookieHeaders(res);
    const text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch (e) {}
    console.log('REQUEST', (options && options.method) || 'GET', path, '->', res.status);
    console.log(body);
    return { status: res.status, body, headers: res.headers.raw() };
  } catch (e) {
    console.error('REQUEST ERROR', path, e && e.message ? e.message : e);
    throw e;
  }
}

(async function run() {
  try {
    console.log('\n1) GET /api/csrf-token');
    const tokenResp = await req('/api/csrf-token');
    const csrfToken = tokenResp && tokenResp.body && tokenResp.body.csrfToken ? tokenResp.body.csrfToken : null;

    const ts = Date.now();
    const testEmail = `smoke+${ts}@example.com`;
    const password = 'Password123!';

    console.log('\n2) POST /api/signup');
    await req('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken }, body: JSON.stringify({ name: 'Smoke Tester', email: testEmail, password, phone: '999999' }) });

    console.log('\n3) POST /api/login');
    await req('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken }, body: JSON.stringify({ email: testEmail, password }) });

    console.log('\n4) GET /api/products');
    await req('/api/products');

    console.log('\n5) POST /api/order');
    const orderPayload = {
      order: {
        products: [ { id: 'manual-prod-001', name: 'Smoke Tee', qty: 1, price: 100, subtotal: 100 } ],
        total: 100,
        email: testEmail,
        customerName: 'Smoke Tester',
        phone: '999999',
        deliveryAddress: '123 Test St',
        date: new Date().toISOString()
      },
      customer: { id: null, name: 'Smoke Tester', email: testEmail, phone: '999999', address: '', dateJoined: new Date().toISOString() },
      productUpdates: []
    };
    await req('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken }, body: JSON.stringify(orderPayload) });

    console.log('\n6) GET /api/orders/json');
    await req('/api/orders/json');

    console.log('\nSmoke tests completed');
    process.exit(0);
  } catch (e) {
    console.error('Smoke test failed', e && e.message ? e.message : e);
    process.exit(2);
  }
})();
