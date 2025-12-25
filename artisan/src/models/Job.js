import mongoose from 'mongoose';

const jobSchema = new mongoose.Schema({
  clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  title: { type: String, required: true },
  description: { type: String },
  trade: { type: [String], default: [] },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'JobCategory', index: true },
  location: { type: String },
  coordinates: { type: [Number], index: '2dsphere' }, // [lon, lat]
  experienceLevel: { type: String, enum: ['entry','mid','senior'], default: 'entry' },
  attachments: { type: [{ url: String, public_id: String }], default: [] },
  budget: { type: Number },
  schedule: Date,
  status: { type: String, enum: ['open','filled','closed'], default: 'open' },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model('Job', jobSchema);
