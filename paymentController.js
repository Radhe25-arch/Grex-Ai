const Razorpay = require('razorpay');
const User = require('../models/User');
const crypto = require('crypto');
const sendEmail = require('../utils/sendEmail');

// Initialize Razorpay
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET
});

// Subscription Plans
const PLANS = {
  pro: { price: 49900, name: 'Pro Plan', period: 'monthly' }, // 499 INR
  elite: { price: 99900, name: 'Elite Plan', period: 'monthly' }, // 999 INR
  enterprise: { price: 249900, name: 'Enterprise Plan', period: 'monthly' } // 2499 INR
};

// Create Subscription Order
exports.createSubscription = async (req, res) => {
  try {
    const { tier } = req.body;
    const userId = req.user.id;

    // Validate tier
    if (!['pro', 'elite', 'enterprise'].includes(tier)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid subscription tier'
      });
    }

    const plan = PLANS[tier];

    // Create Razorpay order
    const order = await razorpay.orders.create({
      amount: plan.price,
      currency: 'INR',
      receipt: `order_${userId}_${Date.now()}`,
      notes: {
        userId,
        tier,
        plan: plan.name
      }
    });

    res.json({
      success: true,
      order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
        tier,
        planName: plan.name
      },
      razorpayKeyId: process.env.RAZORPAY_KEY_ID,
      upiId: process.env.UPI_ID
    });
  } catch (error) {
    console.error('Create subscription error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating subscription',
      error: error.message
    });
  }
};

// Verify Payment and Activate Subscription
exports.verifyPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      tier
    } = req.body;

    const userId = req.user.id;

    // Verify signature
    const sign = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(sign.toString())
      .digest('hex');

    if (razorpay_signature !== expectedSign) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment signature'
      });
    }

    // Update user subscription
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const startDate = new Date();
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + 1);

    user.subscription = {
      tier,
      status: 'active',
      startDate,
      endDate,
      autoRenew: true,
      paymentId: razorpay_payment_id,
      orderId: razorpay_order_id
    };

    await user.save();

    // Send confirmation email
    const plan = PLANS[tier];
    const message = `
      <h1>Subscription Activated! 🎉</h1>
      <p>Hi ${user.fullName},</p>
      <p>Your <strong>${plan.name}</strong> subscription has been successfully activated!</p>
      <h3>Subscription Details:</h3>
      <ul>
        <li>Plan: ${plan.name}</li>
        <li>Amount Paid: ₹${plan.price / 100}</li>
        <li>Start Date: ${startDate.toLocaleDateString()}</li>
        <li>Next Billing Date: ${endDate.toLocaleDateString()}</li>
        <li>Payment ID: ${razorpay_payment_id}</li>
      </ul>
      <p>You now have access to all premium features!</p>
      <p>Thank you for choosing GREX AI.</p>
    `;

    await sendEmail({
      to: user.email,
      subject: `${plan.name} Activated - GREX AI`,
      html: message
    });

    res.json({
      success: true,
      message: 'Subscription activated successfully!',
      subscription: user.subscription
    });
  } catch (error) {
    console.error('Verify payment error:', error);
    res.status(500).json({
      success: false,
      message: 'Error verifying payment',
      error: error.message
    });
  }
};

// Get Available Plans
exports.getPlans = (req, res) => {
  const plans = Object.entries(PLANS).map(([key, value]) => ({
    tier: key,
    name: value.name,
    price: value.price / 100,
    currency: 'INR',
    period: value.period,
    features: getFeaturesForTier(key)
  }));

  res.json({
    success: true,
    plans
  });
};

// Helper function to get features for each tier
function getFeaturesForTier(tier) {
  const features = {
    free: [
      '50 AI requests per day',
      'Basic chat functionality',
      'Basic image generation',
      'Email support'
    ],
    pro: [
      '500 AI requests per day',
      'Advanced chat with context',
      'High-quality image generation',
      'Code assistant',
      'Document analysis',
      'Priority email support'
    ],
    elite: [
      'Unlimited AI requests',
      'All Pro features',
      'Custom AI models',
      'Advanced analytics',
      'Video generation (coming soon)',
      'Priority support 24/7',
      'No ads'
    ],
    enterprise: [
      'Everything in Elite',
      'API access',
      'Dedicated support manager',
      'Custom integrations',
      'Team collaboration',
      'Advanced security features',
      'SLA guarantee'
    ]
  };

  return features[tier] || [];
}

// Cancel Subscription
exports.cancelSubscription = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    if (user.subscription.tier === 'free') {
      return res.status(400).json({
        success: false,
        message: 'No active subscription to cancel'
      });
    }

    // Keep subscription active until end date but disable auto-renew
    user.subscription.autoRenew = false;
    user.subscription.status = 'cancelled';
    await user.save();

    res.json({
      success: true,
      message: 'Subscription cancelled. You can continue using premium features until the end of your billing period.',
      expiresOn: user.subscription.endDate
    });
  } catch (error) {
    console.error('Cancel subscription error:', error);
    res.status(500).json({
      success: false,
      message: 'Error cancelling subscription',
      error: error.message
    });
  }
};

module.exports = exports;