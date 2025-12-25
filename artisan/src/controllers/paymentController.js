import Transaction from '../models/Transaction.js';
import Booking from '../models/Booking.js';
import Chat from '../models/Chat.js';
import Artisan from '../models/Artisan.js';
import Wallet from '../models/Wallet.js';
import Quote from '../models/Quote.js';
import Job from '../models/Job.js';
import { createNotification } from '../utils/notifier.js';
import crypto from 'crypto';
import axios from 'axios';

// Create a transaction record (payment intent or completed depending on your flow)
export async function createPayment(request, reply) {
  try {
    const payload = request.body || {};
    const tx = await Transaction.create(payload);
    return reply.code(201).send({ success: true, data: tx });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(400).send({ success: false, message: err.message });
  }
}

// initialize a Paystack transaction (server-side)
export async function initializePaystackTransaction(request, reply) {
  try {
    const { email, amount, bookingId, customerCoords } = request.body || {};
    if (!email || !amount) return reply.code(400).send({ success: false, message: 'email and amount required' });

    const amountInKobo = Math.round(Number(amount) * 100);

    const res = await axios.post('https://api.paystack.co/transaction/initialize', {
      email,
      amount: amountInKobo,
      metadata: { bookingId, customerCoords }
    }, {
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json'
      }
    });

    // Persist an initial Transaction record so we can reconcile if webhook is missed
    const init = res?.data?.data;
    if (init) {
      // if authenticated, attach payerId
      const payerId = request.user?.id;
      await Transaction.create({ bookingId, payerId, amount: Number(amount) || 0, status: 'pending', paymentGatewayRef: init.reference });
    }

    return reply.send({ success: true, data: res.data.data });
  } catch (err) {
    request.log?.error?.(err?.response?.data || err?.message);
    return reply.code(500).send({ success: false, message: 'Failed to initialize Paystack transaction' });
  }
}

