const express = require('express');
const router = express.Router();
const { GoogleGenerativeAI } = require('@google/generative-ai');
const Conversation = require('../models/Conversation');
const User = require('../models/User');
const auth = require('../middleware/auth');

// Initialize Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || 'your-api-key');

// Store the working model
let WORKING_MODEL = null;

// Try to determine working model on startup
async function initializeModel() {
  console.log('Initializing Gemini model...');
  
  const modelCandidates = [
    'gemini-1.5-pro',
    'gemini-1.5-flash',
    'gemini-pro',
    'gemini-1.0-pro',
    'models/gemini-pro'
  ];
  
  for (const modelName of modelCandidates) {
    try {
      console.log(`Testing model: ${modelName}`);
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent('Hello');
      WORKING_MODEL = modelName;
      console.log(`✅ Model initialized successfully: ${modelName}`);
      console.log(`Test response: "${result.response.text().substring(0, 50)}..."`);
      return;
    } catch (error) {
      console.log(`❌ ${modelName} failed: ${error.message.split('\n')[0]}`);
    }
  }
  
  console.log('⚠️ Could not initialize any model. Please check your API key and billing.');
  WORKING_MODEL = 'gemini-pro'; // Default fallback
}

// Initialize on startup
initializeModel();

// Chat with AI
router.post('/message', auth, async (req, res) => {
  try {
    const { 
      message, 
      conversationId, 
      model = WORKING_MODEL || 'gemini-pro',
      temperature = 0.7,
      maxTokens = 2048,
      files = []
    } = req.body;

    const userId = req.user._id;

    // Check user credits
    const user = await User.findById(userId);
    if (user.subscription.credits <= 0) {
      return res.status(402).json({ 
        success: false, 
        message: 'Insufficient credits. Please upgrade your plan.' 
      });
    }

    let conversation;
    if (conversationId) {
      conversation = await Conversation.findOne({
        _id: conversationId,
        user: userId
      });
    }

    // Create new conversation if doesn't exist
    if (!conversation) {
      conversation = new Conversation({
        user: userId,
        title: message.substring(0, 50) + (message.length > 50 ? '...' : ''),
        model,
        messages: []
      });
    }

    // Add user message
    conversation.messages.push({
      role: 'user',
      content: message,
      files: files.map(file => ({
        url: file.url,
        name: file.name,
        type: file.type,
        size: file.size
      }))
    });

    // Save conversation
    await conversation.save();

    // Try to use the requested model, fallback to working model
    let modelToUse = model;
    let geminiModel;
    
    try {
      geminiModel = genAI.getGenerativeModel({ 
        model: modelToUse,
        generationConfig: {
          temperature: parseFloat(temperature),
          maxOutputTokens: parseInt(maxTokens),
          topP: 0.95,
          topK: 40
        }
      });
    } catch (modelError) {
      console.log(`Model ${modelToUse} not available, using ${WORKING_MODEL || 'gemini-pro'}`);
      modelToUse = WORKING_MODEL || 'gemini-pro';
      geminiModel = genAI.getGenerativeModel({ 
        model: modelToUse,
        generationConfig: {
          temperature: parseFloat(temperature),
          maxOutputTokens: parseInt(maxTokens),
          topP: 0.95,
          topK: 40
        }
      });
    }

    let aiResponse = '';
    
    try {
      // Get chat history
      const history = conversation.messages
        .filter(msg => msg.role !== 'system')
        .map(msg => ({
          role: msg.role === 'user' ? 'user' : 'model',
          parts: [{ text: msg.content }]
        }));
      
      // Start chat with history
      const chat = geminiModel.startChat({
        history: history.slice(-10), // Last 10 messages
        generationConfig: {
          maxOutputTokens: parseInt(maxTokens),
          temperature: parseFloat(temperature),
          topP: 0.95,
          topK: 40
        },
      });

      const result = await chat.sendMessage(message);
      aiResponse = result.response.text();
      
    } catch (chatError) {
      console.error('Chat error, trying simple generation:', chatError.message);
      
      // Fallback to simple generateContent
      try {
        const result = await geminiModel.generateContent(message);
        aiResponse = result.response.text();
      } catch (generateError) {
        console.error('Generate content also failed:', generateError.message);
        
        // Last resort: try with different model
        try {
          const fallbackModel = genAI.getGenerativeModel({ 
            model: 'gemini-1.0-pro',
            generationConfig: {
              temperature: parseFloat(temperature),
              maxOutputTokens: parseInt(maxTokens),
            }
          });
          const result = await fallbackModel.generateContent(message);
          aiResponse = result.response.text();
          modelToUse = 'gemini-1.0-pro';
        } catch (finalError) {
          throw new Error(`All model attempts failed. Last error: ${finalError.message}`);
        }
      }
    }

    // Add AI response to conversation
    conversation.messages.push({
      role: 'assistant',
      content: aiResponse
    });

    // Update conversation title if it's the first response
    if (conversation.messages.length === 2) {
      conversation.title = aiResponse.substring(0, 50) + (aiResponse.length > 50 ? '...' : '');
    }

    await conversation.save();

    // Deduct credit
    user.subscription.credits -= 1;
    await user.save();

    res.json({
      success: true,
      conversationId: conversation._id,
      response: aiResponse,
      credits: user.subscription.credits,
      modelUsed: modelToUse
    });

  } catch (error) {
    console.error('Chat endpoint error:', error);
    
    // More specific error messages
    let userMessage = 'Failed to get AI response';
    let statusCode = 500;
    
    if (error.message.includes('API key')) {
      userMessage = 'Invalid API key. Please check your Gemini API key.';
      statusCode = 401;
    } else if (error.message.includes('404')) {
      userMessage = 'Model not available. Please check your API key permissions.';
      statusCode = 400;
    } else if (error.message.includes('billing') || error.message.includes('quota')) {
      userMessage = 'Billing not enabled or quota exceeded. Please enable billing.';
      statusCode = 402;
    }
    
    res.status(statusCode).json({ 
      success: false, 
      message: userMessage,
      error: error.message 
    });
  }
});

