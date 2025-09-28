import { motion } from 'framer-motion';
import { Heart, Users, Award, Truck } from 'lucide-react';
import resolveImagePath from '../utils/resolveImagePath';
import { Link } from 'react-router-dom';

const About: React.FC = () => {
  return (
    <div className="min-h-screen bg-white flex flex-col">
  {/* Hero Section */}
  <section className="text-gray-800 py-20">
        <div className="container mx-auto px-4">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
            className="text-center max-w-4xl mx-auto"
          >
            <h1 className="text-5xl md:text-6xl font-black mb-6">
              ABOUT <span className="text-red-500">KASTOKOOL</span>
            </h1>
            <p className="text-xl md:text-2xl text-gray-600 mb-8 font-light">
              Be cool, Be you. Premium quality at affordable rates.
            </p>
            <div className="w-20 h-1 bg-red-500 mx-auto" />
          </motion.div>
        </div>
      </section>

      {/* Our Story */}
      <section className="py-20">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, x: -30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
            >
              <h2 className="text-4xl font-black text-gray-800 mb-6">
                Our <span className="text-red-500">Story</span>
              </h2>
              <div className="space-y-4 text-gray-700 leading-relaxed bg-gray-50 p-6 rounded-lg border border-gray-200 shadow-lg">
                <p>
                  KastoKool was born from a simple belief: everyone deserves to express their unique style 
                  without breaking the bank. Founded in the heart of Nepal, we started as a small team 
                  passionate about bringing premium fashion to the streets of Kathmandu and beyond.
                </p>
                <p>
                  What began as a vision to make high-quality streetwear accessible has grown into Nepal's 
                  most trusted fashion brand. We combine international design trends with local craftsmanship 
                  to create pieces that speak to the modern Nepalese youth.
                </p>
                <p>
                  Today, KastoKool represents more than just clothing - we're a movement that celebrates 
                  individuality, creativity, and the courage to be yourself in a world that often asks 
                  you to conform.
                </p>
              </div>
            </motion.div>
            
              <motion.div
              initial={{ opacity: 0, x: 30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8, delay: 0.2 }}
              className="relative"
            >
              <div className="absolute -inset-4 bg-gradient-to-r from-red-500 via-red-300 to-red-500 rounded-lg blur opacity-12" />
              <img
                src={resolveImagePath('/assets/products/brand-story.jpg')}
                alt="KastoKool Story"
                className="relative w-full h-96 object-cover rounded-lg shadow-2xl border border-gray-200"
              />
            </motion.div>
          </div>
        </div>
      </section>

      {/* Values */}
      <section className="py-20 bg-transparent">
        <div className="container mx-auto px-4">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center mb-16"
          >
            <h2 className="text-4xl md:text-5xl font-black text-gray-800 mb-6">
              Our <span className="text-red-500">Values</span>
            </h2>
            <p className="text-xl text-gray-600 max-w-3xl mx-auto">
              These core principles guide everything we do at KastoKool
            </p>
            <div className="w-20 h-1 bg-red-500 mx-auto mt-6" />
          </motion.div>
          
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {[
              {
                icon: Heart,
                title: 'Passion First',
                description: 'We put our heart into every design, ensuring each piece reflects our love for fashion and creativity.'
              },
              {
                icon: Users,
                title: 'Community Focused',
                description: 'Building a community where everyone feels welcome to express their authentic self through fashion.'
              },
              {
                icon: Award,
                title: 'Quality Excellence',
                description: 'Premium materials and meticulous craftsmanship in every product, because you deserve the best.'
              },
              {
                icon: Truck,
                title: 'Accessibility',
                description: 'Making high-quality fashion accessible and affordable for everyone across Nepal and beyond.'
              }
            ].map((value, index) => (
              <motion.div
                key={value.title}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: index * 0.1 }}
                className="bg-gray-50 rounded-lg p-8 shadow-lg hover:shadow-2xl transition-shadow group border border-gray-200"
              >
                  <div className="w-16 h-16 bg-red-500 text-white rounded-full flex items-center justify-center mx-auto mb-6 group-hover:scale-110 transition-transform">
                  <value.icon className="w-8 h-8" />
                </div>
                  <h3 className="text-xl font-bold text-gray-800 mb-4 text-center">
                  {value.title}
                </h3>
                    <p className="text-gray-700 text-center leading-relaxed">
                  {value.description}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Mission Statement */}
      <section className="py-20 bg-gray-900 text-white">
        <div className="container mx-auto px-4">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center max-w-4xl mx-auto"
          >
            <h2 className="text-4xl md:text-5xl font-black mb-8">
              Our <span className="text-red-500">Mission</span>
            </h2>
            <blockquote className="text-2xl md:text-3xl font-light italic text-white/80 mb-8 leading-relaxed">
              "To empower every individual to express their unique identity through premium, 
              accessible fashion that doesn't compromise on quality or style."
            </blockquote>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-12">
              <div className="text-center">
                <div className="text-4xl font-black text-red-500 mb-2">50K+</div>
                    <div className="text-white/80">Happy Customers</div>
              </div>
              <div className="text-center">
                  <div className="text-4xl font-black text-red-500 mb-2">200+</div>
                  <div className="text-white/80">Unique Designs</div>
              </div>
              <div className="text-center">
                  <div className="text-4xl font-black text-red-500 mb-2">5+</div>
                  <div className="text-white/80">Years of Excellence</div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Team */}
      <section className="py-20 bg-transparent">
        <div className="container mx-auto px-4">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center mb-16"
          >
            <h2 className="text-4xl md:text-5xl font-black text-gray-800 mb-6">
              Meet Our <span className="text-red-500">Team</span>
            </h2>
            <p className="text-xl text-gray-600 max-w-3xl mx-auto">
              The passionate individuals behind KastoKool's success
            </p>
            <div className="w-20 h-1 bg-red-400 mx-auto mt-6" />
          </motion.div>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                name: 'Prajjwal Bhattarai',
                role: 'Founder & Creative Director',
                image: '',
                bio: 'Visionary leader with a passion for democratizing fashion in Nepal.'
              },
              {
                name: 'Manoj Khatri',
                role: 'Founder & Head of Design',
                image: '',
                bio: 'Creative genius behind our most iconic designs and collections.'
              },
              {
                name: 'Bibek Khakda',
                role: 'Founder & Operations Manager',
                image: '',
                bio: 'Ensures every KastoKool product meets our highest quality standards.'
              }
            ].map((member, index) => (
              <motion.div
                key={member.name}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: index * 0.1 }}
                className="text-center group"
              >
                <div className="relative mb-6">
                  <div className="absolute -inset-2 bg-gradient-to-r from-red-500 to-red-300 rounded-full blur opacity-0 group-hover:opacity-30 transition-opacity" />
                  <img
                    src={resolveImagePath(member.image)}
                    alt={member.name}
                    className="relative w-48 h-48 object-cover rounded-full mx-auto shadow-2xl group-hover:scale-105 transition-transform border border-gray-200"
                  />
                </div>
                <h3 className="text-xl font-bold text-gray-800 mb-2">{member.name}</h3>
                <p className="text-red-500 font-medium mb-3">{member.role}</p>
                <p className="text-gray-700 leading-relaxed">{member.bio}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

    {/* Call to Action */}
      <section className="py-20 bg-gradient-to-r from-red-500 via-red-300 to-red-500">
        <div className="container mx-auto px-4 text-center">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
          >
            <h2 className="text-4xl md:text-5xl font-black text-white mb-6">
              JOIN THE KASTOKOOL FAMILY
            </h2>
            <p className="text-xl text-white mb-8 max-w-2xl mx-auto">
              Ready to express your unique style? Discover our latest collections and become part of the movement.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                to="/shop"
                className="bg-black text-white px-8 py-4 font-bold uppercase tracking-wider hover:bg-white hover:text-black transition-colors"
              >
                Shop Now
              </Link>
              <Link
                to="/contact"
                className="border-2 border-black text-black px-8 py-4 font-bold uppercase tracking-wider hover:bg-black hover:text-white transition-colors"
              >
                Get in Touch
              </Link>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
};

export default About;