import mongoose from 'mongoose';

const jobCategorySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  slug: { type: String, index: true },
  description: { type: String },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model('JobCategory', jobCategorySchema);