// Get available models
router.get('/models', auth, (req, res) => {
  // Since listModels might not be available, provide a static list
  const models = {
    'gemini-1.5-pro': {
      name: 'Gemini 1.5 Pro',
      description: 'Latest model for complex tasks',
      maxTokens: 8192,
      supportsImages: true
    },
    'gemini-1.5-flash': {
      name: 'Gemini 1.5 Flash',
      description: 'Fast and efficient',
      maxTokens: 8192,
      supportsImages: true
    },
    'gemini-1.0-pro': {
      name: 'Gemini 1.0 Pro',
      description: 'Stable production model',
      maxTokens: 2048,
      supportsImages: false
    },
    'gemini-pro': {
      name: 'Gemini Pro',
      description: 'Standard model (may be deprecated)',
      maxTokens: 2048,
      supportsImages: false
    }
  };

  res.json({
    success: true,
    models,
    currentModel: WORKING_MODEL,
    defaultModel: 'gemini-1.0-pro'
  });
});

// Get conversation history
router.get('/history/:conversationId', auth, async (req, res) => {
  try {
    const conversation = await Conversation.findOne({
      _id: req.params.conversationId,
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
    console.error('Get history error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to get conversation history' 
    });
  }
});

// Get all user conversations
router.get('/conversations', auth, async (req, res) => {
  try {
    const conversations = await Conversation.find({
      user: req.user._id
    })
      .sort({ updatedAt: -1 })
      .select('_id title model messages updatedAt createdAt');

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

// Delete a conversation
router.delete('/:conversationId', auth, async (req, res) => {
  try {
    const conversation = await Conversation.findOneAndDelete({
      _id: req.params.conversationId,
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

// Test endpoint
router.get('/test', auth, async (req, res) => {
  try {
    console.log('Testing Gemini API...');
    
    // Test with common models
    const testModels = ['gemini-1.0-pro', 'gemini-pro', 'gemini-1.5-pro'];
    const results = [];
    
    for (const modelName of testModels) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent('Hello, are you working?');
        results.push({
          model: modelName,
          status: 'success',
          response: result.response.text().substring(0, 100) + '...'
        });
      } catch (error) {
        results.push({
          model: modelName,
          status: 'failed',
          error: error.message.split('\n')[0]
        });
      }
    }
    
    // Determine best model
    const workingModel = results.find(r => r.status === 'success');
    
    res.json({
      success: true,
      testResults: results,
      recommendation: workingModel ? 
        `Use model: ${workingModel.model}` : 
        'No models working. Check API key and billing.',
      workingModel: workingModel ? workingModel.model : null,
      troubleshooting: !workingModel ? [
        '1. Check if GEMINI_API_KEY is set in .env file',
        '2. Enable billing at https://console.cloud.google.com/',
        '3. Make sure Gemini API is enabled in Google Cloud Console',
        '4. Try creating a new API key'
      ] : []
    });
    
  } catch (error) {
    console.error('Test endpoint error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Test failed',
      error: error.message 
    });
  }
});

// Simple health check
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Chat API is running',
    workingModel: WORKING_MODEL,
    timestamp: new Date().toISOString()
  });
});

module.exports = router;