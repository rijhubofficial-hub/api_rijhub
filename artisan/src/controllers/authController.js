import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Admin from '../models/Admin.js';
import cloudinary from '../utils/cloudinary.js';
import { OAuth2Client } from 'google-auth-library';
import dotenv from 'dotenv';
dotenv.config();  

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Register a new user (handles optional profile upload via req.file())
export const registerUser = async (req, reply) => {
  try {
    const body = req.body || {};
    const { name, email, phone, password, role, googleIdToken, adminCode } = body;

    // Quick diagnostic: ensure mongoose connection state is healthy
    // readyState: 0 = disconnected, 1 = connected, 2 = connecting, 3 = disconnecting
    const state = mongoose.connection?.readyState;
    req.log?.info?.(`mongoose.readyState=${state}`);
    if (state !== 1) {
      // don't abruptly exit; return a helpful error so caller can see DB is not ready
      return reply.code(503).send({ message: 'Database not connected (mongoose.readyState=' + state + ')' });
    }

    // simple validation - require email and either password or google token
    if (!email) return reply.code(400).send({ message: 'Email is required' });
    if (!password && !googleIdToken) return reply.code(400).send({ message: 'Provide password or Google token' });

    // handle optional single file upload (fastify-multipart)
    let profileImage = {};
    try {
      if (req.isMultipart && typeof req.parts === 'function') {
        try {
          for await (const part of req.parts()) {
            if (part.file) {
              // upload to cloudinary if configured
              const uploadStream = cloudinary.uploader.upload_stream(
                { folder: 'artisan_profiles', resource_type: 'auto' },
                (err, res) => {
                  if (err) req.log.error(err);
                  else profileImage = { url: res?.secure_url || '', public_id: res?.public_id };
                }
              );
              part.file.pipe(uploadStream);
            }
          }
        } catch (multipartErr) {
          // multipart parsing failed or request wasn't multipart; log and continue
          req.log?.warn?.({ reqId: req.id, err: multipartErr?.message || multipartErr }, 'multipart parsing skipped');
        }
      }
    } catch (e) {
      req.log?.error?.(e);
    }

    // If a Google token is provided, verify it and extract profile info
    let googleId;
    if (googleIdToken) {
      try {
        const ticket = await googleClient.verifyIdToken({ idToken: googleIdToken, audience: process.env.GOOGLE_CLIENT_ID });
        const payload = ticket.getPayload();
        googleId = payload.sub;
        if (payload.picture && !profileImage.url) profileImage = { url: payload.picture, public_id: '' };
        // prefer email from token if not passed
        if (!email && payload.email) body.email = payload.email;
      } catch (err) {
        req.log?.error?.('Google token verification failed', err);
        return reply.code(400).send({ message: 'Invalid Google token' });
      }
    }

    // check existing across users and admins
    let existingUser = null;
    // only query with fields that were actually provided to avoid accidental matches
    const userOr = [];
    if (email) userOr.push({ email });
    if (phone) userOr.push({ phone });
    if (userOr.length) {
      existingUser = await User.findOne({ $or: userOr });
    }

    let existingAdmin = null;
    if (email) {
      existingAdmin = await Admin.findOne({ email });
    }

    // log diagnostic info to help identify false positives
    req.log?.info?.({ reqId: req.id, check: 'registration-exists', email, phone, foundUser: !!existingUser, foundAdmin: !!existingAdmin }, 'registration existence check');

    if (existingUser || existingAdmin) {
      req.log?.warn?.({ reqId: req.id, existingUser: existingUser && { id: existingUser._id, email: existingUser.email, phone: existingUser.phone }, existingAdmin: existingAdmin && { id: existingAdmin._id, email: existingAdmin.email } }, 'registration conflict - user/admin exists');
      return reply.code(409).send({ message: 'User already exists' });
    }

    // If an adminCode is provided and matches the server's invite code, create an Admin account
    if (adminCode) {
      const invite = process.env.ADMIN_INVITE_CODE || process.env.ADMIN_CODE;
      if (!invite || adminCode !== invite) {
        return reply.code(403).send({ message: 'Invalid admin invite code' });
      }
      // require password for admin creation
      if (!password) return reply.code(400).send({ message: 'Password required for admin registration' });

      const hashedPassword = await bcrypt.hash(password, 10);
      const adminPayload = { name, email, password: hashedPassword };
      if (phone) adminPayload.phone = phone;
      if (role) adminPayload.role = role;
      if (profileImage) adminPayload.profileImage = profileImage;

      const admin = await Admin.create(adminPayload);
      const token = jwt.sign({ id: admin._id, role: 'admin' }, process.env.JWT_SECRET || 'changeme', {
        expiresIn: '7d',
      });
      return reply.code(201).send({ message: 'Admin registered successfully', admin: { id: admin._id, email: admin.email, name: admin.name }, token });
    }

    // create user - if googleIdToken provided we won't require a password
    // Allow normal registrations to be either 'customer' or 'artisan', but
    // prevent clients from setting 'admin' directly. Default to 'customer'.
    const allowedRoles = ['customer', 'artisan'];
    const safeRole = allowedRoles.includes(role) ? role : 'customer';
    let userPayload = {
      name,
      email,
      phone,
      role: safeRole,
      profileImage,
    };

    if (googleId) {
      userPayload.googleId = googleId;
      userPayload.provider = 'google';
    }

    if (password) {
      const hashedPassword = await bcrypt.hash(password, 10);
      userPayload.password = hashedPassword;
    }

    const user = await User.create(userPayload);

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || 'changeme', {
      expiresIn: '7d',
    });

    reply.code(201).send({ message: 'User registered successfully', user, token });
  } catch (err) {
    req.log?.error?.(err);
    reply.code(500).send({ message: 'Registration failed' });
  }
};

