const express = require('express');
const router = express.Router();
const LabInquiry = require('../models/LabInquiry');
const { sendInquiryNotificationEmail } = require('../utils/emailService');

// Submit new inquiry
router.post('/submit', async(req, res) => {
    try {
        const inquiryData = {
            ...req.body,
            submittedAt: new Date(),
            status: 'pending'
        };

        const inquiry = new LabInquiry(inquiryData);
        await inquiry.save();

        // Send notification email to admin
        await sendInquiryNotificationEmail(inquiry);

        // Send confirmation email to user
        await sendInquiryConfirmationEmail(inquiry);

        res.status(201).json({
            success: true,
            message: 'Inquiry submitted successfully',
            inquiryId: inquiry._id,
            referenceId: `LAB-${inquiry._id.toString().slice(-6).toUpperCase()}`
        });
    } catch (error) {
        console.error('Error submitting inquiry:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to submit inquiry'
        });
    }
});

// Get all inquiries (for admin)
router.get('/admin/inquiries', async(req, res) => {
    try {
        const {
            page = 1,
                limit = 20,
                status,
                search,
                sortBy = 'submittedAt',
                sortOrder = 'desc'
        } = req.query;

        const query = {};

        // Filter by status
        if (status && status !== 'all') {
            query.status = status;
        }

        // Search functionality
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { schoolName: { $regex: search, $options: 'i' } },
                { labName: { $regex: search, $options: 'i' } },
                { phone: { $regex: search, $options: 'i' } }
            ];
        }

        const sort = {};
        sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

        const inquiries = await LabInquiry.find(query)
            .sort(sort)
            .limit(parseInt(limit))
            .skip((parseInt(page) - 1) * parseInt(limit));

        const total = await LabInquiry.countDocuments(query);

        res.json({
            success: true,
            inquiries,
            pagination: {
                total,
                page: parseInt(page),
                pages: Math.ceil(total / parseInt(limit))
            }
        });
    } catch (error) {
        console.error('Error fetching inquiries:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch inquiries'
        });
    }
});

// Get single inquiry
router.get('/:id', async(req, res) => {
    try {
        const inquiry = await LabInquiry.findById(req.params.id);
        if (!inquiry) {
            return res.status(404).json({
                success: false,
                message: 'Inquiry not found'
            });
        }
        res.json({
            success: true,
            inquiry
        });
    } catch (error) {
        console.error('Error fetching inquiry:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch inquiry'
        });
    }
});

// Update inquiry status (admin)
router.put('/:id/status', async(req, res) => {
    try {
        const { status, adminNotes } = req.body;
        const inquiry = await LabInquiry.findById(req.params.id);

        if (!inquiry) {
            return res.status(404).json({
                success: false,
                message: 'Inquiry not found'
            });
        }

        inquiry.status = status;
        inquiry.adminNotes = adminNotes;
        inquiry.updatedAt = new Date();

        if (status === 'scheduled') {
            inquiry.followUpDate = new Date(req.body.followUpDate);
        }

        await inquiry.save();

        // Send status update email to user
        await sendStatusUpdateEmail(inquiry);

        res.json({
            success: true,
            message: 'Inquiry status updated successfully',
            inquiry
        });
    } catch (error) {
        console.error('Error updating inquiry:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update inquiry'
        });
    }
});

// Get inquiry statistics (for admin dashboard)
router.get('/admin/statistics', async(req, res) => {
    try {
        const total = await LabInquiry.countDocuments();
        const pending = await LabInquiry.countDocuments({ status: 'pending' });
        const contacted = await LabInquiry.countDocuments({ status: 'contacted' });
        const scheduled = await LabInquiry.countDocuments({ status: 'scheduled' });
        const completed = await LabInquiry.countDocuments({ status: 'completed' });

        // Recent inquiries (last 7 days)
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        const recent = await LabInquiry.countDocuments({
            submittedAt: { $gte: sevenDaysAgo }
        });

        // Lab-wise statistics
        const labStats = await LabInquiry.aggregate([{
                $group: {
                    _id: '$labName',
                    count: { $sum: 1 },
                    pending: {
                        $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] }
                    }
                }
            },
            { $sort: { count: -1 } }
        ]);

        res.json({
            success: true,
            statistics: {
                total,
                pending,
                contacted,
                scheduled,
                completed,
                recent,
                labStats
            }
        });
    } catch (error) {
        console.error('Error fetching statistics:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch statistics'
        });
    }
});

module.exports = router;