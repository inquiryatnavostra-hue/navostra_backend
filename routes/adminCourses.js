const express = require('express');
const router = express.Router();
const Course = require('../models/Course');
const User = require('../models/User');
const Certificate = require('../models/Certificate');
const UserProgress = require('../models/UserProgress');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const crypto = require('crypto');

// Initialize Razorpay
const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID || 'rzp_live_RpTNSyGhj36ZUe',
    key_secret: process.env.RAZORPAY_KEY_SECRET || 'ShUTzOg3mr94ZhJQfX1EuKS4'
});

// Middleware: Admin check
function adminOnly(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer '))
        return res.status(401).json({ message: 'No token' });

    const token = authHeader.split(' ')[1];
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.userId = decoded.id;
        User.findById(req.userId).then((user) => {
            if (user && user.role === 'admin') next();
            else res.status(403).json({ message: 'Admin only' });
        });
    } catch (err) {
        res.status(401).json({ message: 'Invalid token' });
    }
}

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

// Helper function to get background image path
function getBackgroundImagePath() {
    // List of possible locations for the background image
    const possiblePaths = [
        path.join(__dirname, '..', 'uploads', 'certificate-bg.jpg'),
        path.join(__dirname, '..', '..', 'uploads', 'certificate-bg.jpg'),
        path.join(__dirname, '..', '..', '..', 'uploads', 'certificate-bg.jpg'),
        path.join(process.cwd(), 'uploads', 'certificate-bg.jpg'),
        path.join(process.cwd(), 'public', 'uploads', 'certificate-bg.jpg'),
        path.join(process.cwd(), 'public', 'certificate-bg.jpg'),
        path.join('uploads', 'certificate-bg.jpg'),
        path.join('public', 'uploads', 'certificate-bg.jpg'),
        // Try with the actual filename from your original path
        path.join(__dirname, '..', 'uploads', 'WhatsApp Image 2025-11-19 at 5.43.33 PM.jpeg'),
        path.join(process.cwd(), 'uploads', 'WhatsApp Image 2025-11-19 at 5.43.33 PM.jpeg')
    ];

    for (const bgPath of possiblePaths) {
        if (fs.existsSync(bgPath)) {
            console.log('Found background image at:', bgPath);
            return bgPath;
        }
    }

    console.log('No background image found in any of the possible locations');
    return null;
}

// ========================== PAYMENT ROUTES ========================== //

