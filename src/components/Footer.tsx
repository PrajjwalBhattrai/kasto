import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Instagram, Facebook, Twitter, MessageCircle, Mail, Phone, MapPin } from 'lucide-react';
import resolveImagePath from '../utils/resolveImagePath';
// Import payment logos from source assets so the bundler includes them
// Use runtime-resolved URLs so Vite includes these assets and TypeScript doesn't need explicit module resolution
const esewaLogo = new URL('../assets/products/esewa.png', import.meta.url).href;
const khaltiLogo = new URL('../assets/products/khalti.png', import.meta.url).href;

const Footer: React.FC = () => {
  const socialLinks = [
    { icon: Instagram, href: 'https://www.instagram.com/kastokool/', label: 'Instagram' },
    { icon: Facebook, href: '#', label: 'Facebook' },
    { icon: Twitter, href: '#', label: 'Twitter' },
    { icon: MessageCircle, href: '#', label: 'WhatsApp' },
  ];

  const quickLinks = [
    { name: 'About Us', href: '/about' },
    { name: 'Shop', href: '/shop' },
    { name: 'Contact', href: '/contact' },
    { name: 'Size Guide', href: '#' },
    { name: 'Shipping Info', href: '#' },
    { name: 'Returns', href: '#' },
  ];

  const categories = [
    { name: 'T-Shirts', href: '/shop?category=tshirts' },
    { name: 'Hoodies', href: '/shop?category=hoodies' },
    { name: 'Jackets', href: '/shop?category=jackets' },
    { name: 'Accessories', href: '/shop?category=accessories' },
  ];

  return (
    <footer className="bg-white text-gray-700">
      <div className="max-w-7xl mx-auto px-6 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          {/* Brand Section */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="space-y-4"
          >
            <div className="flex items-center space-x-3">
              <img 
                src={new URL('../assets/products/kastokool-logo.png', import.meta.url).href} 
                alt="KastoKool Logo" 
                className="w-12 h-12 rounded-full object-cover"
                onError={(e) => { (e.currentTarget as HTMLImageElement).src = resolveImagePath(undefined); }}
              />
              <h3 className="hero-title font-extrabold leading-tight mb-4 text-gray-900 drop-shadow-sm tracking-tight">
            <span className="text-red-600">Kasto</span>Kool
          </h3>
            </div>
            <p className="text-gray-600 leading-relaxed">
              Be cool, Be you. Premium quality at affordable rates. Nepal's most trendy and fashion-forward clothing brand.
            </p>
            
            {/* ✅ Social Media Block (Follow Us) */}
            <div className="mt-6 text-center md:text-left">
              <h3 className="font-bold text-white mb-4">Follow Us</h3>
              <div className="flex justify-start space-x-4">
                {[
                  { Icon: Facebook, href: 'https://facebook.com/kastokool', color: 'hover:text-blue-600' },
                  { Icon: Instagram, href: 'https://instagram.com/kastokool', color: 'hover:text-pink-600' },
                  { Icon: Twitter, href: 'https://twitter.com/kastokool', color: 'hover:text-blue-400' }
                ].map(({ Icon, href, color }, index) => (
                  <motion.a
                    key={href}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    initial={{ opacity: 0, scale: 0 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, delay: 0.6 + index * 0.1 }}
                    whileHover={{ scale: 1.2, y: -2 }}
                    className={`w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center text-gray-700 ${color} transition-colors`}
                  >
                    <Icon className="w-6 h-6" />
                  </motion.a>
                ))}
              </div>
            </div>
          </motion.div>

          {/* Quick Links */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
          >
            <h4 className="text-lg font-semibold text-gray-900 mb-4">Quick Links</h4>
            <ul className="space-y-2">
              {quickLinks.map((link) => (
                <li key={link.name}>
                  <Link
                    to={link.href}
                    className="hover:text-red-400 transition-colors duration-200"
                  >
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Categories */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2 }}
          >
            <h4 className="text-lg font-semibold text-gray-900 mb-4">Categories</h4>
            <ul className="space-y-2">
              {categories.map((category) => (
                <li key={category.name}>
                  <Link
                    to={category.href}
                    className="hover:text-red-400 transition-colors duration-200"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Contact Info */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.3 }}
          >
            <h4 className="text-lg font-semibold text-gray-900 mb-4">Contact</h4>
            <div className="space-y-3">
              <div className="flex items-center space-x-3">
                <MapPin size={16} className="text-red-400" />
                <span className="text-sm text-gray-700">Kathmandu, Nepal</span>
              </div>
              <div className="flex items-center space-x-3">
                <Phone size={16} className="text-red-400" />
                <span className="text-sm text-gray-700">+977-98XXXXXXXX</span>
              </div>
              <div className="flex items-center space-x-3">
                <Mail size={16} className="text-red-400" />
                <span className="text-sm text-gray-700">info@kastokool.com</span>
              </div>
              <div className="flex items-center space-x-3">
                <MessageCircle size={16} className="text-red-400" />
                <span className="text-sm text-gray-700">WhatsApp Support</span>
              </div>
            </div>

            {/* Newsletter */}
            <div className="mt-6 w-full max-w-md">
              <h5 className="text-gray-900 font-medium mb-2">Stay Updated</h5>
              
            </div>
          </motion.div>
        </div>

        {/* Payment Methods */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mt-12 pt-8 border-t border-stone-800"
        >
          <div className="flex flex-col md:flex-row justify-between items-center space-y-4 md:space-y-0">
            <div>
              <h5 className="text-white font-medium mb-2">Payment Methods</h5>
              <div className="flex space-x-4 items-center">
                <img src={esewaLogo} alt="eSewa" className="h-8 w-auto bg-white rounded p-1" onError={(e) => { (e.currentTarget as HTMLImageElement).src = resolveImagePath(undefined); }} />
                <img src={khaltiLogo} alt="Khalti" className="h-8 w-auto bg-white rounded p-1" onError={(e) => { (e.currentTarget as HTMLImageElement).src = resolveImagePath(undefined); }} />
              </div>
            </div>
            
            <div className="text-center">
              <p className="text-gray-600 text-sm">
                © 2024 KastoKool. All rights reserved.
              </p>
              <p className="text-gray-500 text-xs mt-1">
                Made with ❤️ in Nepal
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    </footer>
  );
};

export default Footer;