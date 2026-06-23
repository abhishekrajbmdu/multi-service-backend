const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  name:     { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  price:    { type: Number, required: true, min: 0 },
  total:    { type: Number, required: true, min: 0 },
}, { _id: false });

const orderSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  driverId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  orderType:  {
    type: String,
    enum: ['grocery', 'medicine', 'vegetables', 'rides', 'dairy', 'clothes', 'water_lpg', 'services'],
    required: true,
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'in_progress', 'delivered', 'cancelled'],
    default: 'pending',
  },
  items:       { type: [itemSchema], default: [] },
  subtotal:    { type: Number, default: 0 },
  deliveryFee: { type: Number, default: 0 },
  total:       { type: Number, default: 0 },
  address:     { type: String },
  cancelReason:{ type: String },
}, {
  timestamps: true,
});

orderSchema.index({ customerId: 1 });
orderSchema.index({ driverId: 1 });
orderSchema.index({ status: 1 });
orderSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Order', orderSchema);
