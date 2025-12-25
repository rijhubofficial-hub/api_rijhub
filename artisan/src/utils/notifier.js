import Notification from '../models/Notification.js';

let transporter = null;
let transporterInitAttempted = false;

async function initTransporter(fastify) {
  if (transporterInitAttempted) return;
  transporterInitAttempted = true;
  if (!process.env.SMTP_HOST) return;
  try {
    const mod = await import('nodemailer');
    const nodemailer = mod?.default || mod;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: false,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  } catch (err) {
    // nodemailer not installed or failed to import — log and continue without email
    fastify?.log?.warn?.('nodemailer not available; email notifications disabled');
  }
}

export async function createNotification(fastify, userId, { type, title, body, data = {} }) {
  const n = await Notification.create({ userId, type, title, body, data });
  // try emitting over websocket/socket if available
  try {
    if (fastify && fastify.io) {
      fastify.io.to(String(userId)).emit('notification', n);
    }
  } catch (e) {
    fastify?.log?.error?.('socket emit failed', e?.message);
  }

  // optional email
  try {
    // lazy initialize transporter if needed
    if (!transporter && !transporterInitAttempted) await initTransporter(fastify);
    if (transporter && data?.sendEmail) {
      const to = data.email || data.to;
      if (to) {
        await transporter.sendMail({
          from: process.env.SMTP_FROM || 'no-reply@example.com',
          to,
          subject: title,
          text: body,
        });
      }
    }
  } catch (e) {
    fastify?.log?.error?.('sendMail failed', e?.message);
  }

  return n;
}

// Notify a set of artisans when a new job is posted.
// Options:
// - tradeFilter: array of trades to limit recipients to artisans who offer those trades
// - limit: max number of artisans to notify (default: 0 => no limit)
// - title/body: override notification title/body
// - sendEmail: boolean to include email if artisan has email
export async function notifyArtisansAboutJob(fastify, job, options = {}) {
  try {
    const Artisan = (await import('../models/Artisan.js')).default;
    const User = (await import('../models/User.js')).default;
    const tradeFilter = options.tradeFilter || (Array.isArray(job.trade) && job.trade.length ? job.trade : null);
    const q = {};
    if (tradeFilter && Array.isArray(tradeFilter) && tradeFilter.length) q.trade = { $in: tradeFilter };

    let query = Artisan.find(q).sort({ createdAt: -1 });
    if (options.limit && Number(options.limit) > 0) query = query.limit(Number(options.limit));

    const artisans = await query.populate('userId', 'name email');
    const title = options.title || `New job posted: ${job.title || 'New Job'}`;
    const body = options.body || (job.description ? job.description.substring(0, 200) : 'A new job was posted that may interest you.');

    for (const art of artisans) {
      try {
        if (!art?.userId) continue;
        const userId = art.userId._id || art.userId;
        await createNotification(fastify, userId, { type: 'job', title, body, data: { jobId: job._id, jobTitle: job.title, sendEmail: !!options.sendEmail, email: art.userId.email } });
      } catch (e) {
        fastify?.log?.warn?.('notifyArtisansAboutJob - notify failed', e?.message || e);
      }
    }

    return { ok: true, count: artisans.length };
  } catch (err) {
    fastify?.log?.error?.('notifyArtisansAboutJob failed', err?.message || err);
    return { ok: false, error: err?.message || String(err) };
  }
}
