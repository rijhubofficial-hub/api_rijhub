// src/models/User.js
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: String,
  email: { type: String, unique: true, sparse: true },
  phone: { type: String, unique: true, sparse: true },
  password: String,
  role: { type: String, enum: ['guest', 'customer', 'artisan', 'admin'], default: 'guest' },
  authProvider: { type: String, enum: ['local', 'google'], default: 'local' },
  googleId: { type: String },
  profileImage: { type: { url: String, public_id: String }, default: {} },
  isVerified: { type: Boolean, default: false },
  kycVerified: { type: Boolean, default: false },
  kycLevel: { type: Number, default: 0 },
  isGuest: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model('User', userSchema);
