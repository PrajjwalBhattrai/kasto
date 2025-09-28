(async ()=>{
  const base = 'http://localhost:3001';
  const jar = {};
  function store(setCookie){
    if(!setCookie) return;
    const arr = Array.isArray(setCookie) ? setCookie : [setCookie];
    arr.forEach(s => {
      const kv = s.split(';')[0].trim();
      const eq = kv.indexOf('=');
      if(eq !== -1){
        const k = kv.slice(0, eq);
        const v = kv.slice(eq+1);
        jar[k] = v;
      }
    });
  }
  function cookie(){
    return Object.keys(jar).map(k=>k+'='+jar[k]).join('; ');
  }

  try{
    console.log('GET /api/csrf-token');
    let r = await fetch(base + '/api/csrf-token');
    const set1 = r.headers.get('set-cookie');
    console.log('set-cookie (csrf-token):', set1);
    store(set1);
    const t = await r.json();
    console.log('csrf token body:', t);

    console.log('\nPOST /api/admin/login with X-CSRF-Token and Cookie');
    r = await fetch(base + '/api/admin/login',{
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': t.csrfToken,
        'Cookie': cookie()
      },
      body: JSON.stringify({ email: 'kastokool@gmail.com', password: '123456' })
    });

    console.log('login status', r.status);
    const set2 = r.headers.get('set-cookie');
    console.log('set-cookie (login):', set2);
    store(set2);
    const bodyText = await r.text();
    console.log('login body snippet:', bodyText.slice(0,500));
    let j;
    try{ j = JSON.parse(bodyText); console.log('login json keys:', Object.keys(j)); }catch(e){ console.log('login response not json'); }

    if(j && j.token){
      console.log('\nGET /api/me with Authorization and Cookie');
      r = await fetch(base + '/api/me', { headers: { 'Authorization': 'Bearer '+j.token, 'Cookie': cookie() } });
      console.log('/api/me status', r.status);
      console.log('/api/me set-cookie', r.headers.get('set-cookie'));
      const meText = await r.text();
      console.log('/api/me body snippet:', meText.slice(0,800));
    }
  }catch(err){
    console.error('error:', err);
  }
})();
