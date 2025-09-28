export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  originalPrice?: number;
  stock?: number;
  images: string[];
  colors: string[];
  sizes: string[];
  description?: string;
  featured?: boolean;
  trending?: boolean;
  pinned?: boolean;
}

const tshirtImg = '/assets/products/tshirt.jpg';
const hoodieImg = '/assets/products/hoodie.jpg';
const jacketImg = '/assets/products/jacket.jpg';
const redjcImg = '/assets/products/shop/redjc.jpg';
const shopJacketImg = '/assets/products/shop/jacket.jpg';
const trackImg = '/assets/products/shop/track.jpg';

export const mockProducts: Product[] = [
  
];

export function getAllProducts(): Product[] {
  try {
    const raw = localStorage.getItem('kastokool_products');
    if (raw) {
      const parsed = JSON.parse(raw) as Product[];
      // ensure parsed items have the shape expected
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    // ignore
  }
  return mockProducts;
}

export function getProductById(id: string) {
  const all = getAllProducts();
  return all.find(p => p.id === id) || null;
}

// Utility helpers used by pages to get featured/trending lists
export function getFeaturedProducts(): Product[] {
  return getAllProducts().filter(p => !!p.featured);
}

export function getTrendingProducts(): Product[] {
  return getAllProducts().filter(p => !!p.trending);
}

// Persist products and notify listeners (same-tab + cross-tab)
import resolveImagePath from '../utils/resolveImagePath';

export function persistProducts(products: Product[]) {
  try {
    const normalized = (products || []).map(p => ({
      ...p,
      images: (Array.isArray(p.images) ? p.images : []).map((u: string) => {
  if (!u) return resolveImagePath(undefined);
        try {
          const resolved = resolveImagePath(u);
          // prefer absolute /assets/... when available
          if (typeof resolved === 'string' && resolved.startsWith('/assets/')) return resolved;
          // if bundler returned a full URL, try to extract pathname
          try {
            const url = new URL(resolved);
            if (url.pathname && url.pathname.startsWith('/assets/')) return url.pathname;
          } catch (e) {}
          return resolved;
        } catch (e) {
          return resolveImagePath(undefined);
        }
      })
    }));
    localStorage.setItem('kastokool_products', JSON.stringify(normalized));
  } catch (e) {
    // ignore
  }
  // Dispatch a custom event so same-tab components can react
  try {
    window.dispatchEvent(new CustomEvent('kastokool_products_updated'));
  } catch (e) {}
}
