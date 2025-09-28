import React, { useState, useEffect } from 'react';
// Use public folder logo path
import { Link, useLocation } from 'react-router-dom';
// removed framer-motion usage in header to prevent re-entrance animations on state changes
import { ShoppingBag, Menu, X, Search } from 'lucide-react';
import resolveImagePath from '../utils/resolveImagePath';
import { useCartStore } from '../store/cartStore';
import { getToken, getAdminToken, isAdmin as checkIsAdmin, isTokenExpired, logout as performLogout } from '../utils/auth';

const Header: React.FC = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const location = useLocation();
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem('user');
    if (stored) setUser(JSON.parse(stored));
    // determine admin status from either admin token or decoded JWT token
    const jwtToken = getToken();
    const adminToken = getAdminToken();
    setIsAdmin(checkIsAdmin());
    // If token expired, auto logout
    if (jwtToken && isTokenExpired(jwtToken)) {
      performLogout();
    }
  }, []);

  const handleLogout = () => {
  performLogout();
  };
  // subscribe to the computed total so the header updates when items change
  const totalItems = useCartStore((s) => s.items.reduce((acc, it) => acc + it.quantity, 0));
  const toggleCart = useCartStore((s) => s.toggleCart);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navItems = [
    { name: 'Home', path: '/' },
    { name: 'Shop', path: '/shop' },
    { name: 'About', path: '/about' },
    { name: 'Contact', path: '/contact' },
  ];

  return (
  <header className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-300 ${isScrolled ? 'bg-white/95 backdrop-blur-sm shadow-soft' : 'bg-transparent'}`}>
      <div className="max-w-7xl mx-auto px-6 py-4">
        <div className="flex items-center justify-between">
          {/* Logo */}
          <Link to="/" className="flex items-center space-x-3">
            <div className="flex items-center space-x-2">
              <img
                src={new URL('../assets/kastokool-logo.png', import.meta.url).href}
                alt="KastoKool Logo"
                className="w-10 h-10 rounded-full object-cover"
                onError={(e) => { (e.currentTarget as HTMLImageElement).src = resolveImagePath(undefined); }}
              />

              <h1 className="hero-title text-4xl md:text-4xl font-extrabold leading-tight mb-4 text-black drop-shadow-lg tracking-tight">
                <span className="text-red-600">Kasto</span>Kool
              </h1>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center space-x-8">
            {navItems.map((item) => (
              <Link
                key={item.name}
                to={item.path}
                className={`relative text-sm font-medium transition-colors duration-200 ${
                  location.pathname === item.path
                    ? 'text-stone-900'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {item.name}
                {location.pathname === item.path && (
                  <div className="absolute -bottom-1 left-0 right-0 h-0.5 bg-emerald-500" />
                )}
              </Link>
            ))}
          </nav>

          {/* Desktop Actions */}
          <div className="hidden md:flex items-center space-x-4">
            <button className="p-2 text-stone-600 hover:text-stone-900 transition-colors">
              <Search size={20} />
            </button>
            {user ? (
              <>
                <Link
                  to="/dashboard"
                  className="text-sm font-medium text-emerald-700 hover:text-emerald-800 transition-colors"
                  style={{ textDecoration: 'none' }}
                >
                  Hi, {user.name}
                </Link>
                {isAdmin && (
                  <Link to="/admin" className="ml-4 text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors">Admin</Link>
                )}
                <button onClick={handleLogout} className="ml-3 text-sm font-medium text-red-500 hover:text-red-700 transition-colors">Logout</button>
              </>
            ) : (
              <>
                <Link to="/login" className="text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors">Login</Link>
                <Link to="/login" className="text-sm font-medium text-emerald-600 hover:text-emerald-800 transition-colors">Sign Up</Link>
              </>
            )}
            <button
              onClick={toggleCart}
              className="relative p-2 text-stone-600 hover:text-stone-900 transition-colors"
              type="button"
            >
              <ShoppingBag size={20} />
              {totalItems > 0 && (
                <span className="absolute -top-1 -right-1 bg-emerald-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">
                  {totalItems}
                </span>
              )}
            </button>
          </div>

          {/* Mobile Menu Button */}
          <button onClick={() => setIsMenuOpen(!isMenuOpen)} className="md:hidden p-2 text-stone-600 hover:text-stone-900 transition-colors">
            {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>

        {/* Mobile Menu */}
        {isMenuOpen && (
            <div className="md:hidden mt-4 pb-4 border-t border-stone-200">
              <nav className="flex flex-col space-y-4 pt-4">
                {navItems.map((item, index) => (
                  <div key={item.name}>
                    <Link
                      to={item.path}
                      onClick={() => setIsMenuOpen(false)}
                      className={`block text-lg font-medium transition-colors ${
                        location.pathname === item.path
                          ? 'text-stone-900'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {item.name}
                    </Link>
                  </div>
                ))}
                
                <div className="flex items-center space-x-4 pt-4">
                  <button className="p-2 text-stone-600 hover:text-stone-900 transition-colors">
                    <Search size={20} />
                  </button>
                  {user ? (
                    <>
                      <Link
                        to="/dashboard"
                        className="text-sm font-medium text-emerald-700 hover:text-emerald-800 transition-colors"
                        style={{ textDecoration: 'none' }}
                      >
                        Hi, {user.name}
                      </Link>
                      <Link to="/admin" className="ml-4 text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors">Admin</Link>
                      <button onClick={handleLogout} className="ml-3 text-sm font-medium text-red-500 hover:text-red-700 transition-colors">Logout</button>
                    </>
                  ) : (
                    <>
                      <Link to="/login" className="text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors">Login</Link>
                      <Link to="/login" className="text-sm font-medium text-emerald-600 hover:text-emerald-800 transition-colors">Sign Up</Link>
                    </>
                  )}
                  <button
                    onClick={() => {
                      toggleCart();
                      setIsMenuOpen(false);
                    }}
                    className="relative p-2 text-stone-600 hover:text-stone-900 transition-colors"
                  >
                    <ShoppingBag size={20} />
                    {totalItems > 0 && (
                      <span className="absolute -top-1 -right-1 bg-emerald-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">
                        {totalItems}
                      </span>
                    )}
                  </button>
                </div>
              </nav>
            </div>
          )}
      </div>
  </header>
  );
};

export default Header;