import fp from 'fastify-plugin';
import Chat from '../models/Chat.js';
import { Server as IOServer } from 'socket.io';

export default fp(async function socketPlugin(fastify, opts) {
  // Create a Socket.IO server attached to the Fastify underlying http server
  // Ensure fastify-jwt is registered before this plugin so we can verify tokens
  const io = new IOServer(fastify.server, { cors: { origin: '*' } });
  // attach to fastify instance for other code to use
  fastify.decorate('io', io);

  io.on('connection', async (socket) => {
    try {
      const token = socket.handshake?.auth?.token;
      if (!token) {
        socket.disconnect(true);
        return;
      }

      let decoded;
      try {
        decoded = await fastify.jwt.verify(token);
      } catch (err) {
        socket.disconnect(true);
        return;
      }

      const userId = String(decoded?.id || decoded?.userId || decoded?._id);
      socket.data.userId = userId;
      socket.join(userId);

      const isParticipant = (thread, uid) => (thread?.participants || []).map(String).includes(String(uid));

      socket.on('join', async (payload, cb) => {
        const { threadId } = payload || {};
        if (!threadId) return cb?.({ success: false, message: 'threadId required' });
        const thread = await Chat.findById(threadId);
        if (!thread) return cb?.({ success: false, message: 'thread not found' });
        if (!isParticipant(thread, userId)) return cb?.({ success: false, message: 'not a participant' });
        socket.join(threadId);
        return cb?.({ success: true });
      });

      socket.on('leave', (payload, cb) => {
        const { threadId } = payload || {};
        if (!threadId) return cb?.({ success: false });
        socket.leave(threadId);
        return cb?.({ success: true });
      });

      socket.on('message', async (payload, cb) => {
        const { threadId, text, meta } = payload || {};
        if (!threadId || !text) return cb?.({ success: false, message: 'threadId and text required' });
        const thread = await Chat.findById(threadId);
        if (!thread) return cb?.({ success: false, message: 'thread not found' });
        if (!isParticipant(thread, userId)) return cb?.({ success: false, message: 'not a participant' });

        const msg = { senderId: userId, message: text, timestamp: new Date(), seen: false };
        if (meta) msg.meta = meta;
        thread.messages.push(msg);
        await thread.save();

        io.to(threadId).emit('message', { threadId, message: msg });
        for (const p of thread.participants) {
          io.to(String(p)).emit('thread_message', { threadId, message: msg });
        }

        return cb?.({ success: true, data: msg });
      });

      socket.on('typing', (payload) => {
        const { threadId, typing } = payload || {};
        if (!threadId) return;
        io.to(threadId).emit('typing', { threadId, userId, typing });
      });

      socket.on('read', async (payload, cb) => {
        const { threadId, messageIds } = payload || {};
        if (!threadId || !Array.isArray(messageIds)) return cb?.({ success: false });
        const thread = await Chat.findById(threadId);
        if (!thread) return cb?.({ success: false });
        thread.messages.forEach((m) => { if (messageIds.includes(String(m._id))) m.seen = true; });
        await thread.save();
        io.to(threadId).emit('read', { threadId, messageIds, userId });
        return cb?.({ success: true });
      });

      socket.on('disconnect', () => {
        socket.leave(userId);
      });

    } catch (err) {
      fastify.log?.error?.(err);
      try { socket.disconnect(true); } catch (e) {}
    }
  });
});