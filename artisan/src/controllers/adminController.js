import User from '../models/User.js';
import Booking from '../models/Booking.js';
import Transaction from '../models/Transaction.js';
import Admin from '../models/Admin.js';
import bcrypt from 'bcryptjs';
import Job from '../models/Job.js';
import mongoose from 'mongoose';
import Artisan from '../models/Artisan.js';
import Quote from '../models/Quote.js';
import Review from '../models/Review.js';
// Transaction is already imported above
import Wallet from '../models/Wallet.js';

function computeProfileCompletion(user = {}, artisan = {}) {
  try {
    // user fields considered
    const userFields = [
        !!(user.name && String(user.name).trim()) || false,
        !!(user.email && String(user.email).trim()) || false,
        !!(user.phone && String(user.phone).trim()) || false,
        !!(user.profileImage && user.profileImage.url) || false,
        !!user.kycVerified || false,
    ];
    const userPresent = userFields.filter(Boolean).length;
    const userTotal = userFields.length;

    // artisan-specific fields
    const artisanFields = [
      Array.isArray(artisan.trade) && artisan.trade.length > 0,
      typeof artisan.experience === 'number' && !isNaN(artisan.experience),
      !!(artisan.bio && String(artisan.bio).trim()),
      Array.isArray(artisan.portfolio) && artisan.portfolio.length > 0,
      Array.isArray(artisan.serviceArea?.coordinates) && artisan.serviceArea.coordinates.length >= 2,
      !!(artisan.pricing && (artisan.pricing.perJob || artisan.pricing.perHour)),
    ];
    const artPresent = artisanFields.filter(Boolean).length;
    const artTotal = artisanFields.length;

    // If artisan record exists, compute across both; otherwise compute just user side
    if (artisan && Object.keys(artisan).length) {
      const total = userTotal + artTotal;
      const present = userPresent + artPresent;
      return Math.round((present / total) * 100);
    }
    // only user
    return Math.round((userPresent / userTotal) * 100);
  } catch (e) {
    return 0;
  }
}

