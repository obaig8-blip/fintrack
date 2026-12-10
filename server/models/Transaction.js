import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    plaidId: { type: String, required: true }, // Plaid's transaction_id
    date: { type: String, required: true },    // 'YYYY-MM-DD'
    name: { type: String, required: true },
    amount: { type: Number, required: true },  // Plaid: positive = money OUT, negative = money IN
    category: { type: String, default: 'OTHER' },        // e.g. FOOD_AND_DRINK
    detailedCategory: { type: String, default: '' },     // e.g. LOAN_PAYMENTS_CREDIT_CARD_PAYMENT
    pending: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// The same Plaid transaction can only be stored once per user
transactionSchema.index({ userId: 1, plaidId: 1 }, { unique: true });

export default mongoose.model('Transaction', transactionSchema);
