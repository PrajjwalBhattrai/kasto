import { Link } from 'react-router-dom';
import { ShoppingCart, Heart } from 'lucide-react';
import { useState } from 'react';
import QuickViewModal from './QuickViewModal';
import resolveImagePath from '../utils/resolveImagePath';

interface Product {
  id: string | number;
  name: string;
  category: string;
  price: number;
  originalPrice?: number;
  images: string[];
  colors: string[];
  sizes: string[];
  featured?: boolean;
  trending?: boolean;
  pinned?: boolean;
}

interface ProductCardProps {
  product: Product;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const [isLiked, setIsLiked] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isQuickOpen, setIsQuickOpen] = useState(false);

  const handleImageHover = () => {
    if (product.images.length > 1) {
      setCurrentImageIndex((prev) => (prev + 1) % product.images.length);
    }
  };

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Quick add logic would go here
    console.log('Quick add:', product.name);
  };

  const openQuickView = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsQuickOpen(true);
  };

  const toggleLike = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsLiked(!isLiked);
  };

  return (
    <>
    <div className="group bg-white rounded-lg overflow-hidden shadow-md hover:shadow-xl border border-gray-100 transition-transform">
      <Link to={`/product/${product.id}`}>
        {/* Image Section */}
        <div className="relative aspect-square overflow-hidden bg-gray-100">
          <img
            src={resolveImagePath(product.images[currentImageIndex])}
            alt={product.name}
            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
            onMouseEnter={handleImageHover}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = resolveImagePath(undefined);
            }}
          />
          
          {/* Badges */}
          <div className="absolute top-3 left-3 flex flex-col space-y-2">
            {product.featured && (
              <span className="bg-kastokool-neon-green text-black text-xs font-bold px-2 py-1 rounded uppercase tracking-wider">
                Featured
              </span>
            )}
            {product.trending && (
              <span className="bg-kastokool-electric-blue text-white text-xs font-bold px-2 py-1 rounded uppercase tracking-wider">
                Trending
              </span>
            )}
            {product.originalPrice && (
              <span className="bg-red-500 text-white text-xs font-bold px-2 py-1 rounded uppercase tracking-wider">
                Sale
              </span>
            )}
          </div>

          {/* Action Buttons */}
          <div className="absolute top-3 right-3 flex flex-col space-y-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
            <button
              onClick={toggleLike}
              type="button"
              className={`p-2 rounded-full shadow-lg transition-colors ${isLiked ? 'bg-red-500 text-white' : 'bg-white text-gray-600 hover:text-red-500'}`}>
              <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
            </button>

            <button
              onClick={handleQuickAdd}
              type="button"
              className="p-2 bg-black text-white rounded-full shadow-lg hover:bg-kastokool-neon-green hover:text-black transition-colors"
            >
              <ShoppingCart className="w-4 h-4" />
            </button>
          </div>

          {/* Quick View Overlay */}
          <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 transition-all duration-300 flex items-center justify-center">
            <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-300">
              <button onClick={openQuickView} className="bg-white text-black px-6 py-2 font-bold uppercase tracking-wider hover:bg-kastokool-neon-green transition-colors">
                Quick View
              </button>
            </div>
          </div>
        </div>

        {/* Content Section */}
        <div className="p-4">
          <div className="mb-2">
            <span className="text-sm text-gray-500 uppercase tracking-wider font-medium">
              {product.category}
            </span>
          </div>
          
          <h3 className="text-lg font-bold text-black mb-2 group-hover:text-kastokool-neon-green transition-colors line-clamp-2">
            {product.name}
          </h3>
          
          <div className="flex items-center space-x-2 mb-3">
            <span className="text-xl font-black text-black">
              Rs. {product.price.toLocaleString()}
            </span>
            {product.originalPrice && (
              <span className="text-sm text-gray-500 line-through">
                Rs. {product.originalPrice.toLocaleString()}
              </span>
            )}
          </div>

          {/* Color Options Preview */}
          {product.colors.length > 0 && (
            <div className="flex space-x-1 mb-3">
              {product.colors.slice(0, 4).map((color, index) => (
                <div
                  key={index}
                  className="w-4 h-4 rounded-full border-2 border-gray-200"
                  style={{ backgroundColor: color.toLowerCase() }}
                  title={color}
                />
              ))}
              {product.colors.length > 4 && (
                <span className="text-xs text-gray-500 ml-1">
                  +{product.colors.length - 4} more
                </span>
              )}
            </div>
          )}

          {/* Size Options Preview */}
          {product.sizes.length > 0 && (
            <div className="flex space-x-1 text-xs text-gray-600">
              <span>Sizes:</span>
              <span className="font-medium">
                {product.sizes.slice(0, 3).join(', ')}
                {product.sizes.length > 3 && '...'}
              </span>
            </div>
          )}
        </div>
      </Link>
    </div>
    {isQuickOpen && <QuickViewModal product={product as any} onClose={() => setIsQuickOpen(false)} />}
    </>
  );
};
