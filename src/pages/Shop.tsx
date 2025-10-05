import React, { useMemo, useState } from 'react';
import { useCartStore } from '../store/cartStore';
import '../range-slider.css';
// framer-motion removed from Shop page to prevent flash when adding to cart
import { Grid, List, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import useProducts from '../hooks/useProducts';
import resolveImagePath from '../utils/resolveImagePath';
import { toCartProduct } from '../store/cartStore';


const Shop: React.FC = () => {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [minPrice, setMinPrice] = useState(0);
  const [maxPrice, setMaxPrice] = useState(5000);
  const [sortBy, setSortBy] = useState('featured');
  const [searchTerm, setSearchTerm] = useState('');

  const addToCart = useCartStore(state => state.addToCart);
  const navigate = useNavigate();

  const categories = [
    { id: 'all', name: 'All Items' },
    { id: 'T-Shirts', name: 'T-Shirts' },
    { id: 'Hoodies', name: 'Hoodies' },
    { id: 'Jackets', name: 'Jackets' },
    { id: 'Track', name: 'Track' },
  ];

  // source products from centralized store (reads localStorage first) and subscribe to updates
  const products = useProducts();

  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (p.price < minPrice || p.price > maxPrice) return false;
      if (searchTerm && !p.name.toLowerCase().includes(searchTerm.toLowerCase()) && !p.category.toLowerCase().includes(searchTerm.toLowerCase())) return false;
      return true;
    });
  }, [products, selectedCategory, minPrice, maxPrice, searchTerm]);

  const sortedProducts = useMemo(() => {
    const list = [...filteredProducts];
    switch (sortBy) {
      case 'featured':
        // featured products first: sort so featured=true appear at the start of the list
        return list.sort((a, b) => {
          const fa = !!a.featured;
          const fb = !!b.featured;
          if (fa === fb) return 0;
          return fa ? -1 : 1;
        });
      case 'priceLowHigh':
        return list.sort((a, b) => a.price - b.price);
      case 'priceHighLow':
        return list.sort((a, b) => b.price - a.price);
      case 'newest':
        return list.sort((a, b) => b.id.localeCompare(a.id));
      default:
        return list;
    }
  }, [filteredProducts, sortBy]);

  return (
    <div className="pt-20 min-h-screen bg-stone-50">
      <div className="bg-white border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-6 py-8">
          <h1 className="text-4xl font-bold text-stone-900 mb-4">Shop Collection</h1>
          <p className="text-stone-600 text-lg">Discover our latest trends and timeless classics</p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          <div className="lg:col-span-1">
            <div className="bg-white rounded-xl p-6 shadow-soft sticky top-24">
              <div className="mb-6">
                <label className="block text-sm font-medium text-stone-900 mb-2">Search</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-stone-400" size={16} />
                  <input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} type="text" placeholder="Search products..." className="w-full pl-10 pr-4 py-2 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              </div>

              <div className="mb-6">
                <label className="block text-sm font-medium text-stone-800 mb-3">Category</label>
                <div className="space-y-2">
                  {categories.map(cat => (
                    <button key={cat.id} onClick={() => setSelectedCategory(cat.id)} className={`block w-full text-left px-3 py-2 rounded-lg transition-colors ${selectedCategory === cat.id ? 'bg-emerald-100 text-emerald-800' : 'text-stone-600 hover:bg-stone-100'}`}>
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mb-6">
                <h3 className="font-semibold text-stone-800 mb-3">Price Range</h3>
                <div className="relative w-full h-8 flex items-center">
                  <input type="range" min={0} max={5000} value={minPrice} onChange={e => setMinPrice(Number(e.target.value))} className="range-slider absolute w-full z-10" style={{ zIndex: minPrice > 0 ? 20 : 10 }} />
                  <input type="range" min={0} max={5000} value={maxPrice} onChange={e => setMaxPrice(Number(e.target.value))} className="range-slider absolute w-full z-20" style={{ zIndex: 30 }} />
                </div>
                <p className="text-stone-600 text-sm mt-3">NPR {minPrice.toLocaleString()} – NPR {maxPrice.toLocaleString()}</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-3">
            <div className="flex items-center justify-between mb-6">
              <div className="text-stone-600">Showing {filteredProducts.length} of {products.length} products</div>

              <div className="flex items-center space-x-4">
                <select className="px-3 py-2 border border-stone-300 rounded-lg text-sm" value={sortBy} onChange={e => setSortBy(e.target.value)}>
                  <option value="featured">Sort by: Featured</option>
                  <option value="priceLowHigh">Price: Low to High</option>
                  <option value="priceHighLow">Price: High to Low</option>
                  <option value="newest">Newest First</option>
                </select>

                <div className="flex bg-stone-100 rounded-lg p-1">
                  <button onClick={() => setViewMode('grid')} className={`p-2 rounded ${viewMode === 'grid' ? 'bg-white shadow-sm' : ''}`}><Grid size={16} /></button>
                  <button onClick={() => setViewMode('list')} className={`p-2 rounded ${viewMode === 'list' ? 'bg-white shadow-sm' : ''}`}><List size={16} /></button>
                </div>
              </div>
            </div>

            <div className={`grid gap-6 ${viewMode === 'grid' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1'}`}>
              {sortedProducts.map((product: any, index) => (
                <div key={product.id || `product-${index}`} onClick={() => product.id && navigate(`/product/${product.id}`)} className="bg-white rounded-xl overflow-hidden shadow-soft hover:shadow-medium transition-all duration-300 group cursor-pointer">
                  <div className="relative aspect-square overflow-hidden">
                    <img src={resolveImagePath(product.images?.[0] ?? product.image)} alt={product.name} loading="lazy" onError={(e) => { const t = e.currentTarget as HTMLImageElement; t.onerror = null; t.src = '/assets/placeholder-product.jpg'; }} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />

                    {product.isNew && <div className="absolute top-3 left-3 bg-emerald-500 text-white px-2 py-1 rounded-full text-xs font-medium">New</div>}
                    {((product.originalPrice ?? 0) > product.price) && <div className="absolute top-3 right-3 bg-red-500 text-white px-2 py-1 rounded-full text-xs font-medium">Sale</div>}

                    <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 transition-all duration-300 flex items-center justify-center">
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                        {/* Quick View intentionally removed */}
                      </div>
                    </div>
                  </div>

                  <div className="p-4">
                    <h3 className="font-semibold text-stone-900 mb-2 group-hover:text-emerald-600 transition-colors">{product.name}</h3>

                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <span className="text-lg font-bold text-stone-900">NPR {product.price.toLocaleString()}</span>
                        {((product.originalPrice ?? 0) > product.price) && <span className="text-sm text-stone-500 line-through ml-2">NPR {product.originalPrice?.toLocaleString()}</span>}
                      </div>
                      <div className="text-sm text-stone-600">{product.rating ? `★ ${product.rating} (${product.reviews ?? 0})` : ''}</div>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="text-sm text-stone-500">{(product.colors ?? []).length} colors, {(product.sizes ?? []).length} sizes</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {filteredProducts.length === 0 && (
              <div className="text-center py-12">
                <h3 className="text-xl font-semibold text-stone-900 mb-2">No products found</h3>
                <p className="text-stone-600">Try adjusting your filters</p>
              </div>
            )}

            {/* Quick View modal removed per request */}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Shop;