export async function csrfFetch(input: string, opts: RequestInit = {}, token?: string) {
  const headers: Record<string, any> = Object.assign({}, opts.headers || {});
  // attach JWT Authorization header if not already set
  try {
    if (!headers['Authorization'] && !headers['authorization']) {
      let t: string | null = null;
      try { t = localStorage.getItem('kastokool_admin_token'); } catch (e) { t = null; }
      if (!t) {
        try { t = sessionStorage.getItem('kastokool_admin_token'); } catch (e) { t = null; }
      }
      // fallback to regular user token stored as 'token'
      if (!t) {
        try { t = localStorage.getItem('token'); } catch (e) { t = null; }
      }
      if (t) headers['Authorization'] = `Bearer ${t}`;
    }
  } catch (e) {}
  // Always include credentials for all requests so cookies (JWT) are sent
  opts.credentials = 'include';
  // default to JSON content-type for body-carrying requests unless explicitly set
  if (opts.method && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(opts.method.toUpperCase())) {
    if (!headers['Content-Type'] && !headers['content-type'] && !(opts.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    // prefer explicit token param, then window global, then nothing
    try { const w = (window as any); if (token) headers['X-CSRF-Token'] = token; else if (w && w.__KASTOKOOL_CSRF) headers['X-CSRF-Token'] = w.__KASTOKOOL_CSRF; } catch (e) {}
  }
  opts.headers = headers;
  return fetch(input, opts);
}