export async function adminOverview(request, reply) {
  try {
    const usersCount = await User.countDocuments();
    const bookingsCount = await Booking.countDocuments();
    const revenue = await Transaction.aggregate([
      { $match: { status: 'released' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    return reply.send({ success: true, data: { users: usersCount, bookings: bookingsCount, revenue: revenue[0]?.total || 0 } });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to fetch overview' });
  }
}

export async function listUsers(request, reply) {
  try {
    const { page = 1, limit = 50 } = request.query || {};
    const users = await User.find()
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .sort({ createdAt: -1 });
    return reply.send({ success: true, data: users });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to list users' });
  }
}

export async function updateUserRole(request, reply) {
  try {
    const { id } = request.params;
    const { role } = request.body || {};
    if (!role) return reply.code(400).send({ success: false, message: 'role required' });
    const user = await User.findByIdAndUpdate(id, { role }, { new: true });
    if (!user) return reply.code(404).send({ success: false, message: 'User not found' });
    return reply.send({ success: true, data: user });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to update role' });
  }
}

export async function createAdmin(request, reply) {
  try {
    const { name, email, password, permissions } = request.body || {};
    if (!email || !password) return reply.code(400).send({ success: false, message: 'email and password required' });
    const exists = await Admin.findOne({ email });
    if (exists) return reply.code(409).send({ success: false, message: 'Admin already exists' });
    const hashed = await bcrypt.hash(password, 10);
    const admin = await Admin.create({ name, email, password: hashed, permissions: permissions || undefined });
    return reply.code(201).send({ success: true, data: { id: admin._id, email: admin.email, name: admin.name } });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to create admin' });
  }
}

export async function adminListJobs(request, reply) {
  try {
    const { page = 1, limit = 50, status, clientId, groupBy } = request.query || {};

    // Admin-only: support aggregation by user when requested
    if (groupBy === 'user') {
      const pipeline = [
        { $match: clientId ? { clientId: mongoose.Types.ObjectId(clientId) } : {} },
        { $group: { _id: '$clientId', totalJobs: { $sum: 1 }, lastCreated: { $max: '$createdAt' } } },
        { $sort: { totalJobs: -1 } },
      ];
      const summary = await Job.aggregate(pipeline);
      return reply.send({ success: true, data: summary });
    }

    const filters = {};
    if (status) filters.status = status;
    if (clientId) filters.clientId = clientId;

    const jobs = await Job.find(filters)
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .sort({ createdAt: -1 });
    const total = await Job.countDocuments(filters);
    return reply.send({ success: true, data: jobs, meta: { page: Number(page), limit: Number(limit), total } });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to list jobs' });
  }
}

export async function centralFeed(request, reply) {
  try {
    const user = request.user || {};
    const role = user.role || 'user';
    const userId = user.id;

    const limit = Number(request.query.limit) || 20;

    // Common summaries
    const bookingsCount = await Booking.countDocuments();
    const usersCount = await (await import('../models/User.js')).default.countDocuments();
    const artisansCount = await Artisan.countDocuments();
    const transactionsTotal = await Transaction.aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]);

      // include wallet-based totals (top artisans by totalJobs)
      const topArtisansByJobs = await Wallet.find().sort({ totalJobs: -1 }).limit(10).populate('userId', 'name profileImage email phone kycVerified isVerified').lean();

      // fetch artisan profiles for these users to compute completion and verification flags
      const topUserIds = topArtisansByJobs.map(w => w.userId && w.userId._id).filter(Boolean);
      const artisansForTop = await Artisan.find({ userId: { $in: topUserIds } }).lean();
      const artisanByUserId = {};
      for (const a of artisansForTop) artisanByUserId[String(a.userId)] = a;

      const summary = {
        counts: {
          users: usersCount,
          artisans: artisansCount,
          bookings: bookingsCount,
          transactionsTotal: transactionsTotal[0]?.total || 0,
        },
        topArtisansByJobs: topArtisansByJobs.map(w => {
          const u = w.userId || {};
          const artisan = artisanByUserId[String(u._id)] || null;
          const isVerified = !!(u.kycVerified || u.isVerified || (artisan && artisan.verified));
          const profileCompletion = computeProfileCompletion(u, artisan);
          return { user: u, totalJobs: w.totalJobs, totalEarned: w.totalEarned, balance: w.balance, isVerified, profileCompletion };
        }),
      };

    // Role-specific payloads
    if (role === 'admin') {
      const recentBookings = await Booking.find().sort({ createdAt: -1 }).limit(limit).populate('customerId artisanId');
      const recentUsers = await (await import('../models/User.js')).default.find().sort({ createdAt: -1 }).limit(20).lean();
          const recentTransactions = await Transaction.find().sort({ createdAt: -1 }).limit(limit).populate('payerId payeeId');
          const recentQuotes = await Quote.find().sort({ createdAt: -1 }).limit(limit).populate('artisanId customerId');
          const recentJobs = await Job.find().sort({ createdAt: -1 }).limit(limit);
          // attach basic profileCompletion/isVerified for recent users (lookup artisan entries)
          const recentUserIds = recentUsers.map(u => String(u._id));
          const recentArtisans = await Artisan.find({ userId: { $in: recentUserIds } }).lean();
          const recentArtByUser = {};
          for (const a of recentArtisans) recentArtByUser[String(a.userId)] = a;
          for (const ru of recentUsers) {
              const art = recentArtByUser[String(ru._id)] || null;
              ru.isVerified = !!(ru.kycVerified || ru.isVerified || (art && art.verified));
              ru.profileCompletion = computeProfileCompletion(ru, art);
          }
      return reply.send({ success: true, data: { summary, recent: { bookings: recentBookings, users: recentUsers, transactions: recentTransactions, quotes: recentQuotes, jobs: recentJobs } } });
    }

    if (role === 'artisan') {
      const myBookings = await Booking.find({ artisanId: userId }).sort({ createdAt: -1 }).limit(limit).populate('customerId');
      const myQuotes = await Quote.find({ artisanId: userId }).sort({ createdAt: -1 }).limit(limit).populate('customerId');
      const myTransactions = await Transaction.find({ payeeId: userId }).sort({ createdAt: -1 }).limit(limit);
      const myReviews = await Review.find({ artisanId: userId }).sort({ createdAt: -1 }).limit(10);
      const myWallet = await Wallet.findOne({ userId }).lean();
      return reply.send({ success: true, data: { summary, mine: { bookings: myBookings, quotes: myQuotes, transactions: myTransactions, reviews: myReviews, wallet: myWallet } } });
    }

    // default: customer/user
    const myBookings = await Booking.find({ customerId: userId }).sort({ createdAt: -1 }).limit(limit).populate('artisanId');
    const myQuotes = await Quote.find({ customerId: userId }).sort({ createdAt: -1 }).limit(limit).populate('artisanId');
    const myTransactions = await Transaction.find({ payerId: userId }).sort({ createdAt: -1 }).limit(limit);
    return reply.send({ success: true, data: { summary, mine: { bookings: myBookings, quotes: myQuotes, transactions: myTransactions } } });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to fetch central feed' });
  }
}
