// Fetch CSRF token from server and store on window for csrfFetch to use
export async function initCsrf(apiBase: string) {
  try {
    const base = apiBase || '';
    const url = base ? `${base}/api/csrf-token` : `/api/csrf-token`;
    const res = await fetch(url, { credentials: 'include' });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok) return null;
    if (ct.includes('application/json')) {
      const j = await res.json();
      try { (window as any).__KASTOKOOL_CSRF = j?.csrfToken || null; } catch (e) {}
      return j?.csrfToken || null;
    }
    return null;
  } catch (e) {
    return null;
  }
}

export default initCsrf;
