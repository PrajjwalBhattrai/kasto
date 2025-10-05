import { useEffect, useState } from 'react';
import { Product } from '../data/mockProducts';
import productsAdapter from '../data/productsAdapter';

// Hook that returns current products and re-subscribes when localStorage is updated
export default function useProducts() {
  const [products, setProducts] = useState<Product[]>(() => productsAdapter.getAllProductsSync());

  useEffect(() => {
    const handle = () => setProducts(productsAdapter.getAllProductsSync());
    
    // Fetch from API on mount
    productsAdapter.getAllProductsAsync().then(apiProducts => {
      setProducts(apiProducts);
    }).catch(e => {
      console.warn('Failed to fetch products from API, using cached/mock data:', e);
    });
    
    // listen to our custom event for same-tab updates
    window.addEventListener('kastokool_products_updated', handle as EventListener);
    // also listen to storage events for cross-tab updates
    const storageHandler = (e: StorageEvent) => {
      if (e.key === 'kastokool_products') handle();
    };
    window.addEventListener('storage', storageHandler);

    // in case someone changed localStorage directly elsewhere, poll on focus
    const focusHandler = () => handle();
    window.addEventListener('focus', focusHandler);

    return () => {
      window.removeEventListener('kastokool_products_updated', handle as EventListener);
      window.removeEventListener('storage', storageHandler);
      window.removeEventListener('focus', focusHandler);
    };
  }, []);

  return products;
}
