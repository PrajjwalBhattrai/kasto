import { useEffect, useState } from 'react';
import API_BASE from '../utils/apiBase';
import { csrfFetch } from '../utils/api';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, User, Lock, Mail } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import useFormValidation from '../hooks/useFormValidation';

const LoginPage = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    confirmPassword: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { errors, validateField, validateAll, clearField } = useFormValidation();
  const rules = {
    name: (v: string) => (!v || v.trim().length < 2 ? 'Full name is required (min 2 chars)' : null),
    email: (v: string) => (!v || !v.includes('@') ? 'Please enter a valid email' : null),
    phone: (v: string) => { const p = String(v || '').replace(/[^0-9]/g, ''); return (!p || p.length !== 10 || !p.startsWith('98')) ? 'Phone must be 10 digits and start with 98' : null; },
    password: (v: string) => (!v || String(v).length < 6 ? 'Password must be at least 6 characters' : null),
    confirmPassword: (v: string, form: any) => (form.password !== v ? 'Passwords do not match' : null),
  };
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/';

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // validate
    if (!isLogin) {
      const formErrors = validateAll(formData, rules as any);
      if (Object.keys(formErrors).length > 0) return;
    } else {
      const formErrors = validateAll({ email: formData.email, password: formData.password }, { email: rules.email, password: rules.password } as any);
      if (Object.keys(formErrors).length > 0) return;
    }

    setLoading(true);
    const fetchCsrfToken = async () => {
      try {
        // Try explicit API base first (useful for local dev or when VITE_API_BASE set)
        const targetUrls = [] as string[];
        if (API_BASE && API_BASE.length) targetUrls.push(`${API_BASE}/api/csrf-token`);
        // always try relative path as fallback (Netlify proxy)
        targetUrls.push(`/api/csrf-token`);

        for (const url of targetUrls) {
          try {
            const tRes = await fetch(url, { credentials: 'include' });
            const ct = (tRes.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('application/json')) {
              const tjson = await tRes.json();
              return tjson?.csrfToken;
            }
            // if HTML returned, capture snippet for debugging and continue to next fallback
            const txt = await tRes.text();
            const snippet = txt ? txt.slice(0, 400).replace(/\s+/g, ' ') : '';
            console.warn(`CSRF fetch to ${url} returned non-JSON (${tRes.status}). Snippet: ${snippet}`);
            continue;
          } catch (e) {
            console.warn('Failed to fetch CSRF token from', url, e);
            continue;
          }
        }
        return null;
      } catch (e) {
        return null;
      }
    };

    try {
      const csrf = await fetchCsrfToken();
      if (isLogin) {
        const res = await csrfFetch(`${API_BASE}/api/login`, { method: 'POST', body: JSON.stringify({ email: formData.email, password: formData.password }) }, csrf);
        const contentType = res.headers.get('content-type') || '';
        let json: any = null;
        if (contentType.includes('application/json')) json = await res.json();
        else {
          const txt = await res.text();
          const snippet = txt.slice(0, 300);
          throw new Error(`${res.status} ${res.statusText} - expected JSON but received: ${snippet}`);
        }
        if (!res.ok) throw new Error(json?.error || 'Login failed');
        localStorage.setItem('user', JSON.stringify(json.user));
        if (json.token) localStorage.setItem('token', json.token);
        navigate(redirectTo);
      } else {
        const res = await csrfFetch(`${API_BASE}/api/signup`, { method: 'POST', body: JSON.stringify({ name: formData.name, email: formData.email, password: formData.password, phone: formData.phone }) }, csrf);
        const contentType = res.headers.get('content-type') || '';
        let json: any = null;
        if (contentType.includes('application/json')) json = await res.json();
        else {
          const txt = await res.text();
          const snippet = txt.slice(0, 300);
          throw new Error(`${res.status} ${res.statusText} - expected JSON but received: ${snippet}`);
        }
        if (!res.ok) throw new Error(json?.error || 'Signup failed');
        localStorage.setItem('user', JSON.stringify(json.user));
        if (json.token) localStorage.setItem('token', json.token);
        navigate(redirectTo);
      }
    } catch (err: any) {
      setError(err?.message || 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex items-center justify-center px-4">
  {/* Background Pattern */}
  <div className="absolute inset-0 bg-gradient-to-r from-red-500/5 via-transparent to-green-400/5" />
      
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
        className="relative w-full max-w-md"
      >
        {/* Logo/Brand */}
        <div className="text-center mb-8">
          <Link to="/" className="inline-block">
              <motion.h1
              whileHover={{ scale: 1.05 }}
              className="text-4xl font-black text-black mb-2"
            >
              KASTO<span className="text-red-500">KOOL</span>
            </motion.h1>
          </Link>
          <p className="text-gray-700 text-sm">
            {isLogin ? 'Welcome back to' : 'Join'} the coolest fashion community
          </p>
          <div className="w-16 h-1 bg-red-500 mx-auto mt-3 opacity-90 rounded" />
        </div>

        {/* Form Container */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="bg-white rounded-xl p-8 shadow-2xl border border-gray-200"
        >
            {error && (
              <div className="mb-4 text-sm text-red-600 bg-red-50 p-3 rounded">{error}</div>
            )}
          {/* Toggle Buttons */}
            <div className="flex mb-8 bg-gray-100 rounded-lg p-1">
            <button
              onClick={() => setIsLogin(true)}
              className={`flex-1 py-2 text-sm font-bold uppercase tracking-wider rounded-md transition-all duration-300 ${
                isLogin
                    ? 'bg-red-500 text-white'
                    : 'text-gray-700 hover:text-red-500'
              }`}
            >
              Login
            </button>
            <button
              onClick={() => setIsLogin(false)}
              className={`flex-1 py-2 text-sm font-bold uppercase tracking-wider rounded-md transition-all duration-300 ${
                !isLogin
                    ? 'bg-red-500 text-white'
                    : 'text-gray-700 hover:text-red-500'
              }`}
            >
              Register
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Name Field (Register only) */}
            {!isLogin && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
              >
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Full Name
                    </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                  <input
                    type="text"
                    required={!isLogin}
                    value={formData.name}
                    onChange={(e) => { handleInputChange('name', e.target.value); validateField('name', e.target.value, rules as any, formData); }}
                      className={`w-full pl-12 pr-4 py-3 bg-gray-50 rounded-lg text-gray-700 placeholder-gray-400 focus:ring-2 focus:border-transparent ${errors.name ? 'border-red-500 focus:ring-red-500' : 'border-gray-200 focus:ring-red-300'}`} 
                    placeholder="Enter your full name"
                  />
                  {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
                </div>
              </motion.div>
            )}

            {/* Email Field */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => { handleInputChange('email', e.target.value); validateField('email', e.target.value, rules as any, formData); }}
                    className={`w-full pl-12 pr-4 py-3 bg-gray-50 rounded-lg text-gray-700 placeholder-gray-400 focus:ring-2 focus:border-transparent ${errors.email ? 'border-red-500 focus:ring-red-500' : 'border-gray-200 focus:ring-red-300'}`}
                  placeholder="your@email.com"
                />
                {errors.email && <p className="text-red-500 text-xs mt-1">{errors.email}</p>}
              </div>
            </div>

            {/* Phone (Register only) - moved below Email */}
            {!isLogin && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
              >
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Mobile Number
                </label>
                <div className="relative">
                  <input
                    type="tel"
                    required={!isLogin}
                    value={formData.phone}
                    onChange={(e) => { handleInputChange('phone', e.target.value); validateField('phone', e.target.value, rules as any, formData); }}
                      className={`w-full pl-4 pr-4 py-3 bg-gray-50 rounded-lg text-gray-700 placeholder-gray-400 focus:ring-2 focus:border-transparent ${errors.phone ? 'border-red-500 focus:ring-red-500' : 'border-gray-200 focus:ring-red-300'}`}
                      placeholder="9800000000"
                  />
                  {errors.phone && <p className="text-red-500 text-xs mt-1">{errors.phone}</p>}
                </div>
              </motion.div>
            )}

            {/* Password Field */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={formData.password}
                  onChange={(e) => { handleInputChange('password', e.target.value); validateField('password', e.target.value, rules as any, formData); }}
                    className={`w-full pl-12 pr-12 py-3 bg-gray-50 rounded-lg text-gray-700 placeholder-gray-400 focus:ring-2 focus:border-transparent ${errors.password ? 'border-red-500 focus:ring-red-500' : 'border-gray-200 focus:ring-red-300'}`}
                  placeholder="Enter your password"
                />
                {errors.password && <p className="text-red-500 text-xs mt-1">{errors.password}</p>}
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-700 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* Confirm Password (Register only) */}
            {!isLogin && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
              >
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required={!isLogin}
                    value={formData.confirmPassword}
                    onChange={(e) => { handleInputChange('confirmPassword', e.target.value); validateField('confirmPassword', e.target.value, rules as any, formData); }}
                        className={`w-full pl-12 pr-4 py-3 bg-gray-50 rounded-lg text-gray-700 placeholder-gray-400 focus:ring-2 focus:border-transparent ${errors.confirmPassword ? 'border-red-500 focus:ring-red-500' : 'border-gray-200 focus:ring-red-300'}`}
                      placeholder="Confirm your password"
                  />
                    {errors.confirmPassword && <p className="text-red-500 text-xs mt-1">{errors.confirmPassword}</p>}
                </div>
              </motion.div>
            )}

            {/* Forgot Password (Login only) */}
            {isLogin && (
              <div className="text-right">
                <button
                  type="button"
                  className="text-sm text-gray-700 hover:text-red-500 transition-colors"
                  onClick={() => { /* TODO: open forgot password modal */ }}
                >
                  Forgot Password?
                </button>
              </div>
            )}

            {/* Submit Button */}
            <motion.button
              type="submit"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              disabled={Object.keys(errors).some(k => errors[k])}
              className={`w-full py-3 font-bold uppercase tracking-wider transition-all duration-300 ${Object.keys(errors).some(k => errors[k]) ? 'bg-gray-300 text-gray-600 cursor-not-allowed' : 'bg-red-500 text-white hover:bg-red-600'}`}
            >
              {loading ? (isLogin ? 'Signing in...' : 'Creating account...') : (isLogin ? 'Sign In' : 'Create Account')}
            </motion.button>

            {/* Terms (Register only) */}
            {!isLogin && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3, delay: 0.2 }}
                className="text-xs text-gray-600 text-center"
              >
                By creating an account, you agree to our{' '}
                <button type="button" className="text-red-500 hover:underline" onClick={() => { /* TODO: open Terms */ }}>Terms of Service</button>{' '}
                and{' '}
                <button type="button" className="text-red-500 hover:underline" onClick={() => { /* TODO: open Privacy */ }}>Privacy Policy</button>
              </motion.p>
            )}
          </form>

          {/* Social Login (Optional) */}
          <div className="mt-8 pt-6 border-t border-gray-100">
            <p className="text-center text-gray-600 text-sm mb-4">
              Or continue with
            </p>
            <div className="grid grid-cols-2 gap-4">
              <button className="flex items-center justify-center space-x-2 bg-gray-50 border border-gray-200 rounded-lg py-2 text-gray-700 hover:bg-gray-100 transition-colors">
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                <span className="text-sm">Google</span>
              </button>
              <button className="flex items-center justify-center space-x-2 bg-gray-50 border border-gray-200 rounded-lg py-2 text-gray-700 hover:bg-gray-100 transition-colors">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                </svg>
                <span className="text-sm">Facebook</span>
              </button>
            </div>
          </div>
        </motion.div>

        {/* Back to Shop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          className="text-center mt-6"
        >
          <Link
            to="/shop"
            className="text-gray-700 hover:text-red-500 transition-colors text-sm"
          >
            ← Back to Shopping
          </Link>
        </motion.div>
      </motion.div>
    </div>
  );
};

export default LoginPage;
