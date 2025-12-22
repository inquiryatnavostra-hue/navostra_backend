const express = require('express');
const router = express.Router();
const Course = require('../models/Course');
const User = require('../models/User');

// Public: Get all published/admin-created courses
router.get('/', async (req, res) => {
  try {
    // Only show published courses created by admin
    const admin = await User.findOne({ email: 'admin@navostra.com' });
    if (!admin) return res.json([]);
    const courses = await Course.find({ createdBy: admin._id });
    res.json(courses);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get a single course by ID
router.get('/:id', async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    res.json(course);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
