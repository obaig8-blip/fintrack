import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true }, // bcrypt hash, never the real password

    // Plaid connection for this user. Never sent to the browser.
    plaidAccessToken: { type: String, default: null },
    plaidCursor: { type: String, default: null }, // where /transactions/sync left off
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
