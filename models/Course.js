const mongoose = require('mongoose');

/* ---------------------------- Sub Schemas ---------------------------- */

// Quiz Question Schema
const quizQuestionSchema = new mongoose.Schema({
    question: { type: String, required: true },
    options: [{ type: String, required: true }],
    correctAnswer: { type: Number, required: true }
}, { _id: false });

// Quiz Schema
const quizSchema = new mongoose.Schema({
    title: { type: String, required: true },
    questions: [quizQuestionSchema]
}, { _id: false });

// Lesson Schema
const lessonSchema = new mongoose.Schema({
    title: { type: String, required: false },
    videoUrl: { type: String },
    quiz: quizSchema
}, { _id: false });

// Module Schema
const moduleSchema = new mongoose.Schema({
    module: { type: String, required: false },
    lessons: [lessonSchema]
}, { _id: false });

// Lab-Specific Title Schema
const labTitleSchema = new mongoose.Schema({
    lab: { type: String, required: true },
    title: { type: String, required: true }
}, { _id: false });

// Class Level Schema
const classLevelSchema = new mongoose.Schema({
    grade: {
        type: Number,
        required: true,
        min: 1,
        max: 12
    },
    curriculum: [moduleSchema],
    projects: [{ type: String }],
    skills: [{ type: String }],
    duration: { type: String }
}, { _id: false });

/* ---------------------------- Main Course Schema ---------------------------- */

const courseSchema = new mongoose.Schema({
    // 🧭 Basic Info
    title: { type: String, required: true },
    description: { type: String },
    category: { type: String },
    labSpecificTitles: [labTitleSchema],

    // 🧪 Classification
    field: {
        type: String,
        enum: ['Courses', 'Labs', 'HandsOnActivities'],
        required: true
    },
    selectedLabs: [{ type: String }],
    selectedStemCategories: [{ type: String }],
    labCategory: { type: String },
    labSubcategory: { type: String },
    subfields: [{ type: String }],
    subfield: { type: String },



    // 📚 Course Meta
    level: { type: String },
    language: { type: String },
    tags: { type: String },
    duration: { type: String },
    certificate: { type: Boolean, default: false },
    prerequisites: { type: String },
    targetAudience: { type: String },
    requirements: { type: String },

    // 💰 Pricing & Access
    price: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    accessType: { type: String },
    enrollmentLimit: { type: Number },

    // 🧑‍🏫 Instructor & Status
    instructor: { type: Object },
    status: {
        type: String,
        enum: ['Draft', 'Published', 'Archived'],
        default: 'Draft'
    },
    visibility: {
        type: String,
        enum: ['Public', 'Private', 'Invite Only'],
        default: 'Public'
    },

    // 🧩 Curriculum Structure
    curriculum: [moduleSchema],

    // 🖼 Media Assets
    thumbnailUrl: { type: String },
    promoVideoUrl: { type: String },
    previewVideoUrl: { type: String },

    // 🌍 Visibility Control
    showOnUserSide: { type: Boolean, default: true },

    // 🕓 Publishing Metadata
    publishedAt: { type: Date },
    lastUpdated: { type: Date, default: Date.now },

    // ⚙️ System Tracking
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    createdAt: { type: Date, default: Date.now }

}, {
    timestamps: true
});

/* ---------------------------- Indexes ---------------------------- */

// Helps with quick public course queries
courseSchema.index({ showOnUserSide: 1, status: 1, field: 1 });
courseSchema.index({ status: 1, visibility: 1 });
courseSchema.index({ availableClasses: 1 }); // For class-based filtering

/* ---------------------------- Virtuals & Hooks ---------------------------- */

// Virtual property for frontend filtering
courseSchema.virtual('isAvailableToUsers').get(function() {
    return this.showOnUserSide && this.status === 'Published' && this.visibility === 'Public';
});

// Virtual property for class range display
courseSchema.virtual('classRange').get(function() {
    if (!this.availableClasses || this.availableClasses.length === 0) return 'All Classes';
    const min = Math.min(...this.availableClasses);
    const max = Math.max(...this.availableClasses);
    return min === max ? `Class ${min}` : `Classes ${min}-${max}`;
});

// Auto-update timestamps and publish date
courseSchema.pre('save', function(next) {
    if (this.isModified('status') && this.status === 'Published' && !this.publishedAt) {
        this.publishedAt = new Date();
    }
    if (this.isModified()) {
        this.lastUpdated = new Date();
    }
    next();
});

// Method to get class-specific content
courseSchema.methods.getClassContent = function(grade) {
    if (!this.classSpecificContent || this.classSpecificContent.length === 0) {
        return {
            curriculum: this.curriculum,
            projects: [],
            skills: []
        };
    }

    const classContent = this.classSpecificContent.find(content => content.grade === grade);
    return classContent || {
        curriculum: this.curriculum,
        projects: [],
        skills: []
    };
};

module.exports = mongoose.model('Course', courseSchema);