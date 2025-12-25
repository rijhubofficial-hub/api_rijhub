// src/models/Artisan.js
import mongoose from 'mongoose';

const artisanSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  trade: [String],
  experience: Number,
  certifications: [String],
  bio: String,
  portfolio: [
    {
      title: String,
      description: String,
      images: [String],
      beforeAfter: Boolean,
    },
  ],
  serviceArea: {
    address: String,
    coordinates: { type: [Number], index: "2dsphere" },
    radius: Number,
  },
  pricing: {
    perHour: Number,
    perJob: Number,
  },
  availability: [String],
  verified: { type: Boolean, default: false },
  rating: { type: Number, default: 0 },
  reviewsCount: { type: Number, default: 0 },
  responseRate: { type: Number, default: 0 },
  completionRate: { type: Number, default: 0 },
  rankingScore: { type: Number, default: 0 },
  rankLevel: {
    type: String,
    enum: ["Bronze", "Silver", "Gold", "Platinum"],
    default: "Bronze",
  },
  analytics: {
    views: { type: Number, default: 0 },
    leads: { type: Number, default: 0 },
  },
  // Paystack recipient code and metadata for payouts
  paystackRecipientCode: { type: String },
  paystackRecipientMeta: { type: Object },
  createdAt: { type: Date, default: Date.now },
});

artisanSchema.methods.calculateRanking = function () {
  const score =
    (this.rating || 0) * 0.4 +
    (this.completionRate || 0) * 0.3 +
    (this.responseRate || 0) * 0.2 +
    (this.verified ? 10 : 0) * 0.1;

  this.rankingScore = score;

  if (score >= 90) this.rankLevel = "Platinum";
  else if (score >= 70) this.rankLevel = "Gold";
  else if (score >= 50) this.rankLevel = "Silver";
  else this.rankLevel = "Bronze";
};

export default mongoose.model('Artisan', artisanSchema);
