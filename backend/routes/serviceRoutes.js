const express = require('express');
const router = express.Router();
const Service = require('../models/Service');
const upload = require('../middleware/upload');
const cloudinary = require('cloudinary').v2;
const { requireAuth, requireRole } = require('../middleware/auth');

const adminOnly = [requireAuth, requireRole('admin')];
const { normalizeNameFields } = require('../utils/formValidation');
const serviceFieldPolicy = import('../utils/serviceProfileFields.mjs');
const fieldKeys = import('../utils/serviceFieldKeys.mjs');

// GET all services (PUBLIC)
router.get('/', async (req, res) => {
  try {
    const services = await Service.find();
    res.json(services);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST a new service with IMAGE UPLOAD (admin only)
router.post('/', adminOnly, upload.single('image'), async (req, res) => {
  try {
    const { cleanServiceFields, withAppointmentFields } = await serviceFieldPolicy;
    const { stableFields } = await fieldKeys;
    const scheduled = req.body.requiresScheduling === 'true';
    const definition = stableFields(withAppointmentFields(cleanServiceFields(normalizeNameFields((typeof req.body.fields === 'string' ? JSON.parse(req.body.fields) : req.body.fields) || []), req.body.name), scheduled));
    const imageUrl = req.file ? req.file.path : req.body.image;

    const service = new Service({
      name: req.body.name,
      description: req.body.description,
      status: "Inactive",
      image: imageUrl,
      requiresScheduling: scheduled,
      fields: definition.fields,
      nextFieldNumber: definition.nextFieldNumber,
    });

    const newService = await service.save();
    res.status(201).json(newService);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE a service (admin only)
router.delete('/:id', adminOnly, async (req, res) => {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }

    if (service.image && service.image.includes('cloudinary')) {
      const parts = service.image.split('/');
      const filename = parts.pop().split('.')[0];
      const folder = parts.pop();
      const publicId = `${folder}/${filename}`;
      await cloudinary.uploader.destroy(publicId);
    }

    await Service.findByIdAndDelete(req.params.id);
    res.json({ message: 'Service and Cloudinary image deleted successfully' });
  } catch (err) {
    console.error("Delete Error:", err.message);
    res.status(500).json({ message: err.message });
  }
});

// PATCH (Update) a service (admin only)
router.patch('/:id', adminOnly, upload.single('image'), async (req, res) => {
  try {
    const { cleanServiceFields, withAppointmentFields } = await serviceFieldPolicy;
    const existing = await Service.findById(req.params.id).select('name fields archivedFields nextFieldNumber requiresScheduling __v');
    if (!existing) return res.status(404).json({ message: 'Service not found' });
    const updateData = {};
    if (req.body.name) updateData.name = req.body.name;
    if (req.body.description) updateData.description = req.body.description;
    if (req.body.requiresScheduling !== undefined) {
      updateData.requiresScheduling = req.body.requiresScheduling === 'true';
    }
    if (req.body.status) updateData.status = req.body.status;
    if (req.body.fields || req.body.requiresScheduling !== undefined) {
      const { stableFields } = await fieldKeys;
      const suppliedFields = req.body.fields === undefined ? existing.fields : (typeof req.body.fields === 'string'
        ? JSON.parse(req.body.fields)
        : req.body.fields);
      const definition = stableFields(withAppointmentFields(cleanServiceFields(normalizeNameFields(suppliedFields), req.body.name || existing.name), updateData.requiresScheduling ?? existing.requiresScheduling), { nextFieldNumber: existing.nextFieldNumber, existing: existing.fields });
      updateData.fields = definition.fields;
      updateData.nextFieldNumber = definition.nextFieldNumber;
      const { archiveRemovedFields } = await import('../utils/archiveServiceFields.mjs');
      updateData.archivedFields = archiveRemovedFields(existing.fields, definition.fields, existing.archivedFields);
    }
    if (req.file) {
      updateData.image = req.file.path;
    }

    const updatedService = await Service.findOneAndUpdate(
      { _id: req.params.id, __v: existing.__v },
      { $set: updateData, $inc: { __v: 1 } },
      { returnDocument: 'after' }
    );

    if (!updatedService) {
      return res.status(409).json({ message: 'This service changed while you were saving. Reload it and try again.' });
    }
    res.json(updatedService);
  } catch (err) {
    console.error("Patch Error:", err.message);
    res.status(400).json({ message: err.message });
  }
});

// GET a single service by ID (PUBLIC)
router.get('/:id', async (req, res) => {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }
    res.json(service);
  } catch (error) {
    res.status(500).json({ message: "Server error fetching service" });
  }
});

module.exports = router;
