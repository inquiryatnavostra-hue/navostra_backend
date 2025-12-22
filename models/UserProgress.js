const mongoose = require('mongoose');

const userProgressSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true
    },
    completedLessons: [{
        type: String,
        required: true
    }],
    progress: {
        type: Number,
        default: 0,
        min: 0,
        max: 100
    },
    lastWatched: {
        module: Number,
        lesson: Number,
        timestamp: Number
    }
}, {
    timestamps: true
});

userProgressSchema.index({ user: 1, course: 1 }, { unique: true });

module.exports = mongoose.model('UserProgress', userProgressSchema);