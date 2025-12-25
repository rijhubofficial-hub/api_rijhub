import { registerUser, loginUser, guestLogin, googleCallback, oauthGoogle } from '../controllers/authController.js';
import cloudinaryStream from '../middlewares/cloudinaryStream.js';

export default async function (fastify, opts) {
  const registerSchema = {
    body: {
      type: 'object',
      required: ['email'],
      properties: {
        name: { type: 'string' },
        email: { type: 'string', format: 'email' },
        password: { type: 'string', minLength: 6 },
        googleIdToken: { type: 'string' }
      },
    },
  };

  const loginSchema = {
    body: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email' },
        password: { type: 'string' },
      },
    },
  };

  // Registration may be JSON (normal users) or multipart (with profile image).
  // Do not run the global `cloudinaryStream` middleware here because non-multipart
  // requests (JSON admin registrations) will cause multipart parser errors.
  // The controller `registerUser` already handles optional multipart parsing itself.
  fastify.post('/register', { schema: registerSchema }, registerUser);
  fastify.post('/login', { schema: loginSchema }, loginUser);
  fastify.post('/guest', guestLogin);
  fastify.post('/oauth/google', { schema: { body: { type: 'object', required: ['idToken'], properties: { idToken: { type: 'string' } } } } }, oauthGoogle);
  fastify.get('/google/callback', googleCallback);
  // Verify token and return decoded payload (protected)
  fastify.get(
    '/verify',
    {
      preHandler: async (request, reply) => {
        try {
          await request.jwtVerify();
        } catch (err) {
          return reply.code(401).send({ message: 'Unauthorized' });
        }
      },
    },
    async (request, reply) => {
      return reply.send({ success: true, payload: request.user });
    }
  );
}
