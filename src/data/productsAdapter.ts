import { Product } from './mockProducts';
import resolveImagePath from '../utils/resolveImagePath';

// Adapter that provides same API as mockProducts but will try the server API first.
const meta: any = (import.meta as any);
const API_BASE = meta.env?.VITE_API_BASE || meta.env?.BASE_URL || '';

async function fetchProductsFromApi(): Promise<Product[] | null> {
  try {
    const res = await fetch((API_BASE || '') + '/api/products', { credentials: 'include' });
    if (!res.ok) return null;
    const j = await res.json();
    if (Array.isArray(j.products)) return j.products as Product[];
    if (Array.isArray(j)) return j as Product[];
    return null;
  } catch (e) {
    return null;
  }
}

// Lazy import of mockProducts for fallback (keeps old behavior)
import { mockProducts } from './mockProducts';

export async function getAllProductsAsync(): Promise<Product[]> {
  const fromApi = await fetchProductsFromApi();
  if (Array.isArray(fromApi) && fromApi.length > 0) {
    const normalized = fromApi.map(normalize);
    // Update localStorage with API products
    try {
      localStorage.setItem('kastokool_products', JSON.stringify(normalized));
      window.dispatchEvent(new CustomEvent('kastokool_products_updated'));
    } catch (e) {
      console.warn('Failed to cache API products:', e);
    }
    return normalized;
  }
  return mockProducts.map(normalize);
}

export function getAllProductsSync(): Product[] {
  try {
    const raw = localStorage.getItem('kastokool_products');
    if (raw) {
      const parsed = JSON.parse(raw) as Product[];
      if (Array.isArray(parsed)) return parsed.map(normalize);
    }
  } catch (e) {}
  return mockProducts.map(normalize);
}

export function getProductByIdSync(id: string) {
  return getAllProductsSync().find(p => p.id === id) || null;
}

export function getFeaturedProductsSync() {
  return getAllProductsSync().filter(p => !!p.featured);
}

export function getTrendingProductsSync() {
  return getAllProductsSync().filter(p => !!p.trending);
}

export async function persistProducts(products: Product[]) {
  // try server first
  try {
    await fetch((API_BASE || '') + '/api/products', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ products }) });
    return;
  } catch (e) {}

  // fallback to localStorage
  try {
    const normalized = (products || []).map(p => ({ ...p, images: (p.images || []).map(u => {
      try {
        return resolveImagePath(u) as string;
      } catch (e) {
        return '/assets/placeholder-product.jpg';
      }
    }) }));
    localStorage.setItem('kastokool_products', JSON.stringify(normalized));
    try { window.dispatchEvent(new CustomEvent('kastokool_products_updated')); } catch (e) {}
  } catch (e) {}
}

function normalize(p: any): Product {
  return {
    ...p,
    // Ensure id is always present - map _id to id if needed
    id: p.id || (p._id ? String(p._id) : `product-${Date.now()}-${Math.random()}`),
    images: (p.images || []).map(u => {
      try { return resolveImagePath(u) as string; } catch (e) { return '/assets/placeholder-product.jpg'; }
    })
  };
}

export default {
  getAllProductsAsync,
  getAllProductsSync,
  getProductByIdSync,
  getFeaturedProductsSync,
  getTrendingProductsSync,
  persistProducts,
};