// 1. Create Razorpay Order
router.post('/create-order', authenticateUser, async(req, res) => {
    try {
        const { courseId } = req.body;
        const userId = req.userId;

        console.log('Creating order for:', { courseId, userId });

        // Get course details
        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        // Check if user is already enrolled
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        const isAlreadyEnrolled = user.isEnrolledInCourse(courseId);
        if (isAlreadyEnrolled) {
            return res.status(400).json({
                success: false,
                message: 'You are already enrolled in this course'
            });
        }

        // Calculate final price with discount
        const finalAmount = course.discount > 0 ?
            Math.round(course.price * (1 - course.discount / 100)) :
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
                discount: course.discount || 0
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
                discount: course.discount || 0,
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

        console.log('Verifying payment:', {
            razorpay_order_id,
            razorpay_payment_id,
            courseId,
            userId
        });

        // Generate signature
        const body = razorpay_order_id + "|" + razorpay_payment_id;
        const expectedSignature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || 'ShUTzOg3mr94ZhJQfX1EuKS4')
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

            // Calculate final amount
            const finalAmount = course.discount > 0 ?
                Math.round(course.price * (1 - course.discount / 100)) :
                course.price;

            // Add payment record
            await user.addPaymentRecord({
                paymentId: razorpay_payment_id,
                orderId: razorpay_order_id,
                courseId: courseId,
                amount: course.price,
                discount: course.discount || 0,
                finalAmount: finalAmount,
                currency: 'INR',
                status: 'captured',
                method: 'razorpay',
                razorpaySignature: razorpay_signature,
                metadata: {
                    courseTitle: course.title,
                    userId: userId,
                    userName: user.name
                }
            });

            // Enroll user in course
            await user.enrollCourse(courseId, {
                paymentId: razorpay_payment_id,
                orderId: razorpay_order_id,
                amount: course.price,
                discount: course.discount || 0,
                paymentStatus: 'completed',
                paymentMethod: 'razorpay'
            });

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
                }
            });
        } else {
            res.status(400).json({
                success: false,
                message: 'Payment verification failed: Invalid signature'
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

// 3. Get Razorpay Key
router.get('/get-key', (req, res) => {
    res.status(200).json({
        success: true,
        key: process.env.RAZORPAY_KEY_ID || 'rzp_live_RpTNSyGhj36ZUe'
    });
});

// 4. Get Payment Statistics (for admin dashboard)
router.get('/payments/stats', adminOnly, async(req, res) => {
    try {
        const users = await User.find();

        let totalRevenue = 0;
        let totalTransactions = 0;
        let successful = 0;
        let pending = 0;
        let failed = 0;

        users.forEach(user => {
            if (user.paymentHistory && user.paymentHistory.length > 0) {
                user.paymentHistory.forEach(payment => {
                    totalTransactions++;

                    if (payment.status === 'captured' || payment.status === 'completed') {
                        successful++;
                        totalRevenue += payment.finalAmount || payment.amount || 0;
                    } else if (payment.status === 'pending') {
                        pending++;
                    } else {
                        failed++;
                    }
                });
            }
        });

        res.json({
            totalRevenue,
            totalTransactions,
            successful,
            pending,
            failed
        });
    } catch (error) {
        console.error('Payment stats error:', error);
        res.status(500).json({ error: error.message });
    }
});

// 5. Get all payments (for admin)
router.get('/admin/payments', adminOnly, async(req, res) => {
    try {
        const users = await User.find().populate('paymentHistory.course', 'title');

        const allPayments = [];

        users.forEach(user => {
            if (user.paymentHistory && user.paymentHistory.length > 0) {
                user.paymentHistory.forEach(payment => {
                    allPayments.push({
                        _id: payment._id,
                        paymentId: payment.paymentId,
                        orderId: payment.orderId,
                        userName: user.name,
                        userEmail: user.email,
                        userId: user._id,


                        amount: payment.amount,
                        discount: payment.discount,
                        finalAmount: payment.finalAmount || payment.amount,
                        status: payment.status,
                        method: payment.method,
                        paymentDate: payment.paymentDate,
                        razorpaySignature: payment.razorpaySignature,
                        createdAt: payment.createdAt
                    });
                });
            }
        });

        // Sort by date (newest first)
        allPayments.sort((a, b) => new Date(b.paymentDate || b.createdAt) - new Date(a.paymentDate || a.createdAt));

        const stats = {
            totalRevenue: allPayments
                .filter(p => p.status === 'captured' || p.status === 'completed')
                .reduce((sum, p) => sum + (p.finalAmount || p.amount || 0), 0),
            totalTransactions: allPayments.length,
            successful: allPayments.filter(p => p.status === 'captured' || p.status === 'completed').length,
            pending: allPayments.filter(p => p.status === 'pending').length,
            failed: allPayments.filter(p => p.status === 'failed').length
        };

        res.json({
            payments: allPayments,
            stats
        });
    } catch (error) {
        console.error('Get payments error:', error);
        res.status(500).json({ error: error.message });
    }
});

// 6. Check enrollment status
router.get('/enrollment/:courseId', authenticateUser, async(req, res) => {
    try {
        const userId = req.userId;
        const { courseId } = req.params;

        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const isEnrolled = user.isEnrolledInCourse(courseId);

        res.json({
            enrolled: isEnrolled,
            courseId: courseId
        });
    } catch (error) {
        console.error('Check enrollment error:', error);
        res.status(500).json({ error: error.message });
    }
});

// 7. Free enrollment endpoint
router.post('/enroll/:courseId', authenticateUser, async(req, res) => {
    try {
        const userId = req.userId;
        const { courseId } = req.params;
        const { paymentMethod = 'free' } = req.body;

        const user = await User.findById(userId);
        const course = await Course.findById(courseId);

        if (!user || !course) {
            return res.status(404).json({ error: 'User or course not found' });
        }

        // Check if already enrolled
        if (user.isEnrolledInCourse(courseId)) {
            return res.status(400).json({ error: 'Already enrolled in this course' });
        }

        // Enroll the user
        await user.enrollCourse(courseId, {
            paymentMethod: paymentMethod,
            paymentStatus: 'free',
            amount: 0,
            discount: 0
        });

        res.json({
            success: true,
            message: 'Successfully enrolled in course',
            course: {
                id: course._id,
                title: course.title
            }
        });
    } catch (error) {
        console.error('Enrollment error:', error);
        res.status(500).json({ error: error.message });
    }
});

// 8. Get user's enrolled courses
router.get('/user/enrolled-courses', authenticateUser, async(req, res) => {
    try {
        const userId = req.userId;
        const user = await User.findById(userId).populate('enrolledCourses.course');

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json(user.enrolledCourses || []);
    } catch (error) {
        console.error('Get enrolled courses error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ========================== EXISTING COURSE ROUTES ========================== //

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = 'uploads/';
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const fileFilter = (req, file, cb) => {
    if (file.fieldname === 'image') {
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Only image files are allowed for thumbnails'), false);
        }
    } else if (file.fieldname === 'video' || file.fieldname === 'previewVideo') {
        if (file.mimetype.startsWith('video/')) {
            cb(null, true);
        } else {
            cb(new Error('Only video files are allowed'), false);
        }
    } else {
        cb(new Error('Invalid file type'), false);
    }
};

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 200 * 1024 * 1024,
    }
});

// Serve static files from uploads directory
router.use('/uploads', express.static('uploads'));

// File upload endpoints
router.post('/upload/image', adminOnly, upload.single('image'), async(req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No image file uploaded' });
        }
        const fileUrl = `${req.protocol}://${req.get('host')}/api/admin/courses/uploads/${req.file.filename}`;
        res.json({
            success: true,
            url: fileUrl,
            message: 'Image uploaded successfully'
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to upload image: ' + err.message });
    }
});

router.post('/upload/video', adminOnly, upload.single('video'), async(req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No video file uploaded' });
        }
        const fileUrl = `${req.protocol}://${req.get('host')}/api/admin/courses/uploads/${req.file.filename}`;
        res.json({
            success: true,
            url: fileUrl,
            message: 'Video uploaded successfully'
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to upload video: ' + err.message });
    }
});

router.post('/upload/preview', adminOnly, upload.single('previewVideo'), async(req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No preview video file uploaded' });
        }
        const fileUrl = `${req.protocol}://${req.get('host')}/api/admin/courses/uploads/${req.file.filename}`;
        res.json({
            success: true,
            url: fileUrl,
            message: 'Preview video uploaded successfully'
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to upload preview video: ' + err.message });
    }
});

// Get courses for users (only show courses that are visible)
router.get('/user/courses', async(req, res) => {
    try {
        const courses = await Course.find({
            showOnUserSide: true,
            status: 'Published'
        }).populate('instructor', 'name');

        res.json(courses);
    } catch (err) {
        console.error('Error fetching user courses:', err);
        res.status(500).json({ error: err.message });
    }
});

// Get course count - MUST COME BEFORE /:id route
router.get('/count', async(req, res) => {
    try {
        const count = await Course.countDocuments();
        res.json({ count });
    } catch (err) {
        console.error('Error counting courses:', err);
        res.status(500).json({ error: err.message });
    }
});

// Get all courses (admin only)
router.get('/', adminOnly, async(req, res) => {
    try {
        const courses = await Course.find().populate('createdBy', 'email');
        res.json(courses);
    } catch (err) {
        console.error('Error fetching courses:', err);
        res.status(500).json({ error: err.message });
    }
});

// Get single course by ID (admin only) - WITH OBJECTID VALIDATION
router.get('/:id', adminOnly, async(req, res) => {
    try {
        const { id } = req.params;

        // Validate ObjectId
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                error: 'Invalid course ID format',
                message: 'The provided course ID is not valid'
            });
        }

        const course = await Course.findById(id).populate('createdBy', 'email');
        if (!course) return res.status(404).json({ message: 'Course not found' });
        res.json(course);
    } catch (err) {
        console.error('Error fetching course:', err);
        res.status(500).json({ error: err.message });
    }
});

