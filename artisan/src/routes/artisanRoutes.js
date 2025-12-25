import {
  createArtisan,
  getArtisan,
  listArtisans,
  updateArtisan,
} from '../controllers/artisanController.js';
import { verifyJWT } from '../middlewares/auth.js';
import upload from '../middlewares/upload.js';

export default async function artisanRoutes(fastify, opts) {
  const idParams = {
    type: 'object',
    properties: {
      id: { type: 'string', pattern: '^[0-9a-fA-F]{24}$' },
    },
    required: ['id'],
  };

  const listQuery = {
    type: 'object',
    properties: {
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1 },
      trade: { type: 'string' },
      sortBy: { type: 'string' },
      // search params
      lat: { type: 'number' },
      lon: { type: 'number' },
      radiusKm: { type: 'number' },
      location: { type: 'string' },
      q: { type: 'string' },
    },
  };

  const pricingSchema = {
    type: 'object',
    properties: {
      perHour: { type: 'number' },
      perJob: { type: 'number' },
    },
    additionalProperties: false,
  };

  const portfolioItem = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      description: { type: 'string' },
      images: { type: 'array', items: { type: 'string', format: 'uri' } },
      beforeAfter: { type: 'boolean' },
    },
  };

  const createBody = {
    type: 'object',
    properties: {
      userId: { type: 'string', pattern: '^[0-9a-fA-F]{24}$' },
      trade: { type: 'array', items: { type: 'string' }, minItems: 1 },
      experience: { type: 'number' },
      certifications: { type: 'array', items: { type: 'string' } },
      bio: { type: 'string' },
      portfolio: { type: 'array', items: portfolioItem },
      serviceArea: {
        type: 'object',
        properties: {
          address: { type: 'string' },
          coordinates: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
          radius: { type: 'number' },
        },
      },
      pricing: pricingSchema,
      availability: { type: 'array', items: { type: 'string' } },
    },
    required: ['trade', 'experience'],
    additionalProperties: false,
  };

  const updateBody = {
    type: 'object',
    properties: {
      trade: { type: 'array', items: { type: 'string' }, minItems: 1 },
      experience: { type: 'number' },
      certifications: { type: 'array', items: { type: 'string' } },
      bio: { type: 'string' },
      portfolio: { type: 'array', items: portfolioItem },
      serviceArea: {
        type: 'object',
        properties: {
          address: { type: 'string' },
          coordinates: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
          radius: { type: 'number' },
        },
      },
      pricing: pricingSchema,
      availability: { type: 'array', items: { type: 'string' } },
    },
    additionalProperties: false,
  };

  fastify.get('/', { schema: { querystring: listQuery } }, listArtisans);
  fastify.get('/search', { schema: { querystring: listQuery } }, async (request, reply) => {
    const { searchArtisans } = await import('../controllers/artisanController.js');
    return searchArtisans(request, reply);
  });
  fastify.put('/me', { preHandler: verifyJWT }, async (request, reply) => {
    const { updateMyArtisanProfile } = await import('../controllers/artisanController.js');
    return updateMyArtisanProfile(request, reply);
  });
  // Accept multipart/form-data for portfolio images; upload middleware will populate `request.uploadedFiles`
  fastify.post('/', { preHandler: [verifyJWT, upload], schema: { body: createBody } }, createArtisan);
  fastify.get('/:id', { schema: { params: idParams } }, getArtisan);
  fastify.put('/:id', { preHandler: verifyJWT, schema: { params: idParams, body: updateBody } }, updateArtisan);
}
