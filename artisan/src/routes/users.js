import { getAllUsers, getUserById, getMyProfile, createUser, deleteProfileImage, updateMyProfile } from '../controllers/userController.js';
import upload from '../middlewares/upload.js';
import { verifyJWT } from '../middlewares/auth.js';

export default async function usersRoutes(fastify, opts) {
  const idParams = {
    params: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string', pattern: '^[0-9a-fA-F]{24}$' } },
    },
  };

  const createUserSchema = {
    body: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        name: { type: 'string' },
        email: { type: 'string', format: 'email' },
        password: { type: 'string', minLength: 6 },
      },
    },
  };

  // explicit endpoints for the authenticated user's profile
  fastify.get('/me', { preHandler: verifyJWT }, getMyProfile);

  fastify.get('/profile', { preHandler: verifyJWT }, getMyProfile);

  // Update authenticated user's profile (accepts JSON or multipart/form-data with `profileImage` file)
  fastify.put('/me', { preHandler: [verifyJWT, upload] }, updateMyProfile);

  fastify.get('/', getAllUsers);
  fastify.get('/:id', { schema: idParams }, getUserById);
  fastify.post('/', { schema: createUserSchema }, createUser);
  fastify.delete('/profile-image', { preHandler: verifyJWT }, deleteProfileImage);
}