// Delete course
router.delete('/:id', adminOnly, async(req, res) => {
    try {
        const { id } = req.params;

        // Validate ObjectId
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                error: 'Invalid course ID format'
            });
        }

        const course = await Course.findByIdAndDelete(id);
        if (!course) return res.status(404).json({ message: 'Course not found' });
        res.json({ message: 'Course deleted successfully' });
    } catch (err) {
        console.error('Error deleting course:', err);
        res.status(500).json({ error: err.message });
    }
});

// Update course
router.put('/:id', adminOnly, async(req, res) => {
    try {
        const { id } = req.params;

        // Validate ObjectId
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                error: 'Invalid course ID format'
            });
        }

        const selectedLabs = req.body.selectedLabs || [];
        const selectedStemCategories = req.body.selectedStemCategories || [];
        const labSpecificTitles = req.body.labSpecificTitles || [];

        if (req.body.field === 'Labs' && selectedLabs.length === 0) {
            return res.status(400).json({
                error: 'Please select at least one Lab Category'
            });
        }

        let labSubcategory = undefined;
        if (selectedLabs.includes('STEM Labs') && selectedStemCategories.length > 0) {
            labSubcategory = selectedStemCategories[0];
        }

        const labCategory = selectedLabs.length > 0 ? selectedLabs[0] : undefined;

        const updateData = {
            ...req.body,
            labSpecificTitles: labSpecificTitles,
            labCategory: labCategory,
            labSubcategory: labSubcategory,
            selectedLabs: selectedLabs,
            selectedStemCategories: selectedStemCategories,
            subfields: [...selectedLabs, ...selectedStemCategories],
            subfield: selectedLabs[0] || '',
            showOnUserSide: req.body.showOnUserSide !== undefined ? req.body.showOnUserSide : true
        };

        const course = await Course.findByIdAndUpdate(
            id,
            updateData, { new: true, runValidators: true }
        ).populate('createdBy', 'email');

        if (!course) return res.status(404).json({ message: 'Course not found' });
        res.json(course);
    } catch (err) {
        console.error('Error updating course:', err);
        res.status(500).json({ error: err.message });
    }
});

