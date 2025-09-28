import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, ShoppingCart, Heart, Share2, Truck, RefreshCw, Shield } from 'lucide-react';
import { getProductById, Product } from '../data/mockProducts';
import { useCartStore } from '../store/cartStore';
import resolveImagePath from '../utils/resolveImagePath';

const ProductDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [currentImage, setCurrentImage] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const addToCart = useCartStore(s => s.addToCart);

  useEffect(() => {
    if (id) {
      const found = getProductById(id);
      if (found) {
        setProduct(found);
        setSelectedSize(found.sizes[0] || '');
        setSelectedColor(found.colors[0] || '');
      }
    }
  }, [id]);

  const handleAddToCart = () => {
    // mirror hero behavior: require both size and color to be selected
    if (product && selectedSize && selectedColor) {
      addToCart(product as any, selectedSize, selectedColor, quantity);
    }
  };

  const handleShare = async () => {
    if (navigator.share && product) {
      try {
        await navigator.share({ title: product.name, text: `Check out ${product.name}`, url: window.location.href });
      } catch (err) {
        console.log('Share failed', err);
      }
    }
  };

  if (!product) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-kastokool-neon-green border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-xl text-gray-600">Loading product...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-20 min-h-screen bg-white">
      <div className="border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center space-x-2 text-sm text-gray-600">
            <Link to="/" className="hover:text-kastokool-neon-green">Home</Link>
            <span>/</span>
            <Link to="/shop" className="hover:text-kastokool-neon-green">Shop</Link>
            <span>/</span>
            <span className="text-gray-800">{product.name}</span>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8">
        <div>
          <Link to="/shop" className="inline-flex items-center text-gray-600 hover:text-kastokool-neon-green mb-6 transition-colors">
            <ArrowLeft className="w-5 h-5 mr-2" /> Back to Shop
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          <div className="space-y-4">
            <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden">
              <img src={resolveImagePath(product.images[currentImage])} alt={product.name} className="w-full h-full object-cover" onError={(e) => { e.currentTarget.src = resolveImagePath(undefined); }} />
            </div>

            {product.images.length > 1 && (
              <div className="grid grid-cols-4 gap-2">
                {product.images.map((image, idx) => (
                  <button key={idx} onClick={() => setCurrentImage(idx)} className={`aspect-square bg-gray-100 rounded-lg overflow-hidden border-2 transition-colors ${currentImage === idx ? 'border-kastokool-neon-green' : 'border-transparent'}`}>
                    <img src={resolveImagePath(image)} alt={`${product.name} ${idx + 1}`} className="w-full h-full object-cover" onError={(e) => { e.currentTarget.src = resolveImagePath(undefined); }} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-gray-500 uppercase tracking-wider font-medium">{product.category}</span>
                <div className="flex items-center space-x-2">
                  <button onClick={() => setIsLiked(!isLiked)} className={`p-2 rounded-full transition-colors ${isLiked ? 'text-red-500' : 'text-gray-400 hover:text-red-500'}`}><Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} /></button>
                  <button onClick={handleShare} className="p-2 text-gray-400 hover:text-kastokool-neon-green transition-colors"><Share2 className="w-5 h-5" /></button>
                </div>
              </div>

              <h1 className="text-3xl md:text-4xl font-black text-black mb-4">{product.name}</h1>
              <div className="flex items-center space-x-3">
                <span className="text-3xl font-black text-black">Rs. {product.price.toLocaleString()}</span>
                {product.originalPrice && <span className="text-xl text-gray-500 line-through">Rs. {product.originalPrice.toLocaleString()}</span>}
              </div>
            </div>

            <div>
              <p className="text-gray-700 leading-relaxed">{product.description}</p>
            </div>

            {product.sizes.length > 0 && (
              <div>
                <h3 className="text-lg font-bold text-black mb-3">Size</h3>
                <div className="grid grid-cols-6 gap-2">
                  {product.sizes.map(size => (
                    <button key={size} onClick={() => setSelectedSize(size)} className={`p-3 text-sm font-bold rounded border transition-all ${selectedSize === size ? 'bg-rose-100 text-rose-800 border-rose-200' : 'bg-white text-gray-700 border-gray-300 hover:border-kastokool-neon-green'}`}>{size}</button>
                  ))}
                </div>
              </div>
            )}

            {product.colors.length > 0 && (
              <div>
                <h3 className="text-lg font-bold text-black mb-3">Color</h3>
                <div className="flex flex-wrap gap-3">
                  {product.colors.map(color => (
                    <button key={color} onClick={() => setSelectedColor(color)} className={`flex items-center space-x-2 px-4 py-2 rounded border transition-all ${selectedColor === color ? 'bg-rose-100 text-rose-800 border-rose-200' : 'bg-white text-gray-700 border-gray-300 hover:border-kastokool-neon-green'}`}>
                      <div className="w-4 h-4 rounded-full border border-gray-300" style={{ backgroundColor: color.toLowerCase() }} />
                      <span className="font-medium">{color}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="text-lg font-bold text-black mb-3">Quantity</h3>
              <div className="flex items-center space-x-3">
                <button type="button" onClick={() => setQuantity(Math.max(1, quantity - 1))} className="w-10 h-10 border border-gray-300 rounded flex items-center justify-center hover:border-kastokool-neon-green transition-colors">-</button>
                <span className="text-xl font-bold min-w-[3ch] text-center">{quantity}</span>
                <button type="button" onClick={() => setQuantity(Math.min(10, quantity + 1))} className="w-10 h-10 border border-gray-300 rounded flex items-center justify-center hover:border-kastokool-neon-green transition-colors">+</button>
              </div>
            </div>

            <button onClick={handleAddToCart} disabled={!selectedSize || !selectedColor} type="button" className="w-full bg-black text-white py-4 font-bold uppercase tracking-wider hover:bg-kastokool-neon-green hover:text-red-400 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center">
              <ShoppingCart className="w-5 h-5 mr-2" /> Add to Cart - Rs. {(product.price * quantity).toLocaleString()}
            </button>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-6 border-t border-gray-200">
              <div className="text-center p-4">
                <Truck className="w-8 h-8 text-kastokool-neon-green mx-auto mb-2" />
                <h4 className="font-bold text-sm">Delivery All Over Nepal</h4>
                <p className="text-xs text-gray-600">On orders over Rs. 2000</p>
              </div>
              <div className="text-center p-4">
                <RefreshCw className="w-8 h-8 text-kastokool-neon-green mx-auto mb-2" />
                <h4 className="font-bold text-sm">Easy Returns</h4>
                <p className="text-xs text-gray-600">3-day return policy</p>
              </div>
              <div className="text-center p-4">
                <Shield className="w-8 h-8 text-kastokool-neon-green mx-auto mb-2" />
                <h4 className="font-bold text-sm">Secure Payment</h4>
                <p className="text-xs text-gray-600">Multiple payment options</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProductDetail;