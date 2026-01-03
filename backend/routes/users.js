const express = require('express');
const router = express.Router();
const User = require('../models/User');
const auth = require('../middleware/auth');

// Get user profile
router.get('/profile', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('-password');
        
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        res.json({
            success: true,
            user
        });
    } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get user profile'
        });
    }
});

// Update user profile
router.put('/profile', auth, async (req, res) => {
    try {
        const { name, avatar, settings } = req.body;
        
        const updates = {};
        if (name) updates.name = name;
        if (avatar) updates.avatar = avatar;
        if (settings) updates.settings = { ...req.user.settings, ...settings };
        
        const user = await User.findByIdAndUpdate(
            req.user._id,
            updates,
            { new: true }
        ).select('-password');
        
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        res.json({
            success: true,
            user
        });
    } catch (error) {
        console.error('Update profile error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update profile'
        });
    }
});

// Update user settings
router.put('/settings', auth, async (req, res) => {
    try {
        const { theme, language, defaultModel } = req.body;
        
        const settings = { ...req.user.settings };
        if (theme) settings.theme = theme;
        if (language) settings.language = language;
        if (defaultModel) settings.defaultModel = defaultModel;
        
        const user = await User.findByIdAndUpdate(
            req.user._id,
            { settings },
            { new: true }
        ).select('-password');
        
        res.json({
            success: true,
            user
        });
    } catch (error) {
        console.error('Update settings error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update settings'
        });
    }
});

// Update subscription
router.put('/subscription', auth, async (req, res) => {
    try {
        const { plan, credits } = req.body;
        
        const subscription = { ...req.user.subscription };
        if (plan) subscription.plan = plan;
        if (credits !== undefined) subscription.credits = credits;
        
        const user = await User.findByIdAndUpdate(
            req.user._id,
            { subscription },
            { new: true }
        ).select('-password');
        
        res.json({
            success: true,
            user
        });
    } catch (error) {
        console.error('Update subscription error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update subscription'
        });
    }
});

// Get user credits
router.get('/credits', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('subscription.credits');
        
        res.json({
            success: true,
            credits: user.subscription.credits
        });
    } catch (error) {
        console.error('Get credits error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get credits'
        });
    }
});

// Add credits
router.post('/credits/add', auth, async (req, res) => {
    try {
        const { amount } = req.body;
        
        if (!amount || amount <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Invalid amount'
            });
        }
        
        const user = await User.findById(req.user._id);
        user.subscription.credits += parseInt(amount);
        await user.save();
        
        res.json({
            success: true,
            credits: user.subscription.credits
        });
    } catch (error) {
        console.error('Add credits error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to add credits'
        });
    }
});

module.exports = router;