// Progress tracking endpoint
router.post('/progress/:courseId/:lessonId', authenticateUser, async(req, res) => {
    try {
        const { courseId, lessonId } = req.params;
        const userId = req.userId;

        console.log('Progress update request:', { courseId, lessonId, userId });

        // Find or create user progress
        let userProgress = await UserProgress.findOne({ user: userId, course: courseId });

        if (!userProgress) {
            userProgress = new UserProgress({
                user: userId,
                course: courseId,
                completedLessons: [lessonId],
                progress: 0
            });
        } else {
            // Add lesson to completed if not already there
            if (!userProgress.completedLessons.includes(lessonId)) {
                userProgress.completedLessons.push(lessonId);
            }
        }

        // Calculate progress percentage
        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }

        const totalLessons = course.curriculum.reduce((sum, module) => sum + module.lessons.length, 0);
        userProgress.progress = Math.round((userProgress.completedLessons.length / totalLessons) * 100);

        await userProgress.save();

        // Check if course is completed for certificate
        if (userProgress.progress === 100) {
            await generateCertificate(userId, courseId);
        }

        res.json({
            success: true,
            progress: userProgress.progress,
            completedLessons: userProgress.completedLessons
        });
    } catch (err) {
        console.error('Progress update error:', err);
        res.status(500).json({ error: 'Failed to update progress: ' + err.message });
    }
});

// Get user progress
router.get('/progress/:courseId', authenticateUser, async(req, res) => {
    try {
        const { courseId } = req.params;
        const userId = req.userId;

        const userProgress = await UserProgress.findOne({ user: userId, course: courseId });

        res.json({
            progress: userProgress ? userProgress.progress : 0,
            completedLessons: userProgress ? userProgress.completedLessons : []
        });
    } catch (err) {
        console.error('Progress fetch error:', err);
        res.status(500).json({ error: 'Failed to fetch progress: ' + err.message });
    }
});

