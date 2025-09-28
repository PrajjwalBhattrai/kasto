export function publicUrl(p: string) {
  try {
    // Vite exposes BASE_URL via import.meta.env.BASE_URL. Default to '/'.
    const base = (import.meta as any).env?.BASE_URL || '/';
    if (!p) return base;
    // Ensure single leading slash on the path portion
    const trimmed = String(p).replace(/^\/+/, '');
    // If base already ends with '/', just join
    return base.endsWith('/') ? base + trimmed : base + '/' + trimmed;
  } catch (e) {
    return p;
  }
}

export function resolveImagePath(raw?: any): string {
  try {
    // Use publicUrl for placeholder so it respects import.meta.env.BASE_URL
    if (raw === null || raw === undefined) return publicUrl('/assets/placeholder-product.jpg');
    const orig = String(raw || '').trim();
    if (!orig) return publicUrl('/assets/placeholder-product.jpg');

    // Normalize path separators and strip file: prefixes
    let s = orig.replace(/\\/g, '/').replace(/^file:\/\//i, '').replace(/^file:/i, '');

    // If already an absolute http(s) URL, return as-is
    if (/^https?:\/\//i.test(s)) return s;

    // If the caller passed a public /assets/... path (uploaded files), prefer to return it unchanged
    // Accept variants like '/assets/...', 'assets/...'
    if (/^\/?assets\//i.test(s)) {
      // Normalize to single leading slash and respect base
      const normalized = '/' + s.replace(/^\/+/, '');
      return publicUrl(normalized);
    }

    // Remove common src/ prefixes if present
    s = s.replace(/(^\/)??src\//i, '').replace(/\/src\//ig, '').replace(/^\/+/, '');

    // If it's just a filename (no slash), try resolving as src/assets/products/<file>
    if (!s.includes('/')) {
      try {
        return new URL(`../assets/products/${s}`, import.meta.url).href;
      } catch (e) {
        return publicUrl('/assets/products/' + s.replace(/^\/+/, ''));
      }
    }

    // If it looks like a path under products or other assets subfolders, try bundler resolve from src/assets
    try {
      return new URL(`../assets/${s}`, import.meta.url).href;
    } catch (e) {
      // Fall back to public assets path
      return publicUrl('/assets/' + s.replace(/^\/+/, ''));
    }
  } catch (e) {
    return publicUrl('/assets/placeholder-product.jpg');
  }
}

export default resolveImagePath;