export const loginUser = async (req, reply) => {
  try {
    const { email, password } = req.body || {};
    console.log('de',req);
    console.log('working');
    if (!email || !password) return reply.code(400).send({ message: 'Email and password required' });
    // Try to find a normal User first
    const user = await User.findOne({ email });
    if (user) {
      const match = await bcrypt.compare(password, user.password || '');
      if (!match) return reply.code(401).send({ message: 'Invalid credentials' });
      const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || 'changeme', {
        expiresIn: '7d',
      });
      return reply.send({ success: true, user, token });
    }

    // If no User found, allow Admins to authenticate via the same endpoint
    const admin = await Admin.findOne({ email });
    if (admin) {
      const match = await bcrypt.compare(password, admin.password || '');
      if (!match) return reply.code(401).send({ message: 'Invalid credentials' });
      // create a token with admin role
      const token = jwt.sign({ id: admin._id, role: 'admin' }, process.env.JWT_SECRET || 'changeme', {
        expiresIn: '7d',
      });
      // don't send the password hash back
      const safeAdmin = admin.toObject ? admin.toObject() : { id: admin._id, email: admin.email, name: admin.name };
      if (safeAdmin.password) delete safeAdmin.password;
      return reply.send({ success: true, admin: safeAdmin, token });
    }

    // nothing matched
    return reply.code(401).send({ message: 'Invalid credentials' });
  } catch (err) {
    req.log?.error?.(err);
    reply.code(500).send({ message: 'Login failed' });
  }
};

export const guestLogin = async (req, reply) => {
  // simple guest user creation or token minting
  try {
    const guest = await User.create({ name: 'Guest', isGuest: true, role: 'guest' });
    const token = jwt.sign({ id: guest._id, role: guest.role }, process.env.JWT_SECRET || 'changeme', {
      expiresIn: '7d',
    });
    return reply.code(201).send({ success: true, guest, token });
  } catch (err) {
    req.log?.error?.(err);
    reply.code(500).send({ message: 'Guest login failed' });
  }
};

export const googleCallback = async (req, reply) => {
  // placeholder for OAuth callback handling
  return reply.send({ success: true, message: 'Google callback placeholder' });
};

export const oauthGoogle = async (req, reply) => {
  try {
    const { idToken } = req.body || {};
    if (!idToken) return reply.code(400).send({ message: 'idToken required' });

    const ticket = await googleClient.verifyIdToken({ idToken, audience: process.env.GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    const email = payload.email;
    const googleId = payload.sub;
    const name = payload.name;
    const picture = payload.picture;

    if (!email) return reply.code(400).send({ message: 'Google token did not contain an email' });

    // find by googleId or email
    let user = await User.findOne({ $or: [{ googleId }, { email }] });
    if (user) {
      // link if needed
      if (!user.googleId) {
        user.googleId = googleId;
        user.provider = 'google';
        if (!user.profileImage || !user.profileImage.url) user.profileImage = { url: picture || '', public_id: '' };
        await user.save();
      }
    } else {
      user = await User.create({
        name,
        email,
        googleId,
        provider: 'google',
        profileImage: picture ? { url: picture, public_id: '' } : {},
      });
    }

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || 'changeme', {
      expiresIn: '7d',
    });
    console.log(token);
    return reply.send({ success: true, user, token });
  } catch (err) {
    req.log?.error?.(err);
    return reply.code(500).send({ message: 'Google OAuth failed' });
  }
};
