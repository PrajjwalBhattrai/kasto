import React, { useEffect, useRef } from 'react';
// Resolve local asset URLs at runtime so the bundler includes them and paths are correct
const hoodieImg = new URL('../assets/products/hoodie.jpg', import.meta.url).href;
const tshirtImg = new URL('../assets/products/tshirt.jpg', import.meta.url).href;
const jacketImg = new URL('../assets/products/jacket.jpg', import.meta.url).href;
const heroBg = new URL('../assets/products/hero-bg.jpg', import.meta.url).href;
const brandStoryImg = new URL('../assets/products/brand-story.jpg', import.meta.url).href;
const logoImg = new URL('../assets/products/kastokool-logo.png', import.meta.url).href;
import resolveImagePath from '../utils/resolveImagePath';
import { Link, useNavigate } from 'react-router-dom';
import { useCartStore, toCartProduct } from '../store/cartStore';
import { getFeaturedProducts } from '../data/mockProducts';
import useProducts from '../hooks/useProducts';
import { ArrowRight, Star, Truck, Shield, Headphones } from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const Home: React.FC = () => {
  const addToCart = useCartStore((s) => s.addToCart);

  const navigate = useNavigate();
  const heroRef = useRef<HTMLDivElement>(null);
  const featuresRef = useRef<HTMLDivElement>(null);

  // Subscribe to products so updates from Admin persist immediately
  const products = useProducts();
  // show only products explicitly marked as trending on the Home page
  const featuredProducts = products.filter(p => !!p.trending).slice(0, 6).map(p => ({
    id: p.id,
    name: p.name,
    price: p.price,
  image: resolveImagePath(p.images?.[0] || (p as any).image || hoodieImg),
    category: p.category,
    rating: (p as any).rating || 4.5,
    isNew: p.featured,
    isTrending: !!p.trending,
  }));

  const features = [
    {
      icon: Truck,
      title: 'Home Delivery',
      description: 'All over Nepal',
    },
    {
      icon: Shield,
      title: 'Quality Guaranteed',
      description: 'Premium materials only',
    },
    {
      icon: Headphones,
      title: '24/7 Support',
      description: 'WhatsApp assistance',
    },
  ];

  const gsapRootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!gsapRootRef.current) return;
    const ctx = gsap.context(() => {
      // Hero text animation
      const tl = gsap.timeline();
      tl.fromTo('.hero-title', 
        { y: 100, opacity: 0 },
        { y: 0, opacity: 1, duration: 1, ease: 'power3.out' }
      )
      .fromTo('.hero-subtitle',
        { y: 50, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.8, ease: 'power3.out' },
        '-=0.5'
      )
      .fromTo('.hero-cta',
        { y: 30, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.6, ease: 'power3.out' },
        '-=0.3'
      );

      // Product cards animation (guarded by presence of .product-card)
      if (document.querySelector('.product-card')) {
        gsap.fromTo('.product-card',
          { y: 100, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.8,
            stagger: 0.2,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: '.products-section',
              start: 'top 80%',
            }
          }
        );
      }
    }, gsapRootRef.current);

    return () => {
      ctx.revert();
      ScrollTrigger.getAll().forEach(trigger => trigger.kill());
    };
  }, []);

  return (
    <div ref={gsapRootRef} className="pt-20">
      {/* Hero Section */}
      <section ref={heroRef} className="relative min-h-screen flex items-center justify-center overflow-hidden bg-stone-900">
        {/* Background Image with Parallax */}
        <div className="absolute inset-0 z-0">
          <div
            className="w-full h-full bg-cover bg-center bg-no-repeat"
            style={{
              backgroundImage: `linear-gradient(rgba(28,25,23,0.7),rgba(28,25,23,0.7)), url(${heroBg})`
            }}
          />
        </div>

        {/* Hero Content */}
        <div className="relative z-10 text-center max-w-2xl mx-auto px-6 flex flex-col items-center">
          <img
            src={logoImg}
            alt="KastoKool Logo"
            className="w-28 h-28 md:w-36 md:h-36 rounded-full object-cover shadow-lg mb-6 border-4 border-white/80"
            onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/assets/kastokool-logo.png'; }}
          />
          <h1 className="hero-title text-5xl md:text-7xl font-extrabold leading-tight mb-4 text-white drop-shadow-lg tracking-tight">
            <span className="text-red-600">Kasto</span>Kool
          </h1>
          <p className="hero-subtitle text-2xl md:text-3xl font-light text-emerald-400 mb-4 tracking-wide">
            Be cool, Be you.
          </p>
          <p className="text-lg md:text-xl text-white/90 mb-8 max-w-xl mx-auto leading-relaxed">
            Premium quality at affordable rates. Discover Nepal's most trendy and fashion-forward clothing collection.
          </p>
          <div className="hero-cta flex flex-col sm:flex-row gap-4 justify-center items-center">
            <Link to="/shop" className="px-8 py-4 text-lg font-semibold rounded-full bg-red-500 hover:bg-red-600 text-white shadow-lg transition-all flex items-center gap-2">
              Shop Now
              <ArrowRight size={20} />
            </Link>
            <Link to="/about" className="px-8 py-4 text-lg font-semibold rounded-full bg-white/20 text-white border border-white/30 hover:bg-white/30 transition-all">
              Our Story
            </Link>
          </div>
        </div>

        {/* Scroll Indicator */}
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 animate-bounce">
          <div className="w-6 h-10 border-2 border-white/50 rounded-full flex justify-center">
            <div className="w-1 h-3 bg-white/70 rounded-full mt-2"></div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section ref={featuresRef} className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {features.map((feature, index) => (
              <div key={feature.title} className="text-center p-6">
                <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4 transform transition-transform hover:scale-110">
                  <feature.icon className="text-red-600" size={30} />
                </div>
                <h3 className="text-xl font-semibold text-stone-900 mb-2">{feature.title}</h3>
                <p className="text-stone-600">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Products */}
      <section className="products-section py-20 bg-stone-50">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-bold text-stone-900 mb-4">
              Trending Collection
            </h2>
            <p className="text-xl text-stone-600 max-w-2xl mx-auto">
              Discover our most popular pieces that define modern street fashion
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {featuredProducts.map((product, index) => (
              <div
                key={product.id}
                className="product-card group cursor-pointer"
                onClick={() => navigate(`/product/${product.id}`)}
              >
                <div className="bg-white rounded-2xl overflow-hidden shadow-soft group-hover:shadow-medium transition-all duration-300">
                  {/* Product Image */}
                  <div className="relative aspect-square overflow-hidden">
                      <img
                        src={product.image}
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                        onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/assets/placeholder-product.jpg'; }}
                      />
                    {product.isNew && (
                      <div className="absolute top-4 left-4 bg-red-500 text-white px-3 py-1 rounded-full text-sm font-medium">
                        New
                      </div>
                    )}
                    {product.isTrending && (
                      <div className="absolute top-4 right-4 bg-kastokool-electric-blue text-white px-3 py-1 rounded-full text-sm font-medium">
                        Trending
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-300" />
                  </div>

                  {/* Product Info */}
                  <div className="p-6">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm text-stone-500 uppercase tracking-wide">
                        {product.category}
                      </span>
                      <div className="flex items-center space-x-1">
                        <Star className="text-yellow-400 fill-current" size={14} />
                        <span className="text-sm text-stone-600">{product.rating}</span>
                      </div>
                    </div>
                    
                    <h3 className="text-xl font-semibold text-stone-900 mb-3 group-hover:text-red-600 transition-colors">
                      {product.name}
                    </h3>

                    <div className="flex items-center justify-between">
                      <span className="text-2xl font-bold text-stone-900">
                        NPR {product.price.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="text-center mt-12">
            <Link to="/shop" className="btn btn-secondary px-8 py-3 text-lg">
              View All Products
              <ArrowRight className="ml-2" size={20} />
            </Link>
          </div>
        </div>
      </section>

      {/* Brand Story Preview */}
      <section className="py-20 bg-stone-900 text-white">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <h2 className="text-4xl md:text-5xl font-bold mb-6">
                Made in Nepal, <br />
                <span className="text-red-400">Loved Worldwide</span>
              </h2>
              <p className="text-xl text-stone-300 mb-8 leading-relaxed">
                Every piece tells a story of craftsmanship, quality, and the vibrant spirit of Nepal. 
                We're not just creating clothes - we're building a movement of style and authenticity.
              </p>
              <Link to="/about" className="px-6 py-3 bg-red-400 hover:bg-red-500 hover:text-red-600 text-white rounded-md inline-block font-medium">
                Learn Our Story
              </Link>
            </div>

            <div className="relative">
              <div className="aspect-square rounded-2xl overflow-hidden">
                <img
                  src={brandStoryImg}
                  alt="KastoKool craftsmanship"
                  className="w-full h-full object-cover"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/assets/placeholder-product.jpg'; }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Home;