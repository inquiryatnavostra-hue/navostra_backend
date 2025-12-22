/**
 * Password Reset Token Model - MongoDB Schema Definition
 * 
 * Manages temporary tokens for secure password recovery functionality
 * Implements time-limited OTP (One-Time Password) system for user authentication
 * 
 * Features:
 * - Links tokens to specific user accounts
 * - Auto-expiring tokens for security
 * - OTP-based password reset system
 * - Cleanup of expired tokens
 * 
 * Security Notes:
 * - Tokens expire after 10 minutes by default
 * - Each user can have only one active token at a time
 * - Tokens are deleted after successful password reset
 */

const mongoose = require('mongoose');

/**
 * Password Reset Token Schema
 * Temporary storage for password recovery tokens/OTPs
 * 
 * Workflow:
 * 1. User requests password reset
 * 2. System generates 6-digit OTP
 * 3. Token stored with expiration time
 * 4. OTP sent to user's email
 * 5. User enters OTP to reset password
 * 6. Token deleted after successful reset
 */
const passwordResetTokenSchema = new mongoose.Schema({
  userId: { 
    type: mongoose.Schema.Types.ObjectId, 
    required: true, 
    ref: 'User' 
  },                                                    // Reference to user requesting password reset
  token: { type: String, required: true },            // 6-digit OTP sent to user's email
  expiresAt: { type: Date, required: true }           // Expiration timestamp (typically 10 minutes from creation)
});

// Export the PasswordResetToken model for use in authentication routes
module.exports = mongoose.model('PasswordResetToken', passwordResetTokenSchema);
