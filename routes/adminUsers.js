const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Course = require('../models/Course');
const jwt = require('jsonwebtoken');

// Admin middleware
const adminMiddleware = async(req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.id);

        if (!user || user.role !== 'admin') {
            return res.status(403).json({ message: 'Admin access required' });
        }

        req.userId = decoded.id;
        next();
    } catch (error) {
        return res.status(401).json({ message: 'Invalid token' });
    }
};

// Get all users with complete cart information
router.get('/', adminMiddleware, async(req, res) => {
    try {
        const users = await User.find({}, '-password')
            .sort({ createdAt: -1 })
            .populate('purchasedCourses', 'title price field thumbnailUrl level instructor')
            .populate({
                path: 'cartCourses',
                select: 'title description price thumbnailUrl field subfield level instructor status certificate duration labCategory labSubcategory'
            });

        // Add cart statistics to each user
        const usersWithCartStats = users.map(user => ({
            ...user.toObject(),
            cartItemCount: user.cartCourses.length,
            cartTotal: user.cartCourses.reduce((sum, item) => sum + (item.price || 0), 0)
        }));

        res.json(usersWithCartStats);
    } catch (err) {
        console.error('Error fetching users:', err);
        res.status(500).json({ error: err.message });
    }
});

// Get user count
router.get('/count', adminMiddleware, async(req, res) => {
    try {
        const count = await User.countDocuments();
        res.json({ count });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get user's purchased courses
router.get('/:id/courses', adminMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.params.id).populate({
            path: 'purchasedCourses',
            select: 'title description price thumbnailUrl field subfield level instructor status certificate duration',
            options: { sort: { createdAt: -1 } }
        });

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.json(user.purchasedCourses);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get user's cart items with full details
router.get('/:id/cart', adminMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.params.id).populate({
            path: 'cartCourses',
            select: 'title description price thumbnailUrl field subfield level instructor status certificate duration labCategory labSubcategory'
        });

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        // Transform cart items with type information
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
                ...item.toObject(),
                instructor: instructorName,
                type: type
            };
        });

        res.json(cartItems);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Remove item from user's cart (Admin function)
router.delete('/:userId/cart/:itemId', adminMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.params.userId);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        user.cartCourses = user.cartCourses.filter(id => id.toString() !== req.params.itemId);
        await user.save();

        res.json({
            message: 'Item removed from user cart successfully',
            remainingItems: user.cartCourses.length
        });
    } catch (err) {
        console.error('Error removing item from user cart:', err);
        res.status(500).json({ error: err.message });
    }
});

// Clear user's entire cart (Admin function)
router.delete('/:userId/cart', adminMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.params.userId);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const clearedCount = user.cartCourses.length;
        user.cartCourses = [];
        await user.save();

        res.json({
            message: 'User cart cleared successfully',
            clearedItems: clearedCount
        });
    } catch (err) {
        console.error('Error clearing user cart:', err);
        res.status(500).json({ error: err.message });
    }
});

// Update user
router.put('/:id', adminMiddleware, async(req, res) => {
    try {
        const { name, email, role, contactNumber, address, schoolCollege, qualification, fatherName, motherName } = req.body;

        const updatedUser = await User.findByIdAndUpdate(
            req.params.id, {
                name,
                email,
                role,
                contactNumber,
                address,
                schoolCollege,
                qualification,
                fatherName,
                motherName
            }, { new: true, runValidators: true }
        ).select('-password');

        if (!updatedUser) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.json(updatedUser);
    } catch (err) {
        console.error('Error updating user:', err);

        if (err.code === 11000) {
            return res.status(400).json({ error: 'Email already exists' });
        }

        res.status(500).json({ error: err.message });
    }
});

// Delete user by ID
router.delete('/:id', adminMiddleware, async(req, res) => {
    try {
        const user = await User.findByIdAndDelete(req.params.id);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.json({
            message: 'User deleted successfully',
            deletedUser: {
                id: user._id,
                name: user.name,
                email: user.email
            }
        });
    } catch (err) {
        console.error('Error deleting user:', err);
        res.status(500).json({ error: err.message });
    }
});

// Get user statistics including cart info
router.get('/:id/stats', adminMiddleware, async(req, res) => {
    try {
        const user = await User.findById(req.params.id)
            .populate('purchasedCourses')
            .populate('cartCourses');

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const stats = {
            totalCourses: user.purchasedCourses.length,
            cartItems: user.cartCourses.length,
            cartValue: user.cartCourses.reduce((total, item) => total + (item.price || 0), 0),
            coursesInProgress: user.courseProgress.length,
            totalSpent: user.purchasedCourses.reduce((total, course) => total + (course.price || 0), 0),
            joinedDate: user.createdAt,
            cartBreakdown: {
                courses: user.cartCourses.filter(item => item.field === 'Courses').length,
                labs: user.cartCourses.filter(item => item.field === 'Labs').length,
                activities: user.cartCourses.filter(item => item.field === 'HandsOnActivities').length
            }
        };

        res.json(stats);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get cart analytics across all users
router.get('/analytics/carts', adminMiddleware, async(req, res) => {
    try {
        const users = await User.find().populate('cartCourses');

        const analytics = {
            totalUsers: users.length,
            usersWithCarts: users.filter(user => user.cartCourses.length > 0).length,
            totalCartItems: users.reduce((sum, user) => sum + user.cartCourses.length, 0),
            totalCartValue: users.reduce((sum, user) => sum + user.cartCourses.reduce((itemSum, item) => itemSum + (item.price || 0), 0), 0),
            averageCartValue: 0,
            cartBreakdown: {
                courses: 0,
                labs: 0,
                activities: 0
            }
        };

        // Calculate breakdown
        users.forEach(user => {
            user.cartCourses.forEach(item => {
                if (item.field === 'Courses') analytics.cartBreakdown.courses++;
                else if (item.field === 'Labs') analytics.cartBreakdown.labs++;
                else if (item.field === 'HandsOnActivities') analytics.cartBreakdown.activities++;
            });
        });

        analytics.averageCartValue = analytics.usersWithCarts > 0 ?
            analytics.totalCartValue / analytics.usersWithCarts :
            0;

        res.json(analytics);
    } catch (err) {
        console.error('Error fetching cart analytics:', err);
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;