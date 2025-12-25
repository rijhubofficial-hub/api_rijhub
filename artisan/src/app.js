import mongoose from 'mongoose';
import fastifyCors from '@fastify/cors';
import jwtPlugin from './plugins/jwt.js';
import fastifyMultipart from '@fastify/multipart';
import fastifyRawBody from 'fastify-raw-body';
// import cors from "cors";

import connectDB from './config/db.js';
import fs from 'fs/promises';
import authRoutes from './routes/authRoutes.js';
import artisanRoutes from './routes/artisanRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import socketPlugin from './plugins/socket.js';
import kycRoutes from './routes/kycRoutes.js';
import locationsRoutes from './routes/locationsRoutes.js';
import walletRoutes from './routes/walletRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
import usersRoutes from './routes/users.js';  
import { startAutoCancel } from './utils/autoCancel.js';
import jobRoutes from './routes/jobRoutes.js';
import jobCategoryRoutes from './routes/jobCategoryRoutes.js';
import adRoutes from './routes/adRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';

export default async function app(fastify, opts) {
  // Connect MongoDB (don't block app startup if DB is slow/unreachable)
  // connectDB will log and exit on fatal errors; here we start it but don't await
  connectDB()
  .then(() => fastify.log.info('MongoDB connection initiated')).catch(err => fastify.log.error(err));

  // Register plugins
  await fastify.register(fastifyCors, { 
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'] });
  await fastify.register(jwtPlugin);
  await fastify.register(fastifyMultipart,{
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB file size limit
  });
  // Register raw body parser so webhooks (Paystack) can validate signatures against raw payload
  await fastify.register(fastifyRawBody, {
    field: 'rawBody',
    global: false,
    encoding: 'utf8',
    runFirst: true,
  });

  // Register socket.io plugin (requires fastify-jwt to be available)
  await fastify.register(socketPlugin);

  // Register routes
  // fastify.register(authRoutes, { prefix: 'api/auth' });
  // fastify.register(artisanRoutes, { prefix: 'api/artisans' });
  // fastify.register(bookingRoutes, { prefix: 'api/bookings' });
  // fastify.register(chatRoutes, { prefix: 'api/chat' });
  // fastify.register(kycRoutes, { prefix: 'api/kyc' });
  // fastify.register(locationsRoutes, { prefix: 'api/locations' });
  // fastify.register(walletRoutes, { prefix: 'api/wallet' });
  // fastify.register(paymentRoutes, { prefix: 'api/payments' });
  // fastify.register(reviewRoutes, { prefix: 'api/reviews' });
  // fastify.register(adminRoutes, { prefix: 'api/admin' });
  // fastify.register(usersRoutes, { prefix: 'api/users' });
  // fastify.register(jobRoutes, { prefix: 'api/jobs' });
  fastify.register(authRoutes, { prefix: '/api/auth' });
  fastify.register(artisanRoutes, { prefix: '/api/artisans' });
  fastify.register(bookingRoutes, { prefix: '/api/bookings' });
  fastify.register(chatRoutes, { prefix: '/api/chat' });
  fastify.register(kycRoutes, { prefix: '/api/kyc' });
  fastify.register(locationsRoutes, { prefix: '/api/locations' });
  fastify.register(walletRoutes, { prefix: '/api/wallet' });
  fastify.register(paymentRoutes, { prefix: '/api/payments' });
  fastify.register(reviewRoutes, { prefix: '/api/reviews' });
  fastify.register(adminRoutes, { prefix: '/api/admin' });
  fastify.register(usersRoutes, { prefix: '/api/users' });
  fastify.register(jobRoutes, { prefix: '/api/jobs' });
  fastify.register(jobCategoryRoutes, { prefix: '/api/job-categories' });
  // Notifications
  fastify.register(notificationRoutes, { prefix: '/api/notifications' });
  // Ads / announcements
  fastify.register(adRoutes, { prefix: '/api/ads' });
  // Expose under announcements as well: /api/announcements/ads
  fastify.register(adRoutes, { prefix: '/api/announcements/ads' });

  // Serve project API documentation (Markdown)
  fastify.get('/docs', async (request, reply) => {
    try {
      const md = await fs.readFile(new URL('../API_DOCS.md', import.meta.url), 'utf8');
      reply.header('Content-Type', 'text/markdown; charset=utf-8').send(md);
    } catch (err) {
      fastify.log.error({ err }, 'Failed to read API_DOCS.md');
      reply.code(500).send({ error: 'API docs not available' });
    }
  });

  // Start background auto-cancel job (unpaid bookings)
  try {
    startAutoCancel(fastify);
  } catch (err) {
    fastify.log?.error?.('failed to start auto-cancel', err);
  }
}
