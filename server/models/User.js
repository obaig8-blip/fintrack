import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true }, // bcrypt hash, never the real password

    // Plaid connection for this user. Never sent to the browser.
    plaidAccessToken: { type: String, default: null },
    plaidCursor: { type: String, default: null }, // where /transactions/sync left off

    // Monthly spending limits per category, e.g. { FOOD_AND_DRINK: 300 }
    budgets: { type: Map, of: Number, default: {} },

    // The shared "Try the demo" account (sandbox only)
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
