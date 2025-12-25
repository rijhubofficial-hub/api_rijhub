import { adminOverview, listUsers, updateUserRole, createAdmin, centralFeed } from '../controllers/adminController.js';
import { adminListJobs } from '../controllers/adminController.js';
import { verifyJWT } from '../middlewares/auth.js';
import { requireRole } from '../middlewares/roles.js';

export default async function adminRoutes(fastify, opts) {
  // In a real app you'd check req.user.role === 'admin'
  const idParams = { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[0-9a-fA-F]{24}$' } } } };

  const roleSchema = { body: { type: 'object', required: ['role'], properties: { role: { type: 'string', enum: ['user', 'artisan', 'admin'] } } } };

  fastify.get('/overview', { preHandler: verifyJWT }, adminOverview);
  // Central aggregated feed for dashboards (role-aware)
  fastify.get('/central', { preHandler: verifyJWT }, centralFeed);
  fastify.get('/users', { preHandler: verifyJWT }, listUsers);
  // Admin: list all jobs with filters and aggregation
  fastify.get('/jobs', { preHandler: [verifyJWT, requireRole('admin')] }, adminListJobs);
  fastify.put('/users/:id/role', { preHandler: verifyJWT, schema: { ...idParams, ...roleSchema } }, updateUserRole);

  // create admin (protected) - only existing admins can create other admins
  const createAdminSchema = {
    body: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        name: { type: 'string' },
        email: { type: 'string', format: 'email' },
        password: { type: 'string', minLength: 6 },
        permissions: { type: 'object' },
      },
    },
  };

  fastify.post('/create', { preHandler: [verifyJWT, requireRole('admin')], schema: createAdminSchema }, createAdmin);
}
