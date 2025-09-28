// Centralized API base for client-side code.
// Prefer VITE_API_BASE from import.meta.env. If not set and running on localhost, fall back to the local backend.
const API_BASE: string = (import.meta as any).env?.VITE_API_BASE || (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') ? 'http://localhost:3001' : '');

export { API_BASE };
export default API_BASE;
