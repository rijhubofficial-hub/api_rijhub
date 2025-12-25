import User from '../models/User.js';
import cloudinary from '../utils/cloudinary.js';
import bcrypt from 'bcryptjs';

export async function getAllUsers(req, reply) {
  try {
    const users = await User.find().limit(50);
    return reply.send({ success: true, data: users });
  } catch (err) {
    req.log.error(err);
    reply.code(500).send({ success: false, message: 'Server error' });
  }
}

export async function getUserById(req, reply) {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return reply.code(404).send({ success: false, message: 'Not found' });
    return reply.send({ success: true, data: user });
  } catch (err) {
    req.log.error(err);
    reply.code(500).send({ success: false, message: 'Server error' });
  }
}

export async function getMyProfile(req, reply) {
  try {
    const userId = req.user?.id;
    console.log(userId);
    if (!userId) return reply.code(401).send({ success: false, message: 'Unauthorized' });
    const user = await User.findById(userId);
    if (!user) return reply.code(404).send({ success: false, message: 'User not found' });
    return reply.send({ success: true, data: user });
  } catch (err) {
    req.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Server error' });
  }
}

export async function createUser(req, reply) {
  try {
    const newUser = await User.create(req.body);
    return reply.code(201).send({ success: true, data: newUser });
  } catch (err) {
    req.log.error(err);
    reply.code(400).send({ success: false, message: err.message });
  }
}

export async function deleteProfileImage(req, reply) {
  try {
    const userId = req.user?.id;
    if (!userId) return reply.code(401).send({ success: false, message: 'Unauthorized' });
    const user = await User.findById(userId);
    if (!user) return reply.code(404).send({ success: false, message: 'User not found' });
    const img = user.profileImage;
    if (!img || !img.public_id) return reply.code(404).send({ success: false, message: 'No profile image found' });
    try {
      await cloudinary.uploader.destroy(img.public_id, { resource_type: 'auto' });
    } catch (err) {
      req.log?.warn?.('cloudinary destroy failed', err?.message || err);
    }
    user.profileImage = {};
    await user.save();
    return reply.send({ success: true, message: 'Profile image removed' });
  } catch (err) {
    req.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to delete profile image' });
  }
}

export async function updateMyProfile(req, reply) {
  try {
    const userId = req.user?.id;
    if (!userId) return reply.code(401).send({ success: false, message: 'Unauthorized' });

    // Accept either JSON body or multipart with files (upload middleware attaches request.uploadedFiles)
    const body = req.body || {};

    // whitelist allowed fields
    const allowed = ['name', 'email', 'phone'];
    const updates = {};
    for (const k of allowed) if (k in body) updates[k] = body[k];

    // Handle password change explicitly
    if (body.password) {
      if (typeof body.password !== 'string' || body.password.length < 6) {
        return reply.code(400).send({ success: false, message: 'Password must be at least 6 characters' });
      }
      const hashed = await bcrypt.hash(body.password, 10);
      updates.password = hashed;
    }

    // If email provided, ensure uniqueness
    if (updates.email) {
      const existing = await User.findOne({ email: updates.email, _id: { $ne: userId } });
      if (existing) return reply.code(409).send({ success: false, message: 'Email already in use' });
    }

    // Handle uploaded profile image (if upload middleware used)
    if (req.uploadedFiles && Array.isArray(req.uploadedFiles) && req.uploadedFiles.length) {
      const file = req.uploadedFiles.find(f => f.field === 'profileImage') || req.uploadedFiles[0];
      if (file && file.buffer) {
        try {
          const dataUri = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
          const res = await cloudinary.uploader.upload(dataUri, { folder: 'profiles', public_id: `user_${userId}_${Date.now()}`, overwrite: true, resource_type: 'auto' });
          updates.profileImage = { url: res.secure_url || res.url, public_id: res.public_id };
        } catch (err) {
          req.log?.warn?.('cloudinary upload failed', err?.message || err);
          return reply.code(500).send({ success: false, message: 'Failed to upload profile image' });
        }
      }
    }

    const user = await User.findByIdAndUpdate(userId, updates, { new: true });
    if (!user) return reply.code(404).send({ success: false, message: 'User not found' });
    return reply.send({ success: true, data: user });
  } catch (err) {
    req.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to update profile' });
  }
}
