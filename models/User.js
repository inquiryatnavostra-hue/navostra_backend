/**
 * User Model - MongoDB Schema Definition
 * 
 * Defines the structure for user accounts in the NavostraLMS system
 * Supports both regular users and administrators with role-based access
 * 
 * Features:
 * - Complete user profile management
 * - Course purchase tracking with Razorpay integration
 * - Shopping cart functionality
 * - Learning progress monitoring
 * - Role-based permissions (user/admin)
 * - File upload support for profile and ID photos
 * - Class level management for personalized learning
 * - Payment tracking and enrollment history
 */

const mongoose = require('mongoose');

// Class Level Schema for personalized content
const classLevelSchema = new mongoose.Schema({
    grade: {
        type: Number,
        required: true,
        min: 1,
        max: 12
    },
    selectedAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

// Course Enrollment with Payment Details
const enrolledCourseSchema = new mongoose.Schema({
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true
    },
    enrolledAt: {
        type: Date,
        default: Date.now
    },
    progress: {
        type: Number,
        default: 0,
        min: 0,
        max: 100
    },
    completed: {
        type: Boolean,
        default: false
    },
    // Payment Information
    paymentId: {
        type: String,
        required: false
    },
    orderId: {
        type: String,
        required: false
    },
    amount: {
        type: Number,
        required: false
    },
    discount: {
        type: Number,
        default: 0
    },
    paymentStatus: {
        type: String,
        enum: ['pending', 'completed', 'failed', 'free'],
        default: 'pending'
    },
    paymentMethod: {
        type: String,
        enum: ['razorpay', 'cash', 'free', 'other'],
        default: 'razorpay'
    },
    // Class context for this enrollment
    selectedClass: {
        type: Number,
        min: 1,
        max: 12
    }
}, { _id: false });

// Course Progress with Class Context
const courseProgressSchema = new mongoose.Schema({
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true
    },
    selectedClass: {
        type: Number,
        required: true,
        min: 1,
        max: 12
    },
    completedLessons: [String], // Array of completed lesson IDs or titles
    progressPercentage: {
        type: Number,
        default: 0,
        min: 0,
        max: 100
    },
    lastAccessed: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

// Payment History Schema
const paymentHistorySchema = new mongoose.Schema({
    paymentId: {
        type: String,
        required: true
    },
    orderId: {
        type: String,
        required: true
    },
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true
    },
    amount: {
        type: Number,
        required: true
    },
    discount: {
        type: Number,
        default: 0
    },
    finalAmount: {
        type: Number,
        required: true
    },
    currency: {
        type: String,
        default: 'INR'
    },
    status: {
        type: String,
        enum: ['created', 'authorized', 'captured', 'failed', 'refunded'],
        default: 'created'
    },
    method: {
        type: String,
        enum: ['card', 'netbanking', 'wallet', 'upi', 'free'],
        default: 'card'
    },
    paymentDate: {
        type: Date,
        default: Date.now
    },
    razorpaySignature: {
        type: String,
        required: false
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, { _id: false });

/**
 * User Schema Definition
 * Contains all user-related fields including personal information,
 * course relationships, payment tracking, and learning progress tracking
 */
const userSchema = new mongoose.Schema({
    // Basic Personal Information
    name: String, // User's full name
    email: { type: String, unique: true }, // Unique email address (used for login)
    password: String, // Hashed password (never stored in plain text)

    // Extended Personal Details
    fatherName: String, // Father's name (for profile completion)
    motherName: String, // Mother's name (for profile completion)
    address: String, // Complete residential address
    contactNumber: String, // Phone number for communication

    // Educational Information
    schoolCollege: String, // Current or last educational institution
    qualification: String, // Educational qualification/degree

    // Course Enrollment with Payment Tracking (UPDATED)
    enrolledCourses: [enrolledCourseSchema], // Array of enrolled courses with payment details

    // Class Level Information
    availableClasses: {
        type: [Number],
        enum: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        default: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
    },
    currentClass: {
        type: Number,
        min: 1,
        max: 12
    },
    classHistory: [classLevelSchema],

    // Identity Verification
    idProofNumber: String, // Government ID number (Aadhaar, passport, etc.)
    idProofPhoto: String, // File path or URL to uploaded ID document
    profilePhoto: String, // File path or URL to user's profile picture

    // System Roles & Permissions
    role: { type: String, default: 'user' }, // User role: 'user' or 'admin' (defaults to 'user')

    // Payment History (NEW)
    paymentHistory: [paymentHistorySchema],

    // Course Management & Learning Tracking
    purchasedCourses: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course'
    }], // Array of courses the user has purchased

    cartCourses: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course'
    }], // Array of courses in user's shopping cart

    courseProgress: [courseProgressSchema], // Track learning progress for each enrolled course with class context

    // User Preferences
    preferences: {
        language: { type: String, default: 'en' },
        notifications: { type: Boolean, default: true },
        theme: { type: String, default: 'light' }
    }

}, {
    timestamps: true
});

/* ---------------------------- Indexes ---------------------------- */

