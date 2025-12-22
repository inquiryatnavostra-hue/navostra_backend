const mongoose = require('mongoose');

const labInquirySchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true
    },
    phone: {
        type: String,
        required: true
    },
    schoolName: {
        type: String,
        required: true
    },
    studentCount: {
        type: String,
        required: true
    },
    grade: {
        type: String
    },
    preferredDate: {
        type: Date,
        required: true
    },
    preferredTime: {
        type: String,
        required: true
    },
    message: {
        type: String
    },
    labName: {
        type: String,
        required: true
    },
    labType: {
        type: String,
        required: true
    },
    labId: {
        type: String,
        required: true
    },
    selectedClass: {
        type: String
    },
    status: {
        type: String,
        enum: ['pending', 'contacted', 'scheduled', 'rejected', 'completed'],
        default: 'pending'
    },
    adminNotes: {
        type: String
    },
    followUpDate: {
        type: Date
    },
    submittedAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
});

// Update updatedAt timestamp on save
labInquirySchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

module.exports = mongoose.model('LabInquiry', labInquirySchema);