// Get course details for learning - Only show courses that are visible to users
router.get('/learn/:courseId', authenticateUser, async(req, res) => {
    try {
        const { courseId } = req.params;
        const userId = req.userId;

        const course = await Course.findById(courseId)
            .populate('createdBy', 'name email')
            .populate('instructor', 'name email');

        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }

        // Check if course is visible to users
        if (!course.showOnUserSide) {
            return res.status(403).json({ error: 'This course is not available to users' });
        }

        // Get user progress
        const userProgress = await UserProgress.findOne({ user: userId, course: courseId });

        res.json({
            course,
            progress: userProgress ? userProgress.progress : 0,
            completedLessons: userProgress ? userProgress.completedLessons : []
        });
    } catch (err) {
        console.error('Course learn error:', err);
        res.status(500).json({ error: 'Failed to fetch course: ' + err.message });
    }
});

// Professional Certificate Generation with Elegant Design
function generateCertificatePDF(doc, user, course, certificate, res, forDownload = false) {
    // Set response headers based on download or view
    if (forDownload) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="certificate-${course.title.replace(/[^a-z0-9]/gi, '-')}-${user.name.replace(/[^a-z0-9]/gi, '-')}.pdf"`);
    } else {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline; filename="certificate.pdf"');
    }

    // Pipe the PDF to response
    doc.pipe(res);

    // Add certificate background image
    try {
        // Get background path from env or use helper function
        let backgroundPath;
        if (process.env.CERTIFICATE_BACKGROUND_PATH) {
            backgroundPath = path.join(process.cwd(), process.env.CERTIFICATE_BACKGROUND_PATH);
            console.log('Using env background path:', backgroundPath);
        } else {
            backgroundPath = getBackgroundImagePath();
            console.log('Using helper function background path:', backgroundPath);
        }

        if (backgroundPath && fs.existsSync(backgroundPath)) {
            // Add background image covering entire page
            doc.image(backgroundPath, 0, 0, {
                width: doc.page.width,
                height: doc.page.height
            });
            console.log('Background image added successfully');
        } else {
            console.log('Background image not found at specified path');
            // Fallback: Create a beautiful gradient background
            const gradient = doc.linearGradient(0, 0, doc.page.width, doc.page.height);
            gradient.stop(0, '#ffffff')
                .stop(0.5, '#f0f9ff')
                .stop(1, '#e0f2fe');

            doc.rect(0, 0, doc.page.width, doc.page.height)
                .fill(gradient);

            // Add decorative border
            doc.lineWidth(3)
                .strokeColor('#1e40af')
                .rect(30, 30, doc.page.width - 60, doc.page.height - 60)
                .stroke();
        }
    } catch (backgroundError) {
        console.log('Background error:', backgroundError.message);
        // Fallback background
        const gradient = doc.linearGradient(0, 0, doc.page.width, doc.page.height);
        gradient.stop(0, '#ffffff')
            .stop(0.5, '#f8fafc')
            .stop(1, '#f1f5f9');

        doc.rect(0, 0, doc.page.width, doc.page.height)
            .fill(gradient);
    }

    // Certificate Header - Centered at top
    doc.fillColor('#1e293b')
        .fontSize(32)
        .font('Helvetica-Bold')
        .text('CERTIFICATE OF COMPLETION', 20, 190, {
            align: 'center',
            characterSpacing: 1.5
        });

    // Student Name - Blue color, prominent display above the middle line
    doc.fillColor('#1e40af') // Blue color for student name
        .fontSize(42)
        .font('Helvetica-Bold')
        .text(user.name.toUpperCase(), 0, 240, {
            align: 'center',
            characterSpacing: 1.2
        });

    // Course Title - Below the name
    doc.fillColor('#0f172a')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text(`for successfully completing "${course.title}"`, 0, 300, {
            align: 'center'
        });

    // Certificate details section - positioned lower
    const detailsY = 350;

    // Left column - Completion Date
    doc.fillColor('#374151')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text('COMPLETED ON', 100, 365, detailsY);

    doc.fillColor('#6b7280')
        .fontSize(10)
        .font('Helvetica')
        .text(new Date(certificate.issuedAt).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        }), 100, 380, detailsY + 15);

    // Center column - Certificate ID
    doc.fillColor('#374151')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text('CERTIFICATE ID', doc.page.width / 2 - 60, 365, detailsY);

    doc.fillColor('#6b7280')
        .fontSize(9)
        .font('Helvetica')
        .text(certificate.certificateId, doc.page.width / 2 - 60, 380, detailsY + 15, {
            width: 130,
            align: 'center'
        });

    // Right column - Course Level
    doc.fillColor('#374151')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text('LEVEL', doc.page.width - 160, 365, detailsY);

    doc.fillColor('#6b7280')
        .fontSize(11)
        .font('Helvetica')
        .text(course.level || 'All Levels', doc.page.width - 160, 380, detailsY + 15, {
            width: 80,
            align: 'center'
        });

    // Add a decorative line separator
    doc.moveTo(100, 340)
        .lineTo(doc.page.width - 100, 340)
        .lineWidth(1)
        .strokeColor('#e5e7eb')
        .stroke();

    doc.end();
}

// Professional Certificate Generation with Elegant Design
router.get('/certificate/:courseId', authenticateUser, async(req, res) => {
    try {
        const { courseId } = req.params;
        const userId = req.userId;

        console.log('Certificate request received:', { courseId, userId });

        const certificate = await Certificate.findOne({ user: userId, course: courseId });

        if (!certificate) {
            console.log('Certificate not found for user:', userId);
            return res.status(404).json({ error: 'Certificate not found. Complete the course first.' });
        }

        const user = await User.findById(userId);
        const course = await Course.findById(courseId).populate('instructor', 'name');

        if (!user || !course) {
            return res.status(404).json({ error: 'User or course not found' });
        }

        console.log('Generating PDF certificate for:', user.name, '-', course.title);

        // Create PDF document
        const doc = new PDFDocument({
            layout: 'landscape',
            size: 'A4',
            margins: {
                top: 40,
                bottom: 40,
                left: 40,
                right: 40
            }
        });

        // Generate certificate for download
        generateCertificatePDF(doc, user, course, certificate, res, true);

        console.log('Certificate generated for download');

    } catch (err) {
        console.error('Certificate view error:', err);
        res.status(500).json({ error: 'Failed to generate certificate: ' + err.message });
    }
});

// View Certificate in Browser (opens in new tab/window)
router.get('/certificate/view/:courseId', authenticateUser, async(req, res) => {
    try {
        const { courseId } = req.params;
        const userId = req.userId;

        console.log('View certificate request received:', { courseId, userId });

        const certificate = await Certificate.findOne({ user: userId, course: courseId });

        if (!certificate) {
            return res.status(404).json({ error: 'Certificate not found. Complete the course first.' });
        }

        const user = await User.findById(userId);
        const course = await Course.findById(courseId).populate('instructor', 'name');

        if (!user || !course) {
            return res.status(404).json({ error: 'User or course not found' });
        }

        // Create PDF document for viewing
        const doc = new PDFDocument({
            layout: 'landscape',
            size: 'A4',
            margins: {
                top: 40,
                bottom: 40,
                left: 40,
                right: 40
            }
        });

        // Generate certificate for viewing (same design as download)
        generateCertificatePDF(doc, user, course, certificate, res, false);

        console.log('Certificate generated for viewing');

    } catch (err) {
        console.error('Certificate view error:', err);
        res.status(500).json({ error: 'Failed to generate certificate: ' + err.message });
    }
});

// Alternative certificate endpoint that returns JSON data (for debugging)
router.get('/certificate-info/:courseId', authenticateUser, async(req, res) => {
    try {
        const { courseId } = req.params;
        const userId = req.userId;

        const certificate = await Certificate.findOne({ user: userId, course: courseId });

        if (!certificate) {
            return res.status(404).json({ error: 'Certificate not found' });
        }

        const user = await User.findById(userId);
        const course = await Course.findById(courseId).populate('instructor', 'name');

        res.json({
            success: true,
            certificate: {
                studentName: user.name,
                courseTitle: course.title,
                issuedAt: certificate.issuedAt,
                certificateId: certificate.certificateId,
                instructor: course.instructor ? course.instructor.name : null,
                duration: course.duration,
                level: course.level
            }
        });
    } catch (err) {
        console.error('Certificate info error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Certificate status check
router.get('/certificate/status/:courseId', authenticateUser, async(req, res) => {
    try {
        const { courseId } = req.params;
        const userId = req.userId;

        const certificate = await Certificate.findOne({ user: userId, course: courseId });
        const userProgress = await UserProgress.findOne({ user: userId, course: courseId });

        res.json({
            hasCertificate: !!certificate,
            progress: userProgress ? userProgress.progress : 0,
            isEligible: userProgress ? userProgress.progress === 100 : false
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to check certificate status: ' + err.message });
    }
});

// Helper function to generate certificate
async function generateCertificate(userId, courseId) {
    try {
        // Check if certificate already exists
        const existingCertificate = await Certificate.findOne({ user: userId, course: courseId });
        if (existingCertificate) return existingCertificate;

        const certificate = new Certificate({
            user: userId,
            course: courseId,
            issuedAt: new Date(),
            certificateId: `CERT-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
        });

        await certificate.save();
        return certificate;
    } catch (err) {
        console.error('Certificate generation error:', err);
        throw new Error('Certificate generation failed: ' + err.message);
    }
}

