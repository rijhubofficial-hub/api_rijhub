import Transaction from '../models/Transaction.js';

export async function listTransactions(request, reply) {
  try {
    const { page = 1, limit = 20, status } = request.query || {};
    const q = {};
    if (status) q.status = status;
    const txs = await Transaction.find(q)
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .sort({ createdAt: -1 });
    return reply.send({ success: true, data: txs });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to list transactions' });
  }
}

export async function getTransaction(request, reply) {
  try {
    const tx = await Transaction.findById(request.params.id);
    if (!tx) return reply.code(404).send({ success: false, message: 'Not found' });
    return reply.send({ success: true, data: tx });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to get transaction' });
  }
}

export async function createTransaction(request, reply) {
  try {
    const payload = request.body || {};
    const tx = await Transaction.create(payload);
    return reply.code(201).send({ success: true, data: tx });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(400).send({ success: false, message: err.message });
  }
}
