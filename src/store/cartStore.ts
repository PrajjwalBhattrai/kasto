import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface Product {
  id: string;
  name: string;
  price: number;
  image: string;
  category: string;
  description: string;
  sizes: string[];
  colors: string[];
  inStock: boolean;
  pinned?: boolean;
}

// Helper to normalize a product coming from admin/mockProducts/API into the shape
// expected by the cart store. Use this at the UI/cart boundary before calling addToCart.
import resolveImagePath from '../utils/resolveImagePath';

export function toCartProduct(p: any): Product {
  const rawImage = (p.images && p.images.length > 0) ? p.images[0] : (p.image ?? '/assets/placeholder-product.jpg');
  const imageSrc = resolveImagePath(rawImage);

  return {
    id: String(p.id ?? ''),
    name: p.name ?? p.title ?? 'Product',
    price: Number(p.price ?? 0),
    image: imageSrc,
    category: p.category ?? '',
    description: p.description ?? '',
    sizes: Array.isArray(p.sizes) ? p.sizes : (Array.isArray(p.sizeOptions) ? p.sizeOptions : []),
    colors: Array.isArray(p.colors) ? p.colors : (Array.isArray(p.colorOptions) ? p.colorOptions : []),
    inStock: typeof p.stock === 'number' ? p.stock > 0 : (p.inStock ?? true),
  };
}

export interface CartItem extends Product {
  quantity: number;
  selectedSize: string;
  selectedColor: string;
}

interface CartStore {
  items: CartItem[];
  isCartOpen: boolean;
  addToCart: (product: Product, size: string, color: string, quantity?: number) => void;
  removeFromCart: (id: string, size: string, color: string) => void;
  updateQuantity: (id: string, size: string, color: string, quantity: number) => void;
  clearCart: () => void;
  toggleCart: () => void;
  getTotalItems: () => number;
  getTotalPrice: () => number;
}

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      isCartOpen: false,
      
      addToCart: (product, size, color, quantity = 1) => {
        const { items } = get();

        // Always normalize incoming product to ensure `image` and other fields are present
        const normalizedProduct = toCartProduct(product);

        const existingItem = items.find(
          item => item.id === normalizedProduct.id && item.selectedSize === size && item.selectedColor === color
        );

        if (existingItem) {
          set({
            items: items.map(item =>
              item.id === normalizedProduct.id && item.selectedSize === size && item.selectedColor === color
                ? { ...item, quantity: item.quantity + quantity }
                : item
            )
          });
        } else {
          set({
            items: [...items, { ...normalizedProduct, selectedSize: size, selectedColor: color, quantity }]
          });
        }
      },

      removeFromCart: (id, size, color) => {
        const { items } = get();
        set({
          items: items.filter(
            item => !(item.id === id && item.selectedSize === size && item.selectedColor === color)
          )
        });
      },

      updateQuantity: (id, size, color, quantity) => {
        const { items } = get();
        if (quantity <= 0) {
          get().removeFromCart(id, size, color);
          return;
        }

        set({
          items: items.map(item =>
            item.id === id && item.selectedSize === size && item.selectedColor === color
              ? { ...item, quantity }
              : item
          )
        });
      },

      clearCart: () => set({ items: [] }),

      toggleCart: () => set(state => ({ isCartOpen: !state.isCartOpen })),

      getTotalItems: () => {
        const { items } = get();
        return items.reduce((total, item) => total + item.quantity, 0);
      },

      getTotalPrice: () => {
        const { items } = get();
        return items.reduce((total, item) => total + (item.price * item.quantity), 0);
      }
    }),
    {
      name: 'kastokool-cart',
      partialize: (state) => ({ items: state.items })
    }
  )
);

// Normalize any persisted cart items on startup so older saved entries get proper `image` values.
try {
  const raw = localStorage.getItem('kastokool-cart');
  if (raw) {
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.items)) {
      const normalized = parsed.items.map((it: any) => {
        // Ensure any legacy/persisted item image paths are normalized
        const base = toCartProduct(it);
        return {
          ...base,
          // If the persisted entry had its own image field (legacy), resolve it too
          image: resolveImagePath(it.image ?? base.image),
          quantity: typeof it.quantity === 'number' ? it.quantity : 1,
          selectedSize: it.selectedSize ?? base.sizes?.[0] ?? '',
          selectedColor: it.selectedColor ?? base.colors?.[0] ?? ''
        };
      });
      localStorage.setItem('kastokool-cart', JSON.stringify({ items: normalized }));
    }
  }
} catch (e) {
  // ignore
}