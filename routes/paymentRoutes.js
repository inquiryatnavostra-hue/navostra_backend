const express = require('express');
const router = express.Router();
const Razorpay = require('razorpay');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const Course = require('../models/Course');
const User = require('../models/User');

// Initialize Razorpay
const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
});

// Middleware: User authentication
function authenticateUser(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer '))
        return res.status(401).json({ message: 'No token' });

    const token = authHeader.split(' ')[1];
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.userId = decoded.id;
        next();
    } catch (err) {
        res.status(401).json({ message: 'Invalid token' });
    }
}

// 1. Create Order
router.post('/create-order', authenticateUser, async(req, res) => {
    try {
        const { courseId } = req.body;
        const userId = req.userId;

        // Get course details
        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        // Calculate final price with discount
        const finalAmount = course.discount > 0 ?
            course.price * (1 - course.discount / 100) :
            course.price;

        // Create Razorpay order
        const options = {
            amount: finalAmount * 100, // Convert to paise
            currency: 'INR',
            receipt: `receipt_${Date.now()}`,
            notes: {
                courseId: courseId,
                userId: userId,
                courseTitle: course.title,
                discount: course.discount
            }
        };

        const order = await razorpay.orders.create(options);

        res.status(200).json({
            success: true,
            order: {
                id: order.id,
                amount: order.amount,
                currency: order.currency,
                receipt: order.receipt
            },
            course: {
                id: course._id,
                title: course.title,
                price: course.price,
                discount: course.discount,
                finalAmount: finalAmount
            }
        });
    } catch (error) {
        console.error('Create order error:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'Failed to create order'
        });
    }
});

// 2. Verify Payment
router.post('/verify-payment', authenticateUser, async(req, res) => {
    try {
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
            courseId
        } = req.body;

        const userId = req.userId;

        // Generate signature
        const body = razorpay_order_id + "|" + razorpay_payment_id;
        const expectedSignature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
            .update(body.toString())
            .digest('hex');

        // Verify signature
        const isAuthentic = expectedSignature === razorpay_signature;

        if (isAuthentic) {
            // Get course details
            const course = await Course.findById(courseId);
            if (!course) {
                return res.status(404).json({
                    success: false,
                    message: 'Course not found'
                });
            }

            // Get user
            const user = await User.findById(userId);
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            // Add course to user's enrolled courses
            if (!user.enrolledCourses) {
                user.enrolledCourses = [];
            }

            // Check if already enrolled
            const isAlreadyEnrolled = user.enrolledCourses.some(
                enrolled => enrolled.course.toString() === courseId
            );

            if (!isAlreadyEnrolled) {
                user.enrolledCourses.push({
                    course: courseId,
                    enrolledAt: new Date(),
                    paymentId: razorpay_payment_id,
                    orderId: razorpay_order_id,
                    amount: course.price,
                    discount: course.discount
                });

                await user.save();
            }

            // Also update localStorage fallback
            const paymentData = {
                razorpay_order_id,
                razorpay_payment_id,
                razorpay_signature,
                courseId,
                timestamp: new Date().toISOString()
            };

            res.status(200).json({
                success: true,
                message: 'Payment verified successfully',
                paymentId: razorpay_payment_id,
                orderId: razorpay_order_id,
                course: {
                    id: course._id,
                    title: course.title
                },
                user: {
                    id: user._id,
                    name: user.name
                },
                localStorageData: paymentData // For frontend fallback
            });
        } else {
            res.status(400).json({
                success: false,
                message: 'Payment verification failed'
            });
        }
    } catch (error) {
        console.error('Verify payment error:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'Payment verification error'
        });
    }
});

// 3. Get Payment Details
router.get('/payment-details/:paymentId', authenticateUser, async(req, res) => {
    try {
        const { paymentId } = req.params;
        const payment = await razorpay.payments.fetch(paymentId);

        res.status(200).json({
            success: true,
            payment
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// 4. Get Razorpay Key
router.get('/get-key', (req, res) => {
    res.status(200).json({
        success: true,
        key: process.env.RAZORPAY_KEY_ID
    });
});

// 5. Webhook for Payment Events (Recommended for production)
router.post('/webhook', async(req, res) => {
    try {
        const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
        const signature = req.headers['x-razorpay-signature'];

        // Verify webhook signature
        const shasum = crypto.createHmac('sha256', secret);
        shasum.update(JSON.stringify(req.body));
        const digest = shasum.digest('hex');

        if (digest === signature) {
            console.log('Webhook verified successfully');

            const event = req.body.event;
            const payment = req.body.payload.payment.entity;

            // Handle different payment events
            switch (event) {
                case 'payment.captured':
                    console.log('Payment captured:', payment.id);
                    // Update your database with payment success
                    break;
                case 'payment.failed':
                    console.log('Payment failed:', payment.id);
                    // Update your database with payment failure
                    break;
                case 'order.paid':
                    console.log('Order paid:', payment.order_id);
                    // Update order status
                    break;
            }

            res.status(200).json({ status: 'ok' });
        } else {
            console.log('Invalid webhook signature');
            res.status(400).json({ status: 'invalid signature' });
        }
    } catch (error) {
        console.error('Webhook error:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;