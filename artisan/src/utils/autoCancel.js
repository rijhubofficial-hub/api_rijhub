import Booking from '../models/Booking.js';
import { createNotification } from './notifier.js';

// Auto-cancel unpaid bookings older than AUTO_CANCEL_HOURS (default 24h)
export function startAutoCancel(fastify) {
  const hours = Number(process.env.AUTO_CANCEL_HOURS || 24);
  const intervalMinutes = Number(process.env.AUTO_CANCEL_CHECK_MINUTES || 15);
  const cutoffMs = hours * 60 * 60 * 1000;

  async function checkAndCancel() {
    try {
      const cutoff = new Date(Date.now() - cutoffMs);
      const toCancel = await Booking.find({ paymentStatus: { $ne: 'paid' }, status: 'pending', createdAt: { $lt: cutoff } });
      if (!toCancel || toCancel.length === 0) return;
      for (const booking of toCancel) {
        booking.status = 'cancelled';
        booking.refundStatus = booking.refundStatus || 'none';
        await booking.save();
        try { await createNotification(fastify, booking.customerId, { type: 'booking', title: 'Booking auto-cancelled', body: `Booking ${booking._id} was auto-cancelled due to unpaid status.`, data: { bookingId: booking._id } }); } catch (e) { fastify.log?.warn?.('notify failed', e?.message); }
      }
      fastify.log?.info?.(`Auto-cancelled ${toCancel.length} unpaid bookings older than ${hours}h`);
    } catch (err) {
      fastify.log?.error?.('autoCancel error', err);
    }
  }

  // Run immediately and then on interval
  checkAndCancel();
  const timer = setInterval(checkAndCancel, intervalMinutes * 60 * 1000);

  // return stop function
  return () => clearInterval(timer);
}
