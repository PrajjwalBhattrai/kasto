
import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
// removed framer-motion AnimatePresence usage to avoid mount/entrance animations that replay on state changes
import Header from './components/Header';
import Footer from './components/Footer';
import Home from './pages/Home';
import Shop from './pages/Shop';
import ProductDetail from './pages/ProductDetail';
import About from './pages/About';
import Contact from './pages/Contact';
import Login from './pages/Login';
import AdminPage from './pages/AdminPage';
import Dashboard from './pages/Dashboard';
import Cart from './components/Cart';
import Checkout from './pages/Checkout';


// Store
import { useCartStore } from './store/cartStore';
import { getToken, isAdmin as checkIsAdmin, isTokenExpired, logout as performLogout, ensureValidToken, scheduleLogoutAt, clearScheduledLogout } from './utils/auth';

type RequireAuthProps = { children: React.ReactNode };
function RequireAuth({ children }: RequireAuthProps) {
  const user = localStorage.getItem('user');
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: RequireAuthProps) {
  try {
    const jwtToken = getToken();
    if (!jwtToken || isTokenExpired(jwtToken)) {
      performLogout();
      return <Navigate to="/login" replace />;
    }
    if (checkIsAdmin()) return <>{children}</>;
  } catch (e) {
    // swallow errors; fallback redirect below
  }
  return <Navigate to="/login" replace />;
}

function AppContent() {
  const location = useLocation();
  const isCartOpen = useCartStore((s) => s.isCartOpen);

  useEffect(() => {
    (async () => {
      try {
        const t = await ensureValidToken();
        if (t) scheduleLogoutAt(t);
      } catch (e) {}
    })();
    return () => { clearScheduledLogout(); };
  }, []);

  const hideHeader = location.pathname.startsWith('/login') || location.pathname.startsWith('/admin') || location.pathname.startsWith('/dashboard');

  return (
    <div className="min-h-screen bg-stone-50">
      {!hideHeader && <Header />}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/shop" element={<Shop />} />
        <Route path="/product/:id" element={<ProductDetail />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/login" element={<Login />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
        <Route path="/admin" element={<RequireAdmin><AdminPage /></RequireAdmin>} />
        <Route path="*" element={<div className="py-24 text-center text-stone-500">404 - Not Found</div>} />
      </Routes>
      <Footer />
      {isCartOpen && <Cart />}
    </div>
  );
}

function App() {
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-stone-200 border-t-stone-900 rounded-full mx-auto mb-4 animate-spin"></div>
          <h2 className="text-2xl font-bold text-stone-900 mb-2">KastoKool</h2>
          <p className="text-stone-600">Be cool, Be you.</p>
        </div>
      </div>
    );
  }

  const base = (import.meta as any).env?.BASE_URL || '/';
  return (
    <Router basename={base}>
      <AppContent />
    </Router>
  );
}

export default App;