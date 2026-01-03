const express = require('express');
const router = express.Router();
const Conversation = require('../models/Conversation');
const auth = require('../middleware/auth');

// Get all conversations for user
router.get('/', auth, async (req, res) => {
  try {
    const conversations = await Conversation.find({
      user: req.user._id,
      isArchived: false
    })
    .sort({ updatedAt: -1 })
    .select('title messages model createdAt updatedAt isStarred tags');

    res.json({
      success: true,
      conversations
    });
  } catch (error) {
    console.error('Get conversations error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to get conversations' 
    });
  }
});

// Get single conversation
router.get('/:id', auth, async (req, res) => {
  try {
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      user: req.user._id
    });

    if (!conversation) {
      return res.status(404).json({ 
        success: false, 
        message: 'Conversation not found' 
      });
    }

    res.json({
      success: true,
      conversation
    });
  } catch (error) {
    console.error('Get conversation error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to get conversation' 
    });
  }
});

// Update conversation
router.put('/:id', auth, async (req, res) => {
  try {
    const { title, isStarred, isArchived, tags } = req.body;

    const conversation = await Conversation.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { title, isStarred, isArchived, tags },
      { new: true }
    );

    if (!conversation) {
      return res.status(404).json({ 
        success: false, 
        message: 'Conversation not found' 
      });
    }

    res.json({
      success: true,
      conversation
    });
  } catch (error) {
    console.error('Update conversation error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to update conversation' 
    });
  }
});

// Delete conversation
router.delete('/:id', auth, async (req, res) => {
  try {
    const conversation = await Conversation.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id
    });

    if (!conversation) {
      return res.status(404).json({ 
        success: false, 
        message: 'Conversation not found' 
      });
    }

    res.json({
      success: true,
      message: 'Conversation deleted successfully'
    });
  } catch (error) {
    console.error('Delete conversation error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to delete conversation' 
    });
  }
});

// Search conversations
router.get('/search/:query', auth, async (req, res) => {
  try {
    const query = req.params.query;
    
    const conversations = await Conversation.find({
      user: req.user._id,
      $or: [
        { title: { $regex: query, $options: 'i' } },
        { 'messages.content': { $regex: query, $options: 'i' } }
      ]
    }).select('title messages model createdAt updatedAt');

    res.json({
      success: true,
      conversations
    });
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to search conversations' 
    });
  }
});

module.exports = router;