// Create a course
router.post('/', adminOnly, async(req, res) => {
    try {
        const selectedLabs = req.body.selectedLabs || [];
        const selectedStemCategories = req.body.selectedStemCategories || [];
        const labSpecificTitles = req.body.labSpecificTitles || [];

        if (req.body.field === 'Labs' && selectedLabs.length === 0) {
            return res.status(400).json({
                error: 'Please select at least one Lab Category'
            });
        }

        let labSubcategory = undefined;
        if (selectedLabs.includes('STEM Labs') && selectedStemCategories.length > 0) {
            labSubcategory = selectedStemCategories[0];
        }

        const labCategory = selectedLabs.length > 0 ? selectedLabs[0] : undefined;

        // Clean curriculum data
        const cleanCurriculum = (req.body.curriculum || []).map(module => ({
            module: module.module || '',
            lessons: (module.lessons || []).map(lesson => ({
                title: lesson.title || '',
                videoUrl: lesson.videoUrl || '',
                duration: lesson.duration || 0,
                ...(lesson.quiz && {
                    quiz: {
                        title: lesson.quiz.title || '',
                        questions: (lesson.quiz.questions || []).map(q => ({
                            question: q.question || '',
                            options: q.options || ['', '', '', ''],
                            correctAnswer: q.correctAnswer || 0
                        }))
                    }
                })
            }))
        }));

        const courseData = {
            title: req.body.title,
            labSpecificTitles: labSpecificTitles,
            description: req.body.description,
            category: req.body.category,
            field: req.body.field,
            labCategory: labCategory,
            labSubcategory: labSubcategory,
            selectedLabs: selectedLabs,
            selectedStemCategories: selectedStemCategories,
            subfields: [...selectedLabs, ...selectedStemCategories],
            subfield: selectedLabs[0] || '',
            level: req.body.level,
            language: req.body.language,
            price: req.body.price ? Number(req.body.price) : 0,
            discount: req.body.discount ? Number(req.body.discount) : 0,
            accessType: req.body.accessType,
            enrollmentLimit: req.body.enrollmentLimit ? Number(req.body.enrollmentLimit) : null,
            instructor: req.body.instructor || {},
            status: req.body.status || 'Draft',
            visibility: req.body.visibility || 'Public',
            tags: req.body.tags,
            duration: req.body.duration,
            certificate: Boolean(req.body.certificate),
            prerequisites: req.body.prerequisites,
            targetAudience: req.body.targetAudience,
            requirements: req.body.requirements,
            curriculum: cleanCurriculum,
            thumbnailUrl: req.body.thumbnailUrl,
            promoVideoUrl: req.body.promoVideoUrl,
            previewVideoUrl: req.body.previewVideoUrl,
            showOnUserSide: req.body.showOnUserSide !== undefined ? req.body.showOnUserSide : true,
            createdBy: req.userId
        };

        const course = await Course.create(courseData);
        res.status(201).json(course);
    } catch (err) {
        console.error('Error creating course:', err);
        res.status(500).json({
            error: err.message,
            details: err.errors
        });
    }
});

// Error handling middleware for multer
router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'File too large. Maximum size is 50MB.' });
        }
    }
    res.status(400).json({ error: error.message });
});

module.exports = router;