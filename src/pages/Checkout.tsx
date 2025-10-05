import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Smartphone, Trash2, Plus, Minus } from 'lucide-react';
import { useCartStore } from '../store/cartStore';
import resolveImagePath from '../utils/resolveImagePath';
import { Link } from 'react-router-dom';
import useFormValidation from '../hooks/useFormValidation';
import { placeOrder, Order, Customer, ProductUpdate } from '../api/excelApi';
import { getCurrentUser } from '../utils/auth';

const Checkout: React.FC = () => {
  const { items, getTotalPrice, updateQuantity, removeFromCart, clearCart } = useCartStore();
  const [customerInfo, setCustomerInfo] = useState({ name: '', email: '', phone: '', address: '', city: 'Kathmandu', country: 'Nepal' });
  const [paymentMethod, setPaymentMethod] = useState<'esewa' | 'khalti'>('esewa');
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const { errors, validateField, validateAll, clearField } = useFormValidation();

  const subtotal = getTotalPrice();
  const shippingCost = subtotal >= 2000 ? 0 : 150;
  const finalTotal = subtotal + shippingCost;

  const handleInputChange = (field: string, value: string) => setCustomerInfo(prev => ({ ...prev, [field]: value }));

  // Load user information on component mount
  useEffect(() => {
    const loadUserInfo = async () => {
      try {
        const user = await getCurrentUser();
        if (user) {
          setCustomerInfo(prev => ({
            ...prev,
            name: user.name || prev.name,
            email: user.email || prev.email,
            phone: user.phone || prev.phone
          }));
        }
      } catch (error) {
        console.warn('Failed to load user info:', error);
      }
    };
    
    loadUserInfo();
  }, []);

  const rules = {
    name: (v: string) => (!v || v.trim().length < 2 ? 'Please enter your full name (min 2 chars)' : null),
    email: (v: string) => (!v || !v.includes('@') ? 'Please enter a valid email' : null),
    phone: (v: string) => { const p = String(v || '').replace(/[^0-9]/g, ''); return (!p || p.length !== 10 || !p.startsWith('98')) ? 'Phone must be 10 digits and start with 98' : null; },
    address: (v: string) => (!v || v.trim().length < 3 ? 'Address is required' : null),
  };

  const handlePlaceOrder = async () => {
    const formErrors = validateAll(customerInfo, rules as any);
    if (Object.keys(formErrors).length > 0) return;
    
    setIsPlacingOrder(true);
    try {
      // Get current authenticated user
      const currentUser = await getCurrentUser();
      const userId = currentUser?._id || currentUser?.id || '';
      
      // Prepare order data in the format expected by the API
      const order: Order = {
        id: 'ORD' + Date.now().toString(), // Generate unique order ID
        customerId: userId, // Use authenticated user's ID
        customerName: customerInfo.name,
        email: customerInfo.email,
        phone: customerInfo.phone,
        phoneNumber: customerInfo.phone,
        deliveryLocation: `${customerInfo.address}, ${customerInfo.city}, ${customerInfo.country}`,
        products: items.map(item => ({
          id: item.id,
          name: item.name,
          qty: typeof item.quantity === 'number' && !isNaN(item.quantity) ? item.quantity : 1,
          price: typeof item.price === 'number' && !isNaN(item.price) ? item.price : 0,
          size: item.selectedSize,
          subtotal: (typeof item.price === 'number' && !isNaN(item.price) ? item.price : 0) * (typeof item.quantity === 'number' && !isNaN(item.quantity) ? item.quantity : 1)
        })),
        total: finalTotal,
        paymentStatus: 'pending',
        deliveryAddress: `${customerInfo.address}, ${customerInfo.city}, ${customerInfo.country}`,
        date: new Date().toISOString()
      };

      const customer: Customer = {
        id: userId, // Use authenticated user's ID
        name: customerInfo.name,
        email: customerInfo.email,
        phone: customerInfo.phone,
        address: `${customerInfo.address}, ${customerInfo.city}, ${customerInfo.country}`,
        deliveryAddress: `${customerInfo.address}, ${customerInfo.city}, ${customerInfo.country}`,
        dateJoined: new Date().toISOString()
      };

      const productUpdates: ProductUpdate[] = []; // Can be extended for stock management

      console.log('Placing order:', { order, customer, productUpdates });
      
      // Call the API to place the order
      const result = await placeOrder(order, customer, productUpdates);
      
      if (result.success) {
        console.log('Order placed successfully!');
        setOrderPlaced(true);
        clearCart();
      } else {
        console.error('Order placement failed:', result);
        alert('Failed to place order. Please try again.');
      }
    } catch (error) {
      console.error('Error placing order:', error);
      alert('An error occurred while placing your order. Please try again.');
    } finally {
      setIsPlacingOrder(false);
    }
  };

  // Render main layout always; show empty state or checkout grid inside.

  return (
  <div className="min-h-screen bg-gray-50">
      <section className="bg-white shadow-sm border-b">
        <div className="container mx-auto px-4 py-8 pt-28">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center"
          >
            <h1 className="text-4xl md:text-5xl font-black text-black mb-4">
              CHECKOUT <span className="text-[#dc2626]">SECURELY</span>
            </h1>
            <p className="text-xl text-gray-600">Complete your KastoKool purchase</p>
            <div className="w-20 h-1 bg-[#dc2626] mx-auto mt-6" />
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4 py-12">
        {orderPlaced ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6 }}
            className="flex flex-col items-center justify-center py-24"
          >
            <div className="w-24 h-24 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-12 h-12 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-3xl font-bold text-black mb-4">Order Placed Successfully!</h2>
            <p className="text-gray-600 mb-6 text-center max-w-md">
              Thank you for your order! We'll send you a confirmation email shortly and keep you updated on your order status.
            </p>
            <div className="space-y-3">
              <Link to="/shop" className="block bg-black text-white px-8 py-3 font-bold uppercase tracking-wider hover:bg-gray-800 transition-colors text-center">
                Continue Shopping
              </Link>
              <Link to="/" className="block bg-gray-200 text-black px-8 py-3 font-bold uppercase tracking-wider hover:bg-gray-300 transition-colors text-center">
                Return Home
              </Link>
            </div>
          </motion.div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24">
            <div className="w-24 h-24 bg-[#dc2626] rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-12 h-12 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-black mb-4">Your cart is empty</h2>
            <p className="text-gray-600 mb-6">Add some amazing KastoKool products to get started!</p>
            <Link to="/shop" className="bg-black text-white px-6 py-3 font-bold uppercase tracking-wider hover:bg-white hover:text-black hover:border hover:border-[#dc2626] transition-colors">Start Shopping</Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 space-y-6 lg:space-y-0">
          {/* Order Summary */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="col-span-1 lg:col-span-5 order-1 lg:order-1"
          >
            <div className="bg-white rounded-xl shadow-lg p-10 sticky top-28 border border-gray-200">
              <h3 className="text-xl font-bold text-black mb-6">Order Summary</h3>

              <div className="space-y-4 mb-6">
                {items.map((item: any) => (
                  <div key={`${item.id}-${item.selectedSize}-${item.selectedColor}`} className="flex items-center space-x-4 border-b border-gray-100 pb-4">
                    <img src={resolveImagePath(item.image)} alt={item.name} className="w-24 h-24 object-cover rounded" onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/assets/placeholder-product.jpg'; }} />
                    <div className="flex-1 min-w-0">
                      <h4 className="text-lg md:text-xl font-semibold text-black truncate">{item.name}</h4>
                      <p className="text-sm md:text-base text-black/70">{item.selectedSize} • {item.selectedColor}</p>
                      <div className="flex items-center justify-between mt-2">
                        <div className="flex items-center space-x-3">
                          <button onClick={() => updateQuantity(item.id, item.selectedSize, item.selectedColor, item.quantity - 1)} className="w-8 h-8 border border-gray-300 bg-white text-black rounded flex items-center justify-center hover:scale-105 transform transition-all duration-200" type="button"><Minus className="w-4 h-4 text-current" /></button>
                          <span className="text-base font-medium">{item.quantity}</span>
                          <button onClick={() => updateQuantity(item.id, item.selectedSize, item.selectedColor, item.quantity + 1)} className="w-8 h-8 border border-gray-300 bg-white text-black rounded flex items-center justify-center hover:scale-105 transform transition-all duration-200" type="button"><Plus className="w-4 h-4 text-current" /></button>
                        </div>
                        <button onClick={() => removeFromCart(item.id, item.selectedSize, item.selectedColor)} className="text-[#dc2626] hover:text-red-800 transform hover:scale-105 transition-all duration-200" type="button"><Trash2 className="w-4 h-4 text-current" /></button>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-lg md:text-xl font-bold text-red-600">Rs. {(item.price * item.quantity).toLocaleString()}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-4 border-t border-gray-200 pt-6">
                <div className="flex justify-between text-base"><span className="text-base md:text-lg text-black">Subtotal:</span><span className="text-base md:text-lg text-black">Rs. {subtotal.toLocaleString()}</span></div>
                <div className="flex justify-between text-base"><span className="text-base md:text-lg text-black">Shipping:</span><span className="text-base md:text-lg text-black">{shippingCost === 0 ? 'Free' : `Rs. ${shippingCost}`}</span></div>
                {shippingCost === 0 && subtotal < 2000 && (<p className="text-base md:text-lg text-red-600">Free shipping on orders over Rs. 2000!</p>)}
                <div className="flex justify-between text-3xl md:text-4xl font-bold border-t border-gray-200 pt-6"><span className="text-red-600">Total:</span><span className="text-red-600">Rs. {finalTotal.toLocaleString()}</span></div>
              </div>
            </div>
          </motion.div>

          {/* Checkout Form */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6 }}
            className="col-span-1 lg:col-span-7 order-2 lg:order-2 space-y-8"
          >
            <div className="bg-white rounded-xl shadow-lg p-8 border border-gray-200">
              <h3 className="text-xl font-bold text-black mb-6">Customer Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-lg font-medium text-black mb-2">Full Name <span className="text-red-600">*</span></label>
                  <input 
                    type="text" 
                    value={customerInfo.name} 
                    onChange={(e) => { handleInputChange('name', e.target.value); validateField('name', e.target.value, rules as any, customerInfo); }} 
                    className={`w-full p-3 border rounded-lg focus:ring-2 focus:border-transparent ${errors.name ? 'border-red-500 focus:ring-red-500' : 'border-gray-200 focus:ring-red-300'}`} 
                    placeholder="Your full name" 
                  />
                  {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
                </div>
                <div>
                  <label className="block text-lg font-medium text-black mb-2">Email <span className="text-red-600">*</span></label>
                  <input 
                    type="email" 
                    value={customerInfo.email} 
                    onChange={(e) => { handleInputChange('email', e.target.value); validateField('email', e.target.value, rules as any, customerInfo); }} 
                    className={`w-full p-3 border rounded-lg focus:ring-2 focus:border-transparent ${errors.email ? 'border-red-500 focus:ring-red-500' : 'border-gray-200 focus:ring-red-300'}`} 
                    placeholder="your@email.com" 
                  />
                  {errors.email && <p className="text-red-500 text-xs mt-1">{errors.email}</p>}
                </div>
                <div>
                  <label className="block text-lg font-medium text-black mb-2">Phone <span className="text-red-600">*</span></label>
                  <input 
                    type="tel" 
                    value={customerInfo.phone} 
                    onChange={(e) => { handleInputChange('phone', e.target.value); validateField('phone', e.target.value, rules as any, customerInfo); }} 
                    className={`w-full p-3 border rounded-lg focus:ring-2 focus:border-transparent ${errors.phone ? 'border-red-500 focus:ring-red-500' : 'border-gray-200 focus:ring-red-300'}`} 
                    placeholder="98XXXXXXXX" 
                  />
                  {errors.phone && <p className="text-red-500 text-xs mt-1">{errors.phone}</p>}
                </div>
                <div>
                  <label className="block text-lg font-medium text-black mb-2">City</label>
                  <select value={customerInfo.city} onChange={(e) => handleInputChange('city', e.target.value)} className="w-full p-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-red-300 focus:border-transparent">
                    <option value="Kathmandu">Kathmandu</option>
                    <option value="Pokhara">Pokhara</option>
                    <option value="Lalitpur">Lalitpur</option>
                    <option value="Bhaktapur">Bhaktapur</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-lg font-medium text-black mb-2">Delivery Address <span className="text-red-600">*</span></label>
                  <textarea 
                    value={customerInfo.address} 
                    onChange={(e) => { handleInputChange('address', e.target.value); validateField('address', e.target.value, rules as any, customerInfo); }} 
                    className={`w-full p-3 border rounded-lg focus:ring-2 focus:border-transparent ${errors.address ? 'border-red-500 focus:ring-red-500' : 'border-gray-200 focus:ring-red-300'}`} 
                    rows={3} 
                    placeholder="Full delivery address including landmarks" 
                  />
                  {errors.address && <p className="text-red-500 text-xs mt-1">{errors.address}</p>}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-200">
              <h3 className="text-xl font-bold text-black mb-6">Payment Method</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-4">
                {[
                  { id: 'esewa', name: 'eSewa', icon: Smartphone, popular: true },
                  { id: 'khalti', name: 'Khalti', icon: Smartphone, popular: true }
                ].map((method) => (
                  <button
                    key={method.id}
                    onClick={() => setPaymentMethod(method.id as any)}
                    className={`relative p-4 rounded-lg transition-all duration-300 border ${paymentMethod === method.id ? 'bg-green-300 text-white shadow-md' : 'bg-white text-black border-[#dc2626] hover:shadow-md hover:scale-105'}`}
                    type="button"
                  >
                    {method.popular && (<span className="absolute -top-2 left-2 bg-red-600 text-white text-xs px-2 py-1 rounded-md shadow-sm">Popular</span>)}
                    <method.icon className="w-8 h-8 mx-auto mb-2 text-current" />
                    <p className="text-lg font-medium text-center">{method.name}</p>
                  </button>
                ))}
              </div>
              <p className="text-sm text-black mt-4">Your payment information is secure and encrypted.</p>
            </div>

            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.98 }}
              onClick={handlePlaceOrder}
              disabled={Object.keys(errors).some(k => errors[k]) || isPlacingOrder}
              className={`w-full font-bold uppercase tracking-wider text-white transition-all duration-300 text-lg rounded-lg ${Object.keys(errors).some(k => errors[k]) || isPlacingOrder ? 'bg-gray-300 cursor-not-allowed' : 'py-4 bg-gradient-to-r from-red-600 to-red-400 hover:from-red-400 hover:to-red-600'}`}
              style={{ minHeight: 48 }}
            >
              {isPlacingOrder ? 'PLACING ORDER...' : `PLACE ORDER - Rs. ${finalTotal.toLocaleString()}`}
            </motion.button>
          </motion.div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Checkout;
