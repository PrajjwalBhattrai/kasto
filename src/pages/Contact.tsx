import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { MapPin, Phone, Mail, Clock, MessageCircle, Send, Facebook, Instagram, Twitter } from 'lucide-react';
import useFormValidation from '../hooks/useFormValidation';

// Types for settings loaded from server
interface ContactSettings {
  name: string;
  address: string;
  phone: string;
  email: string;
}

interface SocialLink { platform: string; url: string }

interface StoreHours { hours: Array<{ day: string; open: string; close: string }> }

const Contact = () => {
  const API_BASE = (import.meta as any).env?.VITE_API_BASE || (window.location.hostname === 'localhost' ? 'http://localhost:3001' : '');

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: ''
  });
  const { errors, validateField, validateAll, clearField } = useFormValidation();

  const rules = {
    name: (v: string) => (!v || v.trim().length < 2 ? 'Please enter your name' : null),
    email: (v: string) => (!v || !v.includes('@') ? 'Please enter a valid email' : null),
    subject: (v: string) => (!v ? 'Please select a subject' : null),
    message: (v: string) => (!v || v.trim().length < 5 ? 'Message must be at least 5 characters' : null),
  };
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [settings, setSettings] = useState<{ contact?: ContactSettings; socials?: { links: SocialLink[] }; hours?: StoreHours }>({});

  useEffect(() => {
    // load settings (contact, socials, hours) from server
    fetch(`${API_BASE}/api/data/settings`)
      .then(r => r.json())
      .then(d => setSettings(d))
      .catch(() => {} )
  }, []);

  // Fetch CSRF token on mount so mutating requests can include X-CSRF-Token and cookie
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(`${API_BASE}/api/csrf-token`, { credentials: 'include' });
        if (!r.ok) return;
        const j = await r.json().catch(() => ({}));
        if (j && j.csrfToken) {
          try { (window as any).__KASTOKOOL_CSRF = j.csrfToken; } catch (e) {}
        }
      } catch (e) {}
    })();
  }, []);

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const formErrors = validateAll(formData, rules as any);
    if (Object.keys(formErrors).length > 0) return;
    // Here you would integrate with your backend or email service
    const submission = { ...formData, timestamp: new Date().toISOString() };
    // send to server so it is persisted to data/submissions.json
    try {
      const headers: any = { 'Content-Type': 'application/json' };
      try {
        const t = (window as any).__KASTOKOOL_CSRF;
        if (t) headers['X-CSRF-Token'] = t;
      } catch (e) {}
      fetch(`${API_BASE}/api/data/submissions`, { method: 'POST', headers, credentials: 'include', body: JSON.stringify(submission) })
        .then(async (res) => {
          if (!res.ok) {
            const j = await res.json().catch(() => ({}));
            console.warn('Submission failed', j);
          }
          setIsSubmitted(true);
        })
        .catch((err) => {
          console.warn('Submission request failed', err);
          setIsSubmitted(true);
        });
    } catch (e) {
      console.warn('Failed to send submission', e);
      setIsSubmitted(true);
    }
    
    // Reset form after 3 seconds
    setTimeout(() => {
      setIsSubmitted(false);
      setFormData({ name: '', email: '', subject: '', message: '' });
    }, 3000);
  };

  return (
  <div className="min-h-screen bg-stone-50">
      {/* Header */}
  <section className="from-stone-900 via-white to-stone-900 text-white py-20">
        <div className="container mx-auto px-4">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
            className="text-center max-w-4xl mx-auto"
          >
            <h1 className="text-5xl md:text-6xl font-black mb-6">
              GET IN <span className="text-red-600">TOUCH</span>
            </h1>
            <p className="text-xl md:text-2xl text-stone-600 mb-6 font-black">
              We'd love to hear from you. Reach out to us anytime!
            </p>
            <div className="w-20 h-1 bg-red-400 mx-auto" />
          </motion.div>      
          
        </div>
      </section>

      <div className="container mx-auto px-4 py-16">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          {/* Contact Information */}
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8 }}
            className="lg:col-span-1 space-y-8"
          >
            <div>
              <h2 className="text-3xl font-black text-stone-900 mb-6">
                Contact <span className="text-red-600">Info</span>
              </h2>
              <p className="text-stone-600 mb-8 leading-relaxed">
                Have questions about our products, need styling advice, or want to collaborate? 
                We're here to help! Reach out through any of the channels below.
              </p>
            </div>

            {/* Contact Cards */}
            <div className="space-y-6">
              {[
                {
                  icon: MapPin,
                  title: 'Visit Our Store',
                  details: settings.contact ? [settings.contact.address] : ['New Road, Kathmandu', 'Nepal 44600'],
                  color: 'red'
                },
                {
                  icon: Phone,
                  title: 'Call Us',
                  details: settings.contact ? [settings.contact.phone] : ['+977-9800000000', '+977-1-4567890'],
                  color: 'kastokool-electric-blue'
                },
                {
                  icon: Mail,
                  title: 'Email Us',
                  details: settings.contact ? [settings.contact.email] : ['info@kastokool.com', 'support@kastokool.com'],
                  color: 'red'
                },
                {
                  icon: Clock,
                  title: 'Store Hours',
                  details: settings.hours ? settings.hours.hours.map(h => `${h.day}: ${h.open} - ${h.close}`) : ['Mon - Sat: 10 AM - 8 PM', 'Sunday: 11 AM - 6 PM'],
                  color: 'kastokool-electric-blue'
                }
              ].map((contact, index) => (
                <motion.div
                  key={contact.title}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: index * 0.1 }}
                  className="bg-stone-100 rounded-lg p-6 shadow-md hover:shadow-lg transition-shadow group"
                >
                  <div className="flex items-start space-x-4">
                    <div className="w-12 h-12 bg-red-200 text-black rounded-lg flex items-center justify-center group-hover:scale-110 transition-transform">
                      <contact.icon className="w-6 h-6" />
                    </div>
                      <div>
                        <h3 className="font-bold text-stone-900 mb-2">{contact.title}</h3>
                        {contact.details.map((detail, idx) => (
                          // Make store hours slightly bolder for emphasis
                          <p key={idx} className={`text-stone-600 text-sm ${contact.title === 'Store Hours' ? 'font-bold' : ''}`}>{detail}</p>
                          
                        ))}
                      </div>
                  </div>
                </motion.div>
              ))}
            </div>

            
          </motion.div>

          {/* Contact Form */}
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="lg:col-span-2"
          >
            <div className="bg-stone-100 rounded-lg shadow-md p-8">
              <h2 className="text-3xl font-black text-stone-900 mb-6">
                Send Us a <span className="text-red-600">Message</span>
              </h2>
              
              {isSubmitted ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.5 }}
                  className="text-center py-12"
                >
                  <div className="w-16 h-16 bg-red-400 rounded-full flex items-center justify-center mx-auto mb-6">
                    <svg className="w-8 h-8 text-black" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <h3 className="text-2xl font-bold text-stone-900 mb-4">Message Sent!</h3>
                  <p className="text-stone-600">Thank you for reaching out. We'll get back to you soon!</p>
                </motion.div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-medium text-stone-700 mb-2">
                        Your Name *
                      </label>
                            <input
                              type="text"
                              required
                              value={formData.name}
                              onChange={(e) => { handleInputChange('name', e.target.value); validateField('name', e.target.value, rules as any, formData); }}
                              className={`w-full p-3 rounded-lg ${errors.name ? 'border-red-500 focus:ring-red-500' : 'border border-stone-300 focus:ring-2 focus:ring-red-400'} focus:border-transparent transition-colors`}
                              placeholder="Enter your full name"
                            />
                            {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-stone-700 mb-2">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={formData.email}
                        onChange={(e) => { handleInputChange('email', e.target.value); validateField('email', e.target.value, rules as any, formData); }}
                        className={`w-full p-3 rounded-lg ${errors.email ? 'border-red-500 focus:ring-red-500' : 'border border-stone-300 focus:ring-2 focus:ring-red-400'} focus:border-transparent transition-colors`}
                        placeholder="your@email.com"
                      />
                      {errors.email && <p className="text-red-500 text-xs mt-1">{errors.email}</p>}
                    </div>
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-2">
                      Subject *
                    </label>
                    <select
                      required
                      value={formData.subject}
                      onChange={(e) => { handleInputChange('subject', e.target.value); validateField('subject', e.target.value, rules as any, formData); }}
                      className={`w-full p-3 rounded-lg ${errors.subject ? 'border-red-500 focus:ring-red-500' : 'border border-stone-300 focus:ring-2 focus:ring-red-400'} focus:border-transparent transition-colors`}
                    >
                      <option value="">Select a subject</option>
                      <option value="General Inquiry">General Inquiry</option>
                      <option value="Product Question">Product Question</option>
                      <option value="Order Support">Order Support</option>
                      <option value="Collaboration">Collaboration</option>
                      <option value="Feedback">Feedback</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-2">
                      Message *
                    </label>
                    <textarea
                      required
                      rows={6}
                      value={formData.message}
                      onChange={(e) => { handleInputChange('message', e.target.value); validateField('message', e.target.value, rules as any, formData); }}
                      className={`w-full p-3 rounded-lg ${errors.message ? 'border-red-500 focus:ring-red-500' : 'border border-stone-300 focus:ring-2 focus:ring-red-400'} focus:border-transparent transition-colors resize-none`}
                      placeholder="Tell us how we can help you..."
                    />
                    {errors.message && <p className="text-red-500 text-xs mt-1">{errors.message}</p>}
                  </div>
                  
                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    disabled={Object.keys(errors).some(k => errors[k])}
                    className={`w-full py-4 font-bold uppercase tracking-wider transition-all duration-300 flex items-center justify-center ${Object.keys(errors).some(k => errors[k]) ? 'bg-gray-300 text-gray-600 cursor-not-allowed' : 'bg-red-500 text-white hover:bg-red-400 hover:text-black'}`}
                    style={{ minHeight: 48 }}
                  >
                    <Send className="w-5 h-5 mr-2" />
                    Send Message
                  </motion.button>

                  

                  {/* ✅ WhatsApp Button now under Send Message */}
                  <motion.a
                    href="https://wa.me/9779845165447"
                    target="_blank"
                    rel="noopener noreferrer"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.2 }}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    className="mt-6 flex items-center justify-center space-x-3 bg-green-500 text-white p-4 rounded-lg shadow-lg hover:bg-green-300 transition-colors group w-full"
                  >
                    <MessageCircle className="w-6 h-6 group-hover:scale-110 transition-transform" />
                    <span className="font-bold">Chat on WhatsApp</span>
                  </motion.a>

                  {/* ✅ Social Media Below WhatsApp */}
                  <div className="mt-6 text-center">
                    <h3 className="font-bold text-stone-900 mb-4">Follow Us</h3>
                    <div className="flex justify-center space-x-4">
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
                          className={`w-12 h-12 bg-gray-200 rounded-full flex items-center justify-center text-gray-600 ${color} transition-colors`}
                        >
                          <Icon className="w-6 h-6" />
                        </motion.a>
                      ))}
                    </div>
                  </div>

                </form>
              )}
            </div>
          </motion.div>
        </div>
      </div>

      {/* Map Section (Optional - you can replace with actual map integration) */}
  <section className="py-16 bg-stone-100">
        <div className="container mx-auto px-4">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center mb-12"
          >
            <h2 className="text-4xl font-black text-stone-900 mb-4">
              Visit Our <span className="text-red-600">Store</span>
            </h2>
            <p className="text-xl text-stone-600">
              Come experience KastoKool fashion in person
            </p>
          </motion.div>
          
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="bg-stone-200 rounded-lg overflow-hidden h-64 md:h-96"
          >
            {/* Responsive embedded Google Map centered on provided coordinates */}
            <iframe
              src="https://maps.google.com/maps?q=27.7239375,85.3021875&z=17&output=embed"
              className="w-full h-full border-0"
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title="KastoKool Store Location"
            />

            {/* Fallback caption only */}
            <div className="p-4 bg-stone-100 text-center">
              <p className="text-sm text-stone-500 mb-2">Kastokool — this is the location</p>
            </div>
          </motion.div>

          {/* Open in Map button below the interactive map */}
          <div className="mt-6 text-center">
            <motion.a
              href="https://www.google.com/maps/place/kastokool/@27.7239375,85.3021875,790m/data=!3m2!1e3!4b1!4m6!3m5!1s0x39eb19dbdac617ed:0x3d564cd8c9d4ed2c!8m2!3d27.7239375!4d85.3021875!16s%2Fg%2F11xh9bt3_k?entry=ttu&g_ep=EgoyMDI1MDkyNC4wIKXMDSoASAFQAw%3D%3D"
              target="_blank"
              rel="noopener noreferrer"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.98 }}
              className="inline-flex items-center px-5 py-3 bg-red-500 text-white rounded-lg shadow hover:bg-red-600 transition-colors"
              aria-label="Open Kastokool location in Google Maps"
            >
              Open in Map
            </motion.a>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Contact;