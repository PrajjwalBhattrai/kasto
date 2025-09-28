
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
function RequireAuth(props: RequireAuthProps) {
  const user = localStorage.getItem('user');
  if (!user) return <Navigate to="/login" replace />;
  return <>{props.children}</>;
}

function RequireAdmin(props: RequireAuthProps) {
  // allowed if kastokool_admin_token present OR JWT token with role=admin
  try {
    const jwtToken = getToken();
    if (isTokenExpired(jwtToken)) {
      performLogout();
      return <Navigate to="/login" replace />;
    }
    if (checkIsAdmin()) return <>{props.children}</>;
  } catch (e) {}
  return <Navigate to="/login" replace />;
}

function App() {
  const [isLoading, setIsLoading] = useState(true);
  const isCartOpen = useCartStore((s) => s.isCartOpen);

  useEffect(() => {
    // Simulate initial loading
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

    const AppContent = () => {
      const location = useLocation();
      useEffect(() => {
        // try to ensure token is valid on mount (refresh if needed), then schedule logout at expiry
        (async () => {
          try {
            const t = await ensureValidToken();
            if (t) {
              scheduleLogoutAt(t);
            }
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
          </Routes>
          <Footer />
          {/* Cart Sidebar */}
          {isCartOpen && <Cart />}
        </div>
      );
    };

    // Vite exposes the base public path via import.meta.env.BASE_URL
    // Use it as BrowserRouter basename so routes resolve correctly when the app
    // is served from a subpath (e.g., example.com/app/)
    const base = (import.meta as any).env?.BASE_URL || '/';
    return (
      <Router basename={base} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AppContent />
      </Router>
    );
// (Removed duplicate code and fixed JSX errors)
}

export default App;