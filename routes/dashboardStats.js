const express = require('express');
const router = express.Router();
const Course = require('../models/Course');
const User = require('../models/User');

// Get dashboard statistics
router.get('/stats', async(req, res) => {
    try {
        // Count courses by type
        const labsCount = await Course.countDocuments({
            field: 'Labs',
            status: 'Published',
            showOnUserSide: true
        });

        const coursesCount = await Course.countDocuments({
            field: 'Courses',
            status: 'Published',
            showOnUserSide: true
        });

        const projectsCount = await Course.countDocuments({
            field: 'HandsOnActivities',
            status: 'Published',
            showOnUserSide: true
        });

        // Count active users (users who have purchased at least one course)
        const activeUsersCount = await User.countDocuments({
            purchasedCourses: { $exists: true, $ne: [] }
        });

        res.json({
            labs: labsCount,
            courses: coursesCount,
            projects: projectsCount,
            users: activeUsersCount
        });
    } catch (err) {
        console.error('Error fetching dashboard stats:', err);
        res.status(500).json({ error: 'Failed to fetch dashboard statistics' });
    }
});

module.exports = router;