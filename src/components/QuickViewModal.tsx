import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, X } from 'lucide-react';
import { useCartStore, toCartProduct } from '../store/cartStore';
import resolveImagePath from '../utils/resolveImagePath';

interface Product {
  id: string | number;
  name: string;
  category?: string;
  price: number;
  originalPrice?: number;
  images: string[];
  colors: string[];
  sizes: string[];
  description?: string;
  pinned?: boolean;
}

interface Props {
  product: Product;
  onClose: () => void;
}

const QuickViewModal: React.FC<Props> = ({ product, onClose }) => {
  const [qty, setQty] = useState(1);
  const sizes = (product as any).sizes ?? (product as any).sizeOptions ?? [];
  const colors = (product as any).colors ?? (product as any).colorOptions ?? [];
  const images = (product as any).images ?? ((product as any).image ? [(product as any).image] : []);
  const [selectedSize, setSelectedSize] = useState(sizes[0] || '');
  const [selectedColor, setSelectedColor] = useState(colors[0] || '');
  const addToCart = useCartStore((s) => s.addToCart);

  const handleAdd = () => {
    addToCart(toCartProduct(product), selectedSize, selectedColor, qty);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-lg shadow-lg max-w-3xl w-full mx-4 overflow-hidden">
        <div className="p-4 flex justify-end">
          <button onClick={onClose} aria-label="Close Quick View" className="p-2 rounded hover:bg-gray-100">
            <X className="w-5 h-5 text-gray-600" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-6">
            <div className="aspect-square bg-gray-100 rounded overflow-hidden">
            <img src={resolveImagePath(images[0])} alt={product.name} loading="lazy" onError={(e) => { const t = e.currentTarget as HTMLImageElement; t.onerror = null; t.src = resolveImagePath(undefined); }} className="w-full h-full object-cover" />
          </div>
          <div>
            <h3 className="text-2xl font-bold mb-2">{product.name}</h3>
            <p className="text-sm text-gray-600 mb-4">{product.category}</p>
            <div className="flex items-center gap-3 mb-4">
              <span className="text-2xl font-black">Rs. {product.price.toLocaleString()}</span>
              {product.originalPrice && <span className="text-sm text-gray-500 line-through">Rs. {product.originalPrice.toLocaleString()}</span>}
            </div>

            {sizes.length > 0 && (
              <div className="mb-3">
                <div className="text-sm font-semibold mb-2">Size</div>
                <div className="flex gap-2 flex-wrap">
                  {sizes.map((s: string) => (
                    <button key={s} onClick={() => setSelectedSize(s)} className={`px-3 py-1 border rounded ${selectedSize === s ? 'bg-black text-white' : 'bg-white'}`}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {colors.length > 0 && (
              <div className="mb-3">
                <div className="text-sm font-semibold mb-2">Color</div>
                <div className="flex gap-2 flex-wrap items-center">
                  {colors.map((c: string) => (
                    <button key={c} onClick={() => setSelectedColor(c)} className={`px-3 py-1 border rounded ${selectedColor === c ? 'bg-black text-white' : 'bg-white'}`}>
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 mb-4">
              <div className="flex items-center border rounded">
                <button type="button" onClick={() => setQty(Math.max(1, qty - 1))} className="px-3">-</button>
                <span className="px-4">{qty}</span>
                <button type="button" onClick={() => setQty(qty + 1)} className="px-3">+</button>
              </div>
            </div>

            <div className="flex gap-3">
              <button onClick={handleAdd} className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded">
                <ShoppingCart className="w-4 h-4" /> Add to cart
              </button>
              <Link to={`/product/${product.id}`} onClick={onClose} className="px-4 py-2 rounded border">View Details</Link>
            </div>
          </div>
        </div>
  </div>
    </div>
  );
};

export default QuickViewModal;
