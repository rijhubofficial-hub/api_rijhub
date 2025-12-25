import JobCategory from '../models/JobCategory.js';

export async function createCategory(request, reply) {
  try {
    const { name, slug, description } = request.body || {};
    if (!name) return reply.code(400).send({ success: false, message: 'Name required' });
    const cat = await JobCategory.create({ name, slug, description });
    return reply.code(201).send({ success: true, data: cat });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(400).send({ success: false, message: err.message });
  }
}

export async function listCategories(request, reply) {
  try {
    const cats = await JobCategory.find().sort({ name: 1 });
    return reply.send({ success: true, data: cats });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to list categories' });
  }
}

export async function getCategory(request, reply) {
  try {
    const cat = await JobCategory.findById(request.params.id);
    if (!cat) return reply.code(404).send({ success: false, message: 'Not found' });
    return reply.send({ success: true, data: cat });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to get category' });
  }
}

export async function updateCategory(request, reply) {
  try {
    const cat = await JobCategory.findById(request.params.id);
    if (!cat) return reply.code(404).send({ success: false, message: 'Not found' });
    const { name, slug, description } = request.body || {};
    if (name !== undefined) cat.name = name;
    if (slug !== undefined) cat.slug = slug;
    if (description !== undefined) cat.description = description;
    await cat.save();
    return reply.send({ success: true, data: cat });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to update category' });
  }
}

export async function deleteCategory(request, reply) {
  try {
    const cat = await JobCategory.findByIdAndDelete(request.params.id);
    if (!cat) return reply.code(404).send({ success: false, message: 'Not found' });
    return reply.send({ success: true, message: 'Category removed' });
  } catch (err) {
    request.log?.error?.(err);
    return reply.code(500).send({ success: false, message: 'Failed to delete category' });
  }
}
