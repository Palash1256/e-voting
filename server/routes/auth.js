const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User.js');
const { authenticateToken } = require('../middleware/auth.js');
const { sendOTPEmail } = require('../utils/emailService.js');

const router = express.Router();

// Register a new user (Step 1: Send OTP)
router.post('/register', async (req, res) => {
  try {
    const { username, email, password, role } = req.body;

    // Validate required fields
    if (!username || !email || !password) {
      return res.status(400).json({ message: 'Username, email, and password are required' });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Invalid email format' });
    }

    // Validate password length
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long' });
    }

    // Check if user already exists
    const userExists = await User.findOne({
      $or: [{ email }, { username }]
    });

    if (userExists) {
      if (userExists.isEmailVerified) {
        // Check which field matches to send specific message
        if (userExists.email === email && userExists.username === username) {
          return res.status(400).json({ message: 'User already exists with this email and username' });
        } else if (userExists.email === email) {
          return res.status(400).json({ message: 'Email already exists' });
        } else if (userExists.username === username) {
          return res.status(400).json({ message: 'Username already exists' });
        } else {
          return res.status(400).json({ message: 'User already exists' });
        }
      }
      // If user exists but not verified, update and resend OTP
      const otp = userExists.generateOTP();
      await userExists.save();

      try {
        await sendOTPEmail(email, username, otp);
      } catch (emailError) {
        console.error('Email sending failed:', emailError);
        return res.status(500).json({ message: 'Failed to send verification email. Please try again.' });
      }

      return res.status(200).json({
        message: 'OTP sent to your email for verification',
        tempUserId: userExists._id
      });
    }

    // Create new user (not verified yet)
    const user = new User({
      username,
      email,
      password,
      role: role || 'voter',
      isEmailVerified: false
    });

    const otp = user.generateOTP();
    await user.save();

    // Send OTP email
    try {
      await sendOTPEmail(email, username, otp);
    } catch (emailError) {
      console.error('Email sending failed:', emailError);
      // Delete the user if email sending fails
      await User.findByIdAndDelete(user._id);
      return res.status(500).json({ message: 'Failed to send verification email. Please try again.' });
    }

    res.status(201).json({
      message: 'User created. OTP sent to your email for verification',
      tempUserId: user._id
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Registration failed', error: error.message });
  }
});

// Verify OTP and complete registration
router.post('/verify-otp', async (req, res) => {
  try {
    const { tempUserId, otp } = req.body;

    const user = await User.findById(tempUserId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.isEmailVerified) {
      return res.status(400).json({ message: 'Email already verified' });
    }

    if (!user.verifyOTP(otp)) {
      return res.status(400).json({ message: 'Invalid or expired OTP' });
    }

    // Verify email and clear OTP
    user.isEmailVerified = true;
    user.emailVerificationOTP = null;
    user.otpExpires = null;
    await user.save();

    // Generate JWT token
    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET || 'your_jwt_secret',
      { expiresIn: '1d' }
    );

    res.status(200).json({
      message: 'Email verified successfully',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'OTP verification failed', error: error.message });
  }
});

// Resend OTP
router.post('/resend-otp', async (req, res) => {
  try {
    const { tempUserId } = req.body;

    const user = await User.findById(tempUserId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.isEmailVerified) {
      return res.status(400).json({ message: 'Email already verified' });
    }

    const otp = user.generateOTP();
    await user.save();
    await sendOTPEmail(user.email, user.username, otp);

    res.status(200).json({ message: 'OTP resent successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to resend OTP', error: error.message });
  }
});

// Login user
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Find user by email
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    // Check if email is verified
    if (!user.isEmailVerified) {
      return res.status(400).json({ message: 'Please verify your email before logging in' });
    }

    // Verify password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET || 'your_jwt_secret',
      { expiresIn: '1d' }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Login failed', error: error.message });
  }
});

// Get current user
router.get('/me', authenticateToken, async (req, res) => {
  try {
    res.json({ user: req.user });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching user data', error: error.message });
  }
});

module.exports = router;