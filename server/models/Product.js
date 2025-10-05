const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const ProductSchema = new Schema({
  name: { type: String, required: true },
  category: { type: String, default: '' },
  description: { type: String, default: '' },
  price: { type: Number, default: 0 },
  originalPrice: { type: Number, default: null },
  images: { type: [String], default: [] },
  sizes: { type: [String], default: [] },
  colors: { type: [String], default: [] },
  stock: { type: Number, default: 0 },
  featured: { type: Boolean, default: false },
  trending: { type: Boolean, default: false },
  pinned: { type: Boolean, default: false }
}, { timestamps: true });

// Helpful indexes for common queries & sorting
try {
  ProductSchema.index({ name: 1 });
  ProductSchema.index({ updatedAt: -1 });
  // Text index enables q= search across name + description
  ProductSchema.index({ name: 'text', description: 'text' });
} catch (e) { /* ignore duplicate index build in hot reload */ }

module.exports = mongoose.model('Product', ProductSchema);
