import Artisan from '../models/Artisan.js';
import axios from 'axios';
import cloudinary from '../utils/cloudinary.js';
import User from '../models/User.js';

export async function listArtisans(request, reply) {
  try {
    const { page = 1, limit = 20, trade, sortBy = 'rating' } = request.query || {};
    const q = {};
    if (trade) q.trade = trade;
    const results = await Artisan.find(q)
      .sort({ [sortBy]: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .exec();
    // console.log(results);
    const objs = results.map(r => (r && r.toObject) ? r.toObject() : r);
    console.log(objs);
    // Resolve linked users (if any)
    const idsToResolve = [];
    for (const obj of objs) {
      if (obj.userId && !(obj.userId && obj.userId.name)) idsToResolve.push(String(obj.userId));
    }

    let resolvedUsersMap = {};
    if (idsToResolve.length) {
      const User = (await import('../models/User.js')).default;
      // fetch a fuller set of user fields for listing (avoid exposing password)
      const users = await User.find({ _id: { $in: idsToResolve } }, 'name profileImage email phone kycVerified isVerified role').lean();
      for (const u of users) resolvedUsersMap[String(u._id)] = u;
    }

    // Collect all user ids to fetch reviews
    const allUserIdsSet = new Set();
    for (const obj of objs) {
      if (!obj.userId) continue;
      let idStr = null;
      if (typeof obj.userId === 'string') idStr = obj.userId;
      else if (obj.userId._id) idStr = String(obj.userId._id);
      else idStr = String(obj.userId);
      if (idStr) allUserIdsSet.add(idStr);
    }

    const reviewsSummaryMap = {};
    if (allUserIdsSet.size) {
      const Review = (await import('../models/Review.js')).default;
      const idsArray = Array.from(allUserIdsSet);
      const reviews = await Review.find({ artisanId: { $in: idsArray } }, 'rating artisanId').lean();
      for (const r of reviews) {
        const key = String(r.artisanId);
        if (!reviewsSummaryMap[key]) reviewsSummaryMap[key] = { sum: 0, count: 0 };
        reviewsSummaryMap[key].sum += (r.rating || 0);
        reviewsSummaryMap[key].count += 1;
      }
      for (const k of Object.keys(reviewsSummaryMap)) {
        const rec = reviewsSummaryMap[k];
        rec.avg = rec.count ? rec.sum / rec.count : 0;
      }
    }

    const out = objs.map(obj => {
      let rawUserId = null;
      if (obj.userId) {
        if (typeof obj.userId === 'string') rawUserId = obj.userId;
        else if (obj.userId._id) rawUserId = String(obj.userId._id);
        else rawUserId = String(obj.userId);
      }

      let authUser = null;
      if (obj.userId && obj.userId.name) authUser = obj.userId;
      else if (rawUserId) authUser = resolvedUsersMap[rawUserId] || null;

      const reviewSummary = rawUserId ? reviewsSummaryMap[rawUserId] || null : null;

      return {
        ...obj,
        userId: rawUserId,
        artisanAuthDetails: authUser ? {
          name: authUser.name || null,
          profileImage: authUser.profileImage || null,
          email: authUser.email || null,
          phone: authUser.phone || null,
          kycVerified: authUser.kycVerified || false,
          isVerified: authUser.isVerified || false,
        } : null,
        // provide fuller user object for client convenience
        user: authUser ? {
          _id: authUser._id,
          name: authUser.name || null,
          profileImageUrl: authUser.profileImage?.url || null,
          email: authUser.email || null,
          phone: authUser.phone || null,
          role: authUser.role || null,
          kycVerified: authUser.kycVerified || false,
          isVerified: authUser.isVerified || false,
        } : null,
        reviewsSummary: reviewSummary ? { avgRating: reviewSummary.avg, count: reviewSummary.count } : { avgRating: obj.rating || 0, count: 0 },
      };
    });

    return reply.send({ success: true, data: out });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to list artisans' });
  }
}

export async function searchArtisans(request, reply) {
  try {
    const { page = 1, limit = 20, lat, lon, radiusKm = 10, location, q, trade, sortBy = 'rating' } = request.query || {};

    const filters = {};

    // Only return verified artisans in search results
    filters.verified = true;

    // trade / profession filter (supports comma separated list)
    if (trade || q) {
      const term = (trade || q).toString();
      const terms = term.split(',').map(t => t.trim()).filter(Boolean);
      if (terms.length === 1) filters.trade = { $in: [new RegExp(`^${terms[0]}$`, 'i')] };
      else filters.trade = { $in: terms.map(t => new RegExp(`^${t}$`, 'i')) };
    }

    // If lat & lon provided, do geospatial $near query against serviceArea.coordinates
    const hasCoords = lat !== undefined && lon !== undefined && !isNaN(Number(lat)) && !isNaN(Number(lon));
    if (hasCoords) {
      const latN = Number(lat);
      const lonN = Number(lon);
      const maxMeters = Number(radiusKm || 10) * 1000;
      filters['serviceArea.coordinates'] = {
        $near: {
          $geometry: { type: 'Point', coordinates: [lonN, latN] },
          $maxDistance: maxMeters,
        },
      };
    } else if (location) {
      // If a free-text location is provided but not coordinates, try geocoding (Mapbox) if token present,
      // otherwise fallback to case-insensitive address regex match.
      let usedCoords = null;
      if (process.env.MAPBOX_TOKEN) {
        try {
          const mapboxUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(location)}.json?access_token=${process.env.MAPBOX_TOKEN}&limit=1`;
          const r = await axios.get(mapboxUrl);
          const feat = r?.data?.features?.[0];
          if (feat && feat.center && feat.center.length >= 2) {
            const [lonN, latN] = feat.center;
            const maxMeters = Number(radiusKm || 10) * 1000;
            usedCoords = { lon: lonN, lat: latN, maxMeters };
            filters['serviceArea.coordinates'] = {
              $near: { $geometry: { type: 'Point', coordinates: [lonN, latN] }, $maxDistance: maxMeters },
            };
          }
        } catch (e) {
          request.log?.warn?.('mapbox geocode failed', e?.message || e);
        }
      }
      if (!usedCoords) {
        // fallback to address regex
        filters['serviceArea.address'] = { $regex: location, $options: 'i' };
      }
    }

    // Build query and execute
    const query = Artisan.find(filters).sort({ [sortBy]: -1 }).skip((page - 1) * limit).limit(Number(limit));
    // const query = Artisan.find(filters).sort({ [sortBy]: -1 }).skip((page - 1) * limit).limit(Number(limit)).populate('userId', 'name profileImage');
    const results = await query.exec();
    const objs = results.map(r => (r && r.toObject) ? r.toObject() : r);
    // console.log(objs);
    // console.log('typeof',objs);
    const idsToResolve = [];
    for (const obj of objs) {
      // Collect ids where user info is not already populated (populated docs have a `name` field)
      if (obj.userId && !(obj.userId && obj.userId.name)) {
        idsToResolve.push(String(obj.userId));
      }
    }
    // console.log('idsToResolve', idsToResolve);
    let resolvedUsersMap = {};
    if (idsToResolve.length) {
      // console.log('resolving userIds', idsToResolve);
      const User = (await import('../models/User.js')).default;
      const users = await User.find({ _id: { $in: idsToResolve } }, 'name profileImage email kycVerified isVerified').lean();
      // console.log('users', users);
      for (const u of users) resolvedUsersMap[String(u._id)] = u;
    }

    // Build a set of all user ids present on the returned artisans (whether populated or raw)
    const allUserIdsSet = new Set();
    for (const obj of objs) {
      if (!obj.userId) continue;
      let idStr = null;
      if (typeof obj.userId === 'string') idStr = obj.userId;
      else if (obj.userId._id) idStr = String(obj.userId._id);
      else idStr = String(obj.userId);
      if (idStr) allUserIdsSet.add(idStr);
    }

    // Fetch reviews for these artisan user ids and compute avg/count per artisan (artisanId in Review refers to User._id)
    const reviewsSummaryMap = {};
    if (allUserIdsSet.size) {
      const Review = (await import('../models/Review.js')).default;
      const idsArray = Array.from(allUserIdsSet);
      const reviews = await Review.find({ artisanId: { $in: idsArray } }, 'rating artisanId').lean();
      for (const r of reviews) {
        const key = String(r.artisanId);
        if (!reviewsSummaryMap[key]) reviewsSummaryMap[key] = { sum: 0, count: 0 };
        reviewsSummaryMap[key].sum += (r.rating || 0);
        reviewsSummaryMap[key].count += 1;
      }
      for (const k of Object.keys(reviewsSummaryMap)) {
        const rec = reviewsSummaryMap[k];
        rec.avg = rec.count ? rec.sum / rec.count : 0;
      }
    }

    const out = objs.map(obj => {
      // derive a stable userId string whether populated or raw
      let rawUserId = null;
      if (obj.userId) {
        if (typeof obj.userId === 'string') rawUserId = obj.userId;
        else if (obj.userId._id) rawUserId = String(obj.userId._id);
        else rawUserId = String(obj.userId);
      }

      // resolve user object: prefer populated subdoc, fallback to resolvedUsersMap
      let authUser = null;
      if (obj.userId && obj.userId.name) authUser = obj.userId;
      else if (rawUserId) authUser = resolvedUsersMap[rawUserId] || null;

      const reviewSummary = rawUserId ? reviewsSummaryMap[rawUserId] || null : null;
      return {
        ...obj,
        userId: rawUserId,
        artisanAuthDetails: authUser ? {
          name: authUser.name || null,
          profileImage: authUser.profileImage || null,
        } : null,
        user: authUser ? { _id: authUser._id, name: authUser.name || null, profileImageUrl: authUser.profileImage?.url || null } : null,
        reviewsSummary: reviewSummary ? { avgRating: reviewSummary.avg, count: reviewSummary.count } : { avgRating: obj.rating || 0, count: 0 },
      };
    });

    return reply.send({ success: true, data: out });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to search artisans' });
  }
}

export async function createArtisan(request, reply) {
  try {
    const payload = request.body || {};
    // If authenticated, prefer server-side user id to avoid spoofing
    const userId = (request.user && request.user.id) || payload.userId;
    if (userId) payload.userId = userId;

    // handle uploaded portfolio images (multipart)
    const portfolioImages = [];
    if (request.uploadedFiles && Array.isArray(request.uploadedFiles) && request.uploadedFiles.length) {
      // upload each buffered file to Cloudinary
      for (let i = 0; i < request.uploadedFiles.length; i++) {
        const f = request.uploadedFiles[i];
        if (!f || !f.buffer) continue;
        try {
          const dataUri = `data:${f.mimetype};base64,${f.buffer.toString('base64')}`;
          const res = await cloudinary.uploader.upload(dataUri, { folder: 'artisans/portfolio', public_id: `artisan_${userId || 'anon'}_${Date.now()}_${i}`, resource_type: 'auto', overwrite: true });
          portfolioImages.push({ url: res.secure_url || res.url, public_id: res.public_id });
        } catch (err) {
          request.log?.warn?.('cloudinary portfolio upload failed', err?.message || err);
        }
      }
    }

    // merge uploaded images into payload.portfolio if provided
    if (!payload.portfolio) payload.portfolio = [];
    // if payload.portfolio is an array of items, add images to the first item or create an images-only item
    if (Array.isArray(payload.portfolio) && payload.portfolio.length) {
      // if the first portfolio item has an images array, append uploaded images there; otherwise push a new item
      if (payload.portfolio[0] && Array.isArray(payload.portfolio[0].images)) {
        payload.portfolio[0].images = payload.portfolio[0].images.concat(portfolioImages.map(p => p.url));
      } else if (portfolioImages.length) {
        payload.portfolio.push({ title: 'Portfolio images', description: '', images: portfolioImages.map(p => p.url), beforeAfter: false });
      }
    } else if (portfolioImages.length) {
      payload.portfolio = portfolioImages.map(p => ({ title: 'Portfolio image', description: '', images: [p.url], beforeAfter: false }));
    }

    const artisan = await Artisan.create(payload);

    // ensure the user has artisan role
    try {
      if (userId) {
        await User.findByIdAndUpdate(userId, { role: 'artisan' });
      }
    } catch (err) {
      request.log?.warn?.('failed to set user role to artisan', err?.message || err);
    }

    return reply.code(201).send({ success: true, data: artisan });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(400).send({ success: false, message: err.message });
  }
}

export async function getArtisan(request, reply) {
  try {
    const artisan = await Artisan.findById(request.params.id);
    if (!artisan) return reply.code(404).send({ success: false, message: 'Not found' });
    return reply.send({ success: true, data: artisan });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to get artisan' });
  }
}

export async function updateArtisan(request, reply) {
  try {
    const updates = request.body || {};
    // Prevent userId from being changed by clients
    if ('userId' in updates) delete updates.userId;
    const artisan = await Artisan.findByIdAndUpdate(request.params.id, updates, { new: true });
    if (!artisan) return reply.code(404).send({ success: false, message: 'Not found' });
    return reply.send({ success: true, data: artisan });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(400).send({ success: false, message: err.message });
  }
}

export async function updateMyArtisanProfile(request, reply) {
  try {
    const userId = request.user?.id;
    if (!userId) return reply.code(401).send({ success: false, message: 'Unauthorized' });

    // Allowed fields artisans can update themselves
    const allowed = ['trade', 'experience', 'certifications', 'bio', 'portfolio', 'serviceArea', 'pricing', 'availability'];
    const payload = request.body || {};
    const updates = {};
    for (const k of allowed) if (k in payload) updates[k] = payload[k];

    // Only admin may toggle verification flag
    if (request.user?.role === 'admin' && 'verified' in payload) updates.verified = !!payload.verified;

    // Find artisan document for this user
    const artisan = await Artisan.findOneAndUpdate({ userId }, updates, { new: true });
    if (!artisan) return reply.code(404).send({ success: false, message: 'Artisan profile not found for this user' });
    return reply.send({ success: true, data: artisan });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(400).send({ success: false, message: err.message });
  }
}
