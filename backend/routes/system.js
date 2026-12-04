const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const multer = require('multer');
const SystemSettings = require('../models/SystemSettings');
const { requireAuth, requireRole } = require('../middleware/auth');

// Store uploaded backup file in memory (cap size to avoid memory-exhaustion DoS)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const adminOnly = [requireAuth, requireRole('admin')];

// Secrets excluded from unencrypted selective exports.
const SENSITIVE_USER_FIELDS = ['password', 'resetPasswordOtp', 'resetPasswordExpires'];

// 1. SELECTIVE SYSTEM BACKUP  (admin only)
router.post('/backup', adminOnly, async (req, res) => {
  try {
    const { modelsToBackup } = req.body;

    if (!modelsToBackup || !Array.isArray(modelsToBackup) || modelsToBackup.length === 0) {
      return res.status(400).json({ message: "No models provided for backup." });
    }

    const backupData = {
      timestamp: new Date().toISOString(),
      system: "UB CCSD",
      data: {}
    };

    for (const requestedName of modelsToBackup) {
      const modelName=requestedName==='OfficeClosure'?'SystemSettings':requestedName;
      if (mongoose.modelNames().includes(modelName)) {
        const Model = mongoose.model(modelName);
        // Never export credential/secret fields (they live on the StaffAccount model).
        const projection = SENSITIVE_USER_FIELDS.map(f => '-' + f).join(' ');
        backupData.data[modelName] = await Model.find({}).select(projection);
      }
    }

    res.status(200).json(backupData);
  } catch (error) {
    console.error("Backup generation failed:", error);
    res.status(500).json({ message: "Server error during backup." });
  }
});

// 2. SYSTEM RESTORE  (admin only)
router.post('/restore', adminOnly, upload.single('backupFile'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "No backup file uploaded." });

    const backupContent = JSON.parse(req.file.buffer.toString());
    if(backupContent.format) return res.status(400).json({message:'Upload a selective JSON backup.'});
    const restored = await require('../utils/selectiveRestore').selectiveRestore(backupContent);
    res.status(200).json({ message: 'Selected collections restored successfully. Accounts were kept unchanged.', restored });

  } catch (error) {
    console.error("Restore failed:", error);
    res.status(400).json({ message: error.message || "Server error during restore." });
  }
});

// 3. SELECTIVE WIPE DATABASE  (admin only)
router.post('/wipe', adminOnly, async (req, res) => {
  try {
    const { modelsToWipe } = req.body;

    if (!modelsToWipe || !Array.isArray(modelsToWipe) || modelsToWipe.length === 0) {
      return res.status(400).json({ message: "No models provided for wiping." });
    }

    // HARD LOCK: never wipe the StaffAccount collection.
    const safeModelsToWipe = modelsToWipe.filter(modelName => !['StaffAccount', 'User', 'ClientAccount'].includes(modelName));

    for (const modelName of safeModelsToWipe) {
      if (mongoose.modelNames().includes(modelName)) {
        await mongoose.model(modelName).deleteMany({});
      }
    }

    res.status(200).json({ message: "Selected records wiped successfully. Users were kept safe." });
  } catch (error) {
    console.error("Wipe failed:", error);
    res.status(500).json({ message: "Failed to wipe database." });
  }
});

// GET system settings  (PUBLIC — the booking calendar needs business hours/closures config)
router.get('/settings', async (req, res) => {
  try {
    let settings = await SystemSettings.findOne();
    if (!settings) settings = await new SystemSettings().save();
    res.json(settings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT update system settings  (admin only)
router.put('/settings', adminOnly, async (req, res) => {
  try {
    const {
      businessHoursStart, businessHoursEnd, slotIntervalMinutes, workingDays,
      submissionLimitEnabled, maxActivePerService
    } = req.body;
    let settings = await SystemSettings.findOne();
    if (!settings) settings = new SystemSettings();
    if (businessHoursStart !== undefined) settings.businessHoursStart = Number(businessHoursStart);
    if (businessHoursEnd   !== undefined) settings.businessHoursEnd   = Number(businessHoursEnd);
    if (slotIntervalMinutes !== undefined) settings.slotIntervalMinutes = Number(slotIntervalMinutes);
    if (workingDays !== undefined) settings.workingDays = workingDays;
    if (submissionLimitEnabled !== undefined) settings.submissionLimitEnabled = Boolean(submissionLimitEnabled);
    if (maxActivePerService !== undefined) settings.maxActivePerService = Math.max(1, Number(maxActivePerService) || 1);
    const error = require('../utils/bookingSettings').settingsError(settings);
    if (error) return res.status(400).json({ message: error });
    await settings.save();
    res.json(settings);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;
