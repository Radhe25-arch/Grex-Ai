const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: true,
    minlength: 6
  },
  fullName: {
    type: String,
    required: true,
    trim: true
  },
  subscription: {
    tier: {
      type: String,
      enum: ['free', 'pro', 'elite', 'enterprise'],
      default: 'free'
    },
    status: {
      type: String,
      enum: ['active', 'cancelled', 'expired'],
      default: 'active'
    },
    startDate: Date,
    endDate: Date,
    autoRenew: {
      type: Boolean,
      default: false
    },
    paymentId: String,
    orderId: String
  },
  usage: {
    dailyRequests: {
      type: Number,
      default: 0
    },
    lastResetDate: {
      type: Date,
      default: Date.now
    },
    totalRequests: {
      type: Number,
      default: 0
    }
  },
  notifications: {
    email: {
      type: Boolean,
      default: true
    },
    subscriptionReminders: {
      type: Boolean,
      default: true
    }
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  verificationToken: String,
  resetPasswordToken: String,
  resetPasswordExpires: Date,
  lastLogin: Date,
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Hash password before saving
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Check if user can make request based on tier limits
userSchema.methods.canMakeRequest = function() {
  const limits = {
    free: 50,
    pro: 500,
    elite: Infinity,
    enterprise: Infinity
  };

  // Reset daily count if it's a new day
  const today = new Date().setHours(0, 0, 0, 0);
  const lastReset = new Date(this.usage.lastResetDate).setHours(0, 0, 0, 0);

  if (today > lastReset) {
    this.usage.dailyRequests = 0;
    this.usage.lastResetDate = new Date();
  }

  return this.usage.dailyRequests < limits[this.subscription.tier];
};

// Increment request count
userSchema.methods.incrementRequests = function() {
  this.usage.dailyRequests += 1;
  this.usage.totalRequests += 1;
};

module.exports = mongoose.model('User', userSchema);
