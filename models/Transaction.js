const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  transactionId: {
    type: String,
    unique: true,
    required: true,
    default: () => {
      const datePart = new Date().toISOString().slice(0,10).replace(/-/g,''); 
      const randomPart = Math.floor(1000 + Math.random() * 9000); 
      return `ORD-${datePart}-${randomPart}`; 
    }
  },


  products: [
    {
      productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
      quantity: { type: Number, required: true, min: 1 },
      price: { type: Number, required: true }
    }
  ],
  type: { type: String, enum: ['in', 'out', 'sale'], required: true },
  totalAmount: { type: Number, required: function() { return this.type === 'sale'; } },
  paymentMethod: { type: String, enum: ['cash', 'card', 'digital wallet'] },
  status: { type: String, enum: ['completed', 'pending', 'cancelled'], default: 'completed' },
  date: { type: Date, default: Date.now },
  notes: { type: String, trim: true, maxlength: 500 },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
});

transactionSchema.index({ "products.productId": 1, date: -1 });
transactionSchema.index({ userId: 1 });

module.exports = mongoose.model('Transaction', transactionSchema);