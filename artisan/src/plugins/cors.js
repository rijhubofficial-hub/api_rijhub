import fastifyCors from '@fastify/cors';

export default async function corsPlugin(fastify, opts) {
  await fastify.register(fastifyCors, opts || { origin: '*' });
}