userSchema.index({ email: 1 });
userSchema.index({ currentClass: 1 });
userSchema.index({ 'enrolledCourses.course': 1 });
userSchema.index({ 'courseProgress.course': 1 });
userSchema.index({ 'paymentHistory.paymentId': 1 });
userSchema.index({ 'paymentHistory.orderId': 1 });

/* ---------------------------- Virtuals & Methods ---------------------------- */

// Virtual for user's class range display
userSchema.virtual('classRange').get(function() {
    if (!this.availableClasses || this.availableClasses.length === 0) return 'All Classes';
    const min = Math.min(...this.availableClasses);
    const max = Math.max(...this.availableClasses);
    return min === max ? `Class ${min}` : `Classes ${min}-${max}`;
});

// Method to update class selection
userSchema.methods.updateClass = function(newClass) {
    this.currentClass = newClass;
    this.classHistory.push({
        grade: newClass,
        selectedAt: new Date()
    });
    return this.save();
};

// Method to get course progress with class context
userSchema.methods.getCourseProgress = function(courseId) {
    return this.courseProgress.find(progress =>
        progress.course.toString() === courseId.toString()
    );
};

// Method to update course progress
userSchema.methods.updateCourseProgress = function(courseId, classGrade, completedLessons, progressPercentage) {
    const existingProgress = this.courseProgress.find(progress =>
        progress.course.toString() === courseId.toString()
    );

    if (existingProgress) {
        existingProgress.completedLessons = completedLessons;
        existingProgress.progressPercentage = progressPercentage;
        existingProgress.lastAccessed = new Date();
    } else {
        this.courseProgress.push({
            course: courseId,
            selectedClass: classGrade,
            completedLessons: completedLessons,
            progressPercentage: progressPercentage,
            lastAccessed: new Date()
        });
    }

    return this.save();
};

// Method to enroll in a course with payment details (NEW)
userSchema.methods.enrollCourse = function(courseId, paymentData = {}) {
    // Check if already enrolled
    const alreadyEnrolled = this.enrolledCourses.some(enrolled =>
        enrolled.course.toString() === courseId.toString()
    );

    if (alreadyEnrolled) {
        throw new Error('User is already enrolled in this course');
    }

    const enrollmentData = {
        course: courseId,
        enrolledAt: new Date(),
        progress: 0,
        completed: false,
        paymentId: paymentData.paymentId || null,
        orderId: paymentData.orderId || null,
        amount: paymentData.amount || 0,
        discount: paymentData.discount || 0,
        paymentStatus: paymentData.paymentStatus || 'free',
        paymentMethod: paymentData.paymentMethod || 'free',
        selectedClass: this.currentClass || null
    };

    this.enrolledCourses.push(enrollmentData);

    // Add to purchased courses if payment was made
    if (paymentData.paymentStatus === 'completed') {
        if (!this.purchasedCourses.includes(courseId)) {
            this.purchasedCourses.push(courseId);
        }
    }

    return this.save();
};

// Method to add payment record (NEW)
userSchema.methods.addPaymentRecord = function(paymentData) {
    this.paymentHistory.push({
        paymentId: paymentData.paymentId,
        orderId: paymentData.orderId,
        course: paymentData.courseId,
        amount: paymentData.amount,
        discount: paymentData.discount || 0,
        finalAmount: paymentData.finalAmount || paymentData.amount,
        currency: paymentData.currency || 'INR',
        status: paymentData.status || 'captured',
        method: paymentData.method || 'card',
        paymentDate: new Date(),
        razorpaySignature: paymentData.razorpaySignature || null,
        metadata: paymentData.metadata || {}
    });

    return this.save();
};

// Method to check if user is enrolled in a course (NEW)
userSchema.methods.isEnrolledInCourse = function(courseId) {
    return this.enrolledCourses.some(enrolled =>
        enrolled.course.toString() === courseId.toString()
    );
};

// Method to get enrollment details for a course (NEW)
userSchema.methods.getEnrollmentDetails = function(courseId) {
    return this.enrolledCourses.find(enrolled =>
        enrolled.course.toString() === courseId.toString()
    );
};

// Method to update enrollment progress (NEW)
userSchema.methods.updateEnrollmentProgress = function(courseId, progress) {
    const enrollment = this.enrolledCourses.find(enrolled =>
        enrolled.course.toString() === courseId.toString()
    );

    if (enrollment) {
        enrollment.progress = progress;
        if (progress === 100) {
            enrollment.completed = true;
        }
        enrollment.lastAccessed = new Date();
        return this.save();
    }

    throw new Error('Course enrollment not found');
};

// Method to get all completed courses (NEW)
userSchema.methods.getCompletedCourses = function() {
    return this.enrolledCourses.filter(course => course.completed);
};

// Method to get total spending (NEW)
userSchema.virtual('totalSpent').get(function() {
    return this.paymentHistory
        .filter(payment => payment.status === 'captured')
        .reduce((total, payment) => total + payment.finalAmount, 0);
});

// Method to get active enrollments (NEW)
userSchema.virtual('activeEnrollments').get(function() {
    return this.enrolledCourses.filter(course => !course.completed);
});

// Export the User model for use in other parts of the application
module.exports = mongoose.model('User', userSchema);