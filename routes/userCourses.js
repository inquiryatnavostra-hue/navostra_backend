const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Course = require('../models/Course');
const jwt = require('jsonwebtoken');

// JWT auth middleware
const authMiddleware = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return res.status(401).json({ message: 'No token' });
    const token = authHeader.split(' ')[1];
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.userId = decoded.id;
        next();
    } catch {
        res.status(401).json({ message: 'Invalid token' });
    }
};

// Add course/lab/activity to cartCourses
router.post('/cart/:itemId', authMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.userId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        const itemId = req.params.itemId;

        // Check if item exists
        const item = await Course.findById(itemId);
        if (!item) return res.status(404).json({ message: 'Item not found' });

        // Check if already in cart
        if (!user.cartCourses.includes(itemId)) {
            user.cartCourses.push(itemId);
            await user.save();

            // Update cart last updated timestamp
            user.cartLastUpdated = new Date();
            await user.save();
        }

        // Populate cart items for response
        await user.populate({
            path: 'cartCourses',
            select: 'title description price thumbnailUrl field subfield level instructor status certificate duration labCategory labSubcategory'
        });

        res.json({
            message: 'Item added to cart',
            success: true,
            cartItems: user.cartCourses
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get all cart items for user with full data
router.get('/cart', authMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.userId).populate({
            path: 'cartCourses',
            select: 'title description price thumbnailUrl field subfield level instructor status certificate duration labCategory labSubcategory originalPrice'
        });

        if (!user) return res.status(404).json({ message: 'User not found' });

        // Transform the data to ensure consistent structure
        const cartItems = user.cartCourses.map(item => {
            const type = item.field === 'Labs' ? 'lab' :
                item.field === 'HandsOnActivities' ? 'activity' : 'course';

            // Safe instructor name extraction
            let instructorName = 'Instructor';
            if (item.instructor) {
                if (typeof item.instructor === 'object' && item.instructor.name) {
                    instructorName = item.instructor.name;
                } else if (typeof item.instructor === 'string') {
                    instructorName = item.instructor;
                }
            }

            return {
                _id: item._id,
                title: item.title || 'Untitled Item',
                description: item.description || 'No description available',
                price: item.price || 0,
                originalPrice: item.originalPrice || item.price || 0,
                thumbnailUrl: item.thumbnailUrl || '/assets/coursesimage/common.png',
                field: item.field || 'Course',
                subfield: item.subfield || '',
                level: item.level || 'Beginner',
                instructor: instructorName,
                status: item.status || 'Published',
                certificate: item.certificate || false,
                duration: item.duration || '',
                labCategory: item.labCategory || '',
                labSubcategory: item.labSubcategory || '',
                type: type,
                quantity: 1
            };
        });

        res.json(cartItems);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Remove item from cart
router.delete('/cart/:itemId', authMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.userId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        const itemId = req.params.itemId;
        user.cartCourses = user.cartCourses.filter(id => id.toString() !== itemId);

        // Update cart last updated timestamp
        user.cartLastUpdated = new Date();
        await user.save();

        res.json({
            message: 'Item removed from cart',
            success: true
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Clear entire cart
router.delete('/cart', authMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.userId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        user.cartCourses = [];

        // Update cart last updated timestamp
        user.cartLastUpdated = new Date();
        await user.save();

        res.json({
            message: 'Cart cleared successfully',
            success: true
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Sync localStorage cart to backend
router.post('/cart/sync', authMiddleware, async(req, res) => {
    try {
        const { cartItems } = req.body;
        const user = await User.findById(req.userId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        // Clear existing cart
        user.cartCourses = [];

        // Add valid items from localStorage to database
        for (const item of cartItems) {
            if (item._id && !item._id.startsWith('temp_')) {
                const courseExists = await Course.findById(item._id);
                if (courseExists) {
                    user.cartCourses.push(item._id);
                }
            }
        }

        // Update cart last updated timestamp
        user.cartLastUpdated = new Date();
        await user.save();

        res.json({
            message: 'Cart synced successfully',
            success: true,
            syncedItems: user.cartCourses.length
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get cart count
router.get('/cart/count', authMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.userId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        res.json({
            count: user.cartCourses.length
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;