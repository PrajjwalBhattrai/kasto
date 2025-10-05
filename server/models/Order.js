const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const OrderItemSchema = new Schema({
  // productId can be an ObjectId reference to Product or a manual string id for legacy/manual orders
  productId: { type: Schema.Types.Mixed, ref: 'Product', required: false },
  quantity: { type: Number, default: 1 },
  size: { type: String },
  color: { type: String }
}, { _id: false }); // Accept ObjectId or string

const OrderSchema = new Schema({
  customerId: { type: Schema.Types.ObjectId, ref: 'User', required: false },
  customerName: { type: String, required: false },
  deliveryLocation: { type: String, required: false },
  phoneNumber: { type: String, required: false },
  createdBy: { type: String, required: false },
  pinned: { type: Boolean, default: false },
  items: { type: [OrderItemSchema], default: [] },
  total: { type: Number, default: 0 },
  status: { type: String, default: 'pending' }
}, { timestamps: true });

module.exports = mongoose.model('Order', OrderSchema);