export async function verifyPayment(request, reply) {
  try {
    const { reference } = request.body || {};
    if (!reference) return reply.code(400).send({ success: false, message: 'reference required' });

    // If Paystack configured, verify with gateway for authoritative result
    if (process.env.PAYSTACK_SECRET_KEY) {
      try {
        const res = await axios.get(`https://api.paystack.co/transaction/verify/${reference}`, { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` } });
        const success = res?.data?.status === true && (res.data.data?.status === 'success' || res.data.data?.status === 'paid');
        // Ensure we have a transaction record
        let tx = await Transaction.findOne({ paymentGatewayRef: reference });
        if (!tx) {
          // Attempt to locate bookingId from metadata via gateway data
          const bookingId = res.data.data?.metadata?.bookingId;
          tx = await Transaction.create({ bookingId, payerId: null, payeeId: null, amount: (res.data.data?.amount || 0) / 100, status: success ? 'holding' : 'pending', paymentGatewayRef: reference });
        }

        if (success) {
          // mark tx holding and perform booking actions (idempotent)
          tx.status = 'holding';
          await tx.save();

          const bookingId = res.data.data?.metadata?.bookingId;
          if (bookingId) {
            const booking = await Booking.findById(bookingId).populate('customerId artisanId');
            if (booking) {
              booking.paymentStatus = 'paid';
              booking.status = booking.status === 'pending' ? 'accepted' : booking.status;
              await booking.save();

              if (!booking.chatId) {
                const chat = await Chat.create({ bookingId: booking._id, participants: [booking.customerId._id, booking.artisanId._id], messages: [] });
                booking.chatId = chat._id;
                await booking.save();
              }

              await createNotification(request.server, booking.artisanId._id, { type: 'booking', title: 'New booking confirmed', body: `Booking ${booking._id} has been paid.`, data: { bookingId: booking._id, chatId: booking.chatId, email: booking.artisanId?.email, sendEmail: true } });
            }
          }
        }

        return reply.send({ success: true, data: res.data });
      } catch (err) {
        request.log?.error?.('paystack verify failed', err?.response?.data || err?.message);
        // fallback: update local tx if present
        const tx = await Transaction.findOne({ paymentGatewayRef: reference });
        if (tx) {
          tx.status = 'pending';
          await tx.save();
          return reply.send({ success: true, data: tx });
        }
        return reply.code(500).send({ success: false, message: 'Failed to verify payment with gateway' });
      }
    }

    // If no gateway configured, just update local tx
    const { status = 'released' } = request.body || {};
    const tx = await Transaction.findOneAndUpdate({ paymentGatewayRef: reference }, { status }, { new: true });
    if (!tx) return reply.code(404).send({ success: false, message: 'Transaction not found' });
    return reply.send({ success: true, data: tx });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to verify payment' });
  }
}

export async function listPayments(request, reply) {
  try {
    const { page = 1, limit = 20 } = request.query || {};
    const payments = await Transaction.find()
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .sort({ createdAt: -1 });
    return reply.send({ success: true, data: payments });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to list payments' });
  }
}

// webhook handler for payment gateway
export async function paymentWebhook(request, reply) {
  try {
    const payload = request.body || {};
    // If Paystack is used, validate signature header
    const paystackSig = request.headers['x-paystack-signature'] || request.headers['x-paystack-signature'.toLowerCase()];
    if (process.env.PAYSTACK_SECRET && paystackSig) {
      const secret = process.env.PAYSTACK_SECRET;
      const bodyString = JSON.stringify(payload);
      const expected = crypto.createHmac('sha512', secret).update(bodyString).digest('hex');
      if (expected !== paystackSig) {
        request.log?.warn?.('Invalid Paystack signature');
        return reply.code(401).send({ success: false, message: 'Invalid signature' });
      }
    }

    // Support two payload shapes: direct webhook (bookingId present) or Paystack webhook (event/data)
    let bookingId = payload.bookingId;
    let status = payload.status;
    const gatewayRef = payload.gatewayRef || payload.data?.reference;
    const customerCoords = payload.customerCoords || payload.data?.metadata?.customerCoords;

    // If this is a Paystack webhook, payload.event indicates the event type
    if (payload.event) {
      // handle Paystack events
      if (payload.event === 'charge.success') {
        status = 'success';
        // Paystack places custom metadata under data.metadata
        bookingId = payload.data?.metadata?.bookingId || bookingId;
        // job/quote based payments may include quoteId/jobId instead of bookingId
        const qId = payload.data?.metadata?.quoteId || payload.data?.metadata?.quote_id;
        const jId = payload.data?.metadata?.jobId || payload.data?.metadata?.job_id;
        if (!bookingId && qId) {
          // create a Booking now from the quote/job and attach bookingId
          try {
            const quote = await Quote.findById(qId);
            if (quote) {
              const job = jId ? await Job.findById(jId) : await Job.findById(quote.jobId);
              // idempotency: if a booking already exists for this quote, reuse it
              const existingBooking = await Booking.findOne({ acceptedQuote: quote._id });
              if (existingBooking) {
                bookingId = String(existingBooking._id);
              } else {
              const customerId = quote.customerId || (job ? job.clientId : null);
              const bookingPayload = {
                customerId,
                artisanId: quote.artisanId,
                service: (job && job.title) || quote.items?.[0]?.name || 'Service',
                schedule: (job && job.schedule) || new Date(),
                price: quote.total || 0,
                status: 'accepted',
                paymentStatus: 'paid',
                acceptedQuote: quote._id,
              };
              const booking = await Booking.create(bookingPayload);
              bookingId = String(booking._id);
              }
              // update quote to reference booking if desired
              try { quote.bookingId = booking._id; await quote.save(); } catch (e) { /* non-fatal */ }
              // update existing transaction (if any) to reference booking
              const ref = payload.data?.reference;
              if (ref) {
                const tx = await Transaction.findOne({ paymentGatewayRef: ref });
                if (tx) {
                  tx.bookingId = booking._id;
                  tx.status = 'holding';
                  await tx.save();
                }
              }
            }
          } catch (e) {
            request.log?.error?.('failed to create booking from quote metadata', e?.message || e);
          }
        }
      } else if (payload.event === 'transfer.success' || payload.event === 'transfer.processed' || payload.event === 'transfer.completed') {
        // Transfer webhook: update transaction transfer status
        const transferCode = payload.data?.transfer_code || payload.data?.reference || payload.data?.id;
        if (transferCode) {
          const tx = await Transaction.findOne({ transferRef: transferCode });
          if (tx) {
            tx.transferStatus = 'success';
            await tx.save();
            // notify artisan and company
            await createNotification(request.server, tx.payeeId, { type: 'payout', title: 'Payout completed', body: `Payout for booking ${tx.bookingId} completed.`, data: { bookingId: tx.bookingId } });
            if (process.env.COMPANY_USER_ID) await createNotification(request.server, process.env.COMPANY_USER_ID, { type: 'payout', title: 'Payout completed', body: `Payout for booking ${tx.bookingId} completed.`, data: { bookingId: tx.bookingId } });
          }
        }
        return reply.code(200).send({ success: true, message: 'Transfer handled' });
      } else if (payload.event === 'transfer.failed') {
        const transferCode = payload.data?.transfer_code || payload.data?.reference || payload.data?.id;
        if (transferCode) {
          const tx = await Transaction.findOne({ transferRef: transferCode });
          if (tx) {
            tx.transferStatus = 'failed';
            await tx.save();
            // notify artisan and admin for manual action
            await createNotification(request.server, tx.payeeId, { type: 'payout', title: 'Payout failed', body: `Payout for booking ${tx.bookingId} failed. Admin will follow up.`, data: { bookingId: tx.bookingId } });
            if (process.env.COMPANY_USER_ID) await createNotification(request.server, process.env.COMPANY_USER_ID, { type: 'payout', title: 'Payout failed', body: `Payout for booking ${tx.bookingId} failed.`, data: { bookingId: tx.bookingId } });
          }
        }
        return reply.code(200).send({ success: true, message: 'Transfer failure handled' });
      } else if (payload.event === 'charge.failed') {
        // payment failed — mark booking/tx appropriately and notify
        bookingId = payload.data?.metadata?.bookingId || bookingId;
        if (!bookingId) return reply.code(200).send({ success: true, message: 'No booking metadata' });
        const booking = await Booking.findById(bookingId).populate('customerId artisanId');
        if (booking) {
          booking.paymentStatus = 'failed';
          await booking.save();
          const tx = await Transaction.findOne({ paymentGatewayRef: payload.data?.reference });
          if (tx) {
            tx.status = 'failed';
            await tx.save();
          }
          await createNotification(request.server, booking.customerId._id, { type: 'payment', title: 'Payment failed', body: `Payment for booking ${booking._id} failed. Please retry.`, data: { bookingId: booking._id } });
        }
        return reply.code(200).send({ success: true, message: 'Handled charge.failed' });
      } else {
        // unhandled paystack event
        return reply.code(200).send({ success: true, message: 'Event ignored' });
      }
    }

    const { bookingId: _b, status: _s, gatewayRef: _g, customerCoords: _c } = { bookingId, status, gatewayRef, customerCoords };
    if (!bookingId) return reply.code(400).send({ success: false, message: 'bookingId required' });

    // For now treat any 'success' or 'paid' status as succeeded
    if (['success', 'paid'].includes(((_s || _s) || '').toLowerCase())) {
      const booking = await Booking.findById(_b).populate('customerId artisanId');
      if (!booking) return reply.code(404).send({ success: false, message: 'Booking not found' });

      booking.paymentStatus = 'paid';
      booking.status = booking.status === 'pending' ? 'accepted' : booking.status;
      await booking.save();

      // create chat if missing
      if (!booking.chatId) {
        const chat = await Chat.create({ bookingId: booking._id, participants: [booking.customerId._id, booking.artisanId._id], messages: [] });
        booking.chatId = chat._id;
        await booking.save();
      }

      // compute distance if coordinates provided and artisan has serviceArea.coordinates
      try {
        if (_c && booking.artisanId) {
          const aCoords = booking.artisanId.serviceArea?.coordinates;
          if (Array.isArray(aCoords) && aCoords.length >= 2) {
            const dist = haversineDistance({ lat: _c.lat, lon: _c.lon }, { lat: aCoords[1], lon: aCoords[0] });
            booking.distanceKm = dist;
            await booking.save();
          }
        }
      } catch (e) {
        request.log?.error?.('distance calc error', e?.message);
      }

      // create holding transaction
      await Transaction.create({ bookingId: booking._id, payerId: booking.customerId._id, payeeId: booking.artisanId._id, amount: booking.price || 0, status: 'holding', paymentGatewayRef: _g });

      // notify artisan
      await createNotification(request.server, booking.artisanId._id, { type: 'booking', title: 'New booking confirmed', body: `Booking ${booking._id} has been paid.`, data: { bookingId: booking._id, chatId: booking.chatId, email: booking.artisanId.email, sendEmail: true } });

      return reply.send({ success: true, data: booking });
    }

    return reply.code(400).send({ success: false, message: 'Unhandled status' });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: err.message });
  }
}

// Admin: reconcile pending transactions (created for quotes) by verifying with Paystack
const reconcilePendingQuoteTransactions = async (request, reply) => {
  const { olderThanMinutes = 5 } = request.body || {};
  const cutoff = new Date(Date.now() - (Number(olderThanMinutes) || 5) * 60 * 1000);
  const pending = await Transaction.find({ status: 'pending', quoteId: { $exists: true }, createdAt: { $lt: cutoff } }).limit(200);
  const results = [];
  for (const tx of pending) {
    try {
      // verify with paystack using paymentGatewayRef OR reference
      const ref = tx.paymentGatewayRef || tx.reference;
      if (!ref) { results.push({ tx: tx._id, ok: false, reason: 'no-ref' }); continue; }
      const res = await axios.get(`https://api.paystack.co/transaction/verify/${ref}`, { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` } });
      const status = res?.data?.data?.status;
      if (status === 'success') {
        // simulate webhook flow: create booking if needed
        const metadata = res.data.data.metadata || {};
        const qId = metadata.quoteId || tx.quoteId;
        const jId = metadata.jobId || metadata.job || null;
        if (qId) {
          const quote = await Quote.findById(qId);
          if (!quote) { results.push({ tx: tx._id, ok: false, reason: 'quote-not-found' }); continue; }
          const existingBooking = await Booking.findOne({ acceptedQuote: quote._id });
          if (existingBooking) {
            tx.bookingId = existingBooking._id; tx.status = 'holding'; await tx.save();
            results.push({ tx: tx._id, ok: true, booking: existingBooking._id, reused: true });
            continue;
          }
          const job = jId ? await Job.findById(jId) : await Job.findById(quote.jobId);
          const customerId = quote.customerId || (job ? job.clientId : null);
          const bookingPayload = { customerId, artisanId: quote.artisanId, service: (job && job.title) || quote.items?.[0]?.name || 'Service', schedule: (job && job.schedule) || new Date(), price: quote.total || 0, status: 'accepted', paymentStatus: 'paid', acceptedQuote: quote._id };
          const booking = await Booking.create(bookingPayload);
          tx.bookingId = booking._id; tx.status = 'holding'; tx.save().catch(()=>{});
          results.push({ tx: tx._id, ok: true, booking: booking._id, created: true });
        } else {
          results.push({ tx: tx._id, ok: false, reason: 'no-quote-in-metadata' });
        }
      } else {
        results.push({ tx: tx._id, ok: false, reason: `paystack-${status}` });
      }
    } catch (err) {
      results.push({ tx: tx._id, ok: false, reason: err.message });
    }
  }
  reply.send({ processed: results.length, results });
};
  export { reconcilePendingQuoteTransactions };
function haversineDistance(a, b) {
  const toRad = x => (x * Math.PI) / 180;
  const R = 6371; // km
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(sinDLat), Math.sqrt(1 - sinDLat));
  return Math.round(R * c * 100) / 100;
}
