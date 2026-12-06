const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const StaffAccount = require('../models/StaffAccount');
const { requireAuth, requireRole } = require('../middleware/auth');

// @route   GET /api/users   (admin only — staff directory)
router.get('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const users = await StaffAccount.find().select('-password -resetPasswordOtp -resetPasswordExpires');
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: "Server Error fetching users" });
  }
});

// @route   GET /api/users/assignable   (any authenticated staff)
// Minimal staff list for the case-reassignment dropdown. Unlike the full admin
// directory (GET /), this returns only _id, name and role — no emails or account
// fields — so counsellors can reassign cases without access to the full directory.
router.get('/assignable', requireAuth, async (req, res) => {
  try {
    const staff = await StaffAccount.find({role:{$in:['admin','counsellor']}}).select('name role assignedDepartments');
    res.json(staff);
  } catch (error) {
    res.status(500).json({ message: "Server Error fetching assignable staff" });
  }
});

// @route   POST /api/users/register   (admin only — create staff account)
router.post('/register', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { name, email, password, role, assignedDepartments } = req.body;

    if (!password || String(password).length < 8) {
      return res.status(400).json({ message: "Password must be at least 8 characters." });
    }

    const existingUser = await StaffAccount.findOne({ email: String(email || '').toLowerCase() });
    if (existingUser) {
      return res.status(400).json({ message: "Email already in use" });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const newUser = new StaffAccount({
      name,
      email,
      password: hashedPassword,
      role,
      assignedDepartments: assignedDepartments || []
    });

    await newUser.save();
    res.status(201).json({ message: "Account created successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server Error creating user" });
  }
});

// @route   PUT /api/users/:id
// Admins may edit anyone. A non-admin may edit ONLY their own account, and
// may NOT change privilege-relevant fields (role, assignedDepartments).
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const isSelf = String(req.user.id) === String(req.params.id);
    if (!isAdmin && !isSelf) {
      return res.status(403).json({ message: "Forbidden: you can only edit your own account" });
    }

    const { name, email, password, newPassword, currentPassword, role, assignedDepartments, notificationPreferences } = req.body;

    let user = await StaffAccount.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "Staff account not found" });

    const passwordInput = newPassword || password;
    const changesEmail = typeof email === 'string' && email.trim().toLowerCase() !== user.email;
    const changesPassword = typeof passwordInput === 'string' && passwordInput.trim() !== '';
    if (isSelf && (changesEmail || changesPassword) &&
        (typeof currentPassword !== 'string' || !await bcrypt.compare(currentPassword, user.password))) {
      return res.status(403).json({ message: 'Enter your current password to change your email or password.' });
    }

    const updateData = {};

    // Identity fields
    if (name) updateData.name = name;
    if (email) updateData.email = email;

    // Privilege-relevant fields — ADMIN ONLY (blocks self-escalation)
    if (isAdmin) {
      if (role) updateData.role = role;
      if (assignedDepartments) updateData.assignedDepartments = assignedDepartments;
    }

    // Notification preferences (merge so partial updates don't wipe others)
    if (notificationPreferences !== undefined) {
      updateData.notificationPreferences = {
        ...(user.notificationPreferences ? user.notificationPreferences.toObject() : {}),
        ...notificationPreferences,
      };
    }

    // Password (admin dashboard sends 'password'; profile page sends 'newPassword')
    if (passwordInput && String(passwordInput).trim() !== "") {
      if (String(passwordInput).length < 8) {
        return res.status(400).json({ message: "Password must be at least 8 characters." });
      }
      const salt = await bcrypt.genSalt(10);
      updateData.password = await bcrypt.hash(passwordInput, salt);
    }

    const updatedUser = await StaffAccount.findByIdAndUpdate(
      req.params.id,
      { $set: updateData, ...((changesEmail || changesPassword) ? { $inc: { authVersion: 1 } } : {}) },
      { new: true, runValidators: true }
    ).select('-password -resetPasswordOtp -resetPasswordExpires');

    res.json({
      message: "Update successful",
      user: updatedUser
    });

  } catch (error) {
    console.error("Update error:", error);
    res.status(500).json({ message: "Server Error updating user" });
  }
});

// @route   DELETE /api/users/:id   (admin only)
router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    // Actual deletion only: case assignment IDs, saved names and histories stay.
    const deleted = await StaffAccount.findByIdAndDelete(req.params.id);
    if(!deleted) return res.status(404).json({message:'Staff account not found.'});
    res.json({ message: "Staff account deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server Error deleting user" });
  }
});

module.exports = router;
