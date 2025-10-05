// Centralized auth helpers: token retrieval, parsing, role checks, expiry, and logout
export function getToken() {
  try {
    return localStorage.getItem('token');
  } catch (e) {
    return null;
  }
}

export function getAdminToken() {
  try {
    return localStorage.getItem('kastokool_admin_token');
  } catch (e) {
    return null;
  }
}

export function parseJwt(token: string | null) {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(payload));
    return json;
  } catch (e) {
    return null;
  }
}

export function isAdmin() {
  try {
    const adm = getAdminToken();
    if (adm) return true;
    const t = getToken();
    const p = parseJwt(t);
    return !!(p && p.role === 'admin');
  } catch (e) {
    return false;
  }
}

export function isTokenExpired(token: string | null) {
  const p = parseJwt(token);
  if (!p) return true;
  if (!p.exp) return false; // no exp claim means not expired by this check
  const now = Math.floor(Date.now() / 1000);
  return p.exp <= now;
}

export function logout() {
  try {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    localStorage.removeItem('kastokool_admin_token');
    // reload to reset state
    try { window.location.reload(); } catch (e) {}
  } catch (e) {}
}

let scheduledTimer: number | null = null;

export function clearScheduledLogout() {
  try {
    if (scheduledTimer) window.clearTimeout(scheduledTimer as any);
    scheduledTimer = null;
  } catch (e) {}
}

export function scheduleLogoutAt(token: string | null) {
  clearScheduledLogout();
  try {
    const p = parseJwt(token);
    if (!p || !p.exp) return;
    const ms = (p.exp * 1000) - Date.now();
    if (ms <= 0) return;
    scheduledTimer = window.setTimeout(() => {
      // try to refresh before forcing logout
      (async () => {
        try {
          // use csrfFetch so cookies and X-CSRF-Token are sent when server requires them
          // defer import to avoid cycles
          const API_BASE = (import.meta as any).env?.VITE_API_BASE || '';
          const { csrfFetch } = await import('../utils/api');
          const r = await csrfFetch(`${API_BASE}/api/refresh`, { method: 'POST' });
          if (r.ok) {
            const j = await r.json();
            if (j?.token) {
              localStorage.setItem('token', j.token);
              scheduleLogoutAt(j.token);
              return;
            }
          }
        } catch (e) {}
        logout();
      })();
    }, ms + 500 /* small buffer */);
  } catch (e) {}
}

export async function ensureValidToken() {
  try {
    const t = getToken();
    if (!t) return null;
    if (!isTokenExpired(t)) return t;
    // try refresh
  const API_BASE = (import.meta as any).env?.VITE_API_BASE || '';
  const { csrfFetch } = await import('../utils/api');
  const r = await csrfFetch(`${API_BASE}/api/refresh`, { method: 'POST' });
    if (!r.ok) return null;
    const j = await r.json();
    if (j?.token) {
      localStorage.setItem('token', j.token);
      scheduleLogoutAt(j.token);
      return j.token;
    }
    return null;
  } catch (e) {
    return null;
  }
}

// Get current user information from the server
export async function getCurrentUser() {
  try {
    const API_BASE = (import.meta as any).env?.VITE_API_BASE || '';
    const { csrfFetch } = await import('../utils/api');
    
    const response = await csrfFetch(`${API_BASE}/api/me`, { 
      method: 'GET',
      credentials: 'include'
    });
    
    if (!response.ok) {
      return null;
    }
    
    const data = await response.json();
    return data.user || null;
  } catch (error) {
    console.warn('Failed to get current user:', error);
    return null;
  }
}

// Check if user is currently logged in
export async function isUserLoggedIn() {
  const user = await getCurrentUser();
  return !!user;
}
