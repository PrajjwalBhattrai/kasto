// removed duplicate import
import { placeOrder, Order, Customer, ProductUpdate } from '../api/excelApi';
// framer-motion removed from Cart to avoid click/scale animations on quantity buttons
import { X, Plus, Minus, ShoppingBag } from 'lucide-react';
import { useCartStore } from '../store/cartStore';
import { getProductById } from '../data/mockProducts';
import resolveImagePath from '../utils/resolveImagePath';
import { isUserLoggedIn } from '../utils/auth';

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
// ...existing code...
const Cart: React.FC = () => {
  const items = useCartStore((s) => s.items);
  const toggleCart = useCartStore((s) => s.toggleCart);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeFromCart = useCartStore((s) => s.removeFromCart);
  const getTotalPrice = useCartStore((s) => s.getTotalPrice);

  const [showThankYou, setShowThankYou] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(false);

  const formatPrice = (price: number) => `NPR ${price.toLocaleString()}`;
  const navigate = useNavigate();
  const handleCheckout = async () => {
    if (items.length === 0 || isCheckingAuth) return;
    
    setIsCheckingAuth(true);
    try {
      // Check if user is logged in
      const loggedIn = await isUserLoggedIn();
      
      if (!loggedIn) {
        // Close cart sidebar and redirect to login
        toggleCart();
        // Navigate to login with redirect parameter to come back to checkout after login
        navigate('/login?redirect=/checkout');
        return;
      }
      
      // User is logged in, proceed to checkout
      toggleCart();
      navigate('/checkout');
    } finally {
      setIsCheckingAuth(false);
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div onClick={toggleCart} className="fixed inset-0 bg-black/50 z-50" />

  {/* Cart Sidebar */}
  <div role="dialog" aria-modal="true" aria-label="Shopping cart" className="fixed right-0 top-0 h-full w-full max-w-md bg-white z-50 shadow-strong overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-6 border-b border-stone-200">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-stone-900">Shopping Cart</h2>
            <button
              onClick={toggleCart}
              type="button"
              aria-label="Close cart"
              className="p-2 hover:bg-stone-100 rounded-lg transition-colors"
            >
              <X size={20} />
            </button>
          </div>
          <p className="text-stone-600 text-sm mt-1">
            {items.length} {items.length === 1 ? 'item' : 'items'}
          </p>
        </div>


        {/* Cart Items or Thank You */}
        <div className="flex-1 overflow-y-auto p-6">
          {showThankYou ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <h3 className="text-2xl font-bold text-emerald-600 mb-4">Thank you for purchasing!</h3>
              <p className="text-stone-700 mb-6">Your order has been received. We appreciate your business.</p>
              <button
                onClick={() => { setShowThankYou(false); toggleCart(); }}
                className="btn btn-primary"
              >
                Close
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <ShoppingBag size={48} className="text-stone-300 mb-4" />
              <h3 className="text-lg font-medium text-stone-900 mb-2">Your cart is empty</h3>
              <p className="text-stone-600 mb-6">Add some cool items to get started!</p>
              <button
                onClick={toggleCart}
                className="btn btn-primary"
              >
                Continue Shopping
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <div
                  key={`${item.id}-${item.selectedSize}-${item.selectedColor}`}
                  className="flex items-center space-x-4 p-4 bg-stone-50 rounded-lg"
                >
                  {/* Product Image */}
                    <div className="w-16 h-16 bg-stone-200 rounded-lg overflow-hidden">
                      {(() => {
                        // 1) Prefer cart item's image
                        // 2) else lookup canonical product and use its first image
                        // 3) else fallback to placeholder
                        let candidate = (item.image as any) || '';
                        if (!candidate) {
                          const original = getProductById(String(item.id));
                          if (original && Array.isArray(original.images) && original.images.length) {
                            candidate = original.images[0] || '';
                          }
                        }

                        const resolvedImagePath = resolveImagePath(candidate);

                        return (
                          <img
                            src={resolvedImagePath}
                            alt={item.name}
                            loading="lazy"
                            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = resolveImagePath(undefined); }}
                            className="w-full h-full object-cover"
                          />
                        );
                      })()}
                    </div>

                  {/* Product Info */}
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium text-stone-900 truncate">{item.name}</h4>
                    <p className="text-sm text-stone-600">
                      {item.selectedSize} • {item.selectedColor}
                    </p>
                    <p className="text-sm font-medium text-stone-900">
                      {formatPrice(item.price)}
                    </p>
                  </div>

                  {/* Quantity Controls */}
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(item.id, item.selectedSize, item.selectedColor, item.quantity - 1)
                      }
                      className="p-1 hover:bg-stone-200 rounded"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-8 text-center text-sm font-medium">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(item.id, item.selectedSize, item.selectedColor, item.quantity + 1)
                      }
                      className="p-1 hover:bg-stone-200 rounded"
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  {/* Remove Button */}
                  <button
                    onClick={() => removeFromCart(item.id, item.selectedSize, item.selectedColor)}
                    type="button"
                    className="p-1 text-stone-400 hover:text-red-500 transition-colors"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Checkout Section */}
        {items.length > 0 && (
          <div className="p-6 border-t border-stone-200">
            <div className="space-y-4">
              {/* Total */}
              <div className="flex justify-between items-center text-lg font-semibold">
                <span>Total:</span>
                <span>{formatPrice(getTotalPrice())}</span>
              </div>

              {/* Checkout Button */}
              <button
                className={`w-full btn btn-primary py-3 ${isCheckingAuth ? 'opacity-50 cursor-not-allowed' : ''}`}
                onClick={handleCheckout}
                disabled={isCheckingAuth}
                type="button"
              >
                {isCheckingAuth ? 'Checking login...' : 'Proceed to Checkout'}
              </button>

              {/* Continue Shopping */}
              <button
                onClick={toggleCart}
                className="w-full btn btn-secondary py-2 text-sm"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        )}
  </div>
    </>
  );
};

export default Cart;