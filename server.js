/**
 * NavostraLMS Backend Server
 * 
 * Main server file that initializes and configures the Express.js application
 * Handles database connection, middleware setup, route configuration, and file serving
 * 
 * Features:
 * - JWT-based authentication system
 * - File upload handling for course materials
 * - Role-based access control (Admin/User)
 * - MongoDB integration with Mongoose ODM
 * - Email-based password recovery system
 * - Static file serving for uploaded content
 */

// Import required dependencies
const express = require('express') // Web framework for Node.js
const mongoose = require('mongoose') // MongoDB object modeling for Node.js
const cors = require('cors') // Enable Cross-Origin Resource Sharing
require('dotenv').config() // Load environment variables from .env file

// Import route modules for different API endpoints
const authRoutes = require('./routes/auth') // User authentication & password reset
const adminCoursesRoutes = require('./routes/adminCourses') // Admin course management operations
const publicCoursesRoutes = require('./routes/publicCourses') // Public course browsing endpoints
const userCoursesRoutes = require('./routes/userCourses') // User-specific course operations
const adminUsersRoutes = require('./routes/adminUsers') // Admin user management operations

// Initialize Express application
const app = express()

// Configure middleware
app.use(cors()) // Allow cross-origin requests from frontend
app.use(express.json()) // Parse JSON request bodies

// Import path module for file system operations
const path = require('path');

// Configure API routes with their respective prefixes
app.use('/api/auth', authRoutes) // Authentication endpoints: /api/auth/*
app.use('/api/admin/courses', adminCoursesRoutes) // Admin course management: /api/admin/courses/*
app.use('/api/courses', publicCoursesRoutes) // Public course access: /api/courses/*
app.use('/api/user', userCoursesRoutes) // User course operations: /api/user/*
app.use('/api/admin/users', adminUsersRoutes) // Admin user management: /api/admin/users/*



// Connect to MongoDB using connection string from environment variables
mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log('MongoDB connected successfully'))
    .catch(err => console.log('MongoDB connection error:', err))

// Set server port from environment variable or default to 5000
const PORT = process.env.PORT || 5000

// Import required models and utilities for admin user creation
const User = require('./models/User'); // User model for database operations
const bcrypt = require('bcryptjs'); // Password hashing library

/**
 * Create default admin user if it doesn't exist
 * This ensures there's always an admin account available for system management
 * 
 * Default Admin Credentials:
 * - Email: admin@navostra.com
 * - Password: admin123@F
 * - Role: admin
 */
async function createAdminUser() {
    const adminEmail = 'admin@navostra.com';
    const adminPassword = 'admin123@F';

    // Check if admin user already exists in database
    const existing = await User.findOne({ email: adminEmail });

    if (!existing) {
        // Hash the password before storing (security best practice)
        const hashed = await bcrypt.hash(adminPassword, 10);

        // Create new admin user with hashed password
        await User.create({
            email: adminEmail,
            password: hashed,
            role: 'admin'
        });
        console.log('Default admin user created successfully');
    } else {
        console.log('Admin user already exists in database');
    }
}

// Start server and configure static file serving once MongoDB connection is established
mongoose.connection.once('open', () => {
    // Create admin user first, then start the server
    createAdminUser().then(() => {
        // Start Express server on specified port
        app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

        // Configure static file serving for uploaded content
        // These routes serve files directly from the uploads directory
        app.use('/videos', express.static(path.join(__dirname, 'uploads/videos'))); // Course lesson videos
        app.use('/images', express.static(path.join(__dirname, 'uploads/images'))); // Course images and materials
        app.use('/thumbnails', express.static(path.join(__dirname, 'uploads/thumbnails'))); // Course thumbnails
    });
});
const dashboardStatsRoutes = require('./routes/dashboardStats');
app.use('/api/dashboard', dashboardStatsRoutes);
// Add after other route imports
const paymentRoutes = require('./routes/paymentRoutes');

// Add this line after other app.use() calls
app.use('/api/payments', paymentRoutes);

app.use(express.json());
app.use('/api', require('./routes/apiRoutes')); // Example

// Serve React frontend
app.use(express.static(path.join(__dirname, 'build')));

// All other routes go to React
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'build', 'index.html'));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on ${PORT}`));