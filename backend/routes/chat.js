const express = require('express');
const router = express.Router();
const { GoogleGenerativeAI } = require('@google/generative-ai');
const Conversation = require('../models/Conversation');
const User = require('../models/User');
const auth = require('../middleware/auth');

// Initialize Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || 'your-api-key');

// Helper function to list available models
async function getAvailableModels() {
  try {
    console.log('Listing available models...');
    const models = await genAI.listModels();
    console.log('Available models:');
    models.models.forEach(model => {
      console.log(`- ${model.name} (${model.displayName || 'No display name'})`);
      console.log(`  Supported methods: ${model.supportedGenerationMethods?.join(', ') || 'None'}`);
    });
    return models.models.map(model => model.name);
  } catch (error) {
    console.error('Error listing models:', error);
    return [];
  }
}

// Test connection and models on startup
getAvailableModels();

// Chat with AI
router.post('/message', auth, async (req, res) => {
  try {
    const { 
      message, 
      conversationId, 
      model = 'gemini-pro',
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

    // Try different model names based on availability
    let geminiModelName = model;
    
    // First, let's see what models are available
    let availableModels = [];
    try {
      const models = await genAI.listModels();
      availableModels = models.models.map(m => m.name);
      console.log('Available models from API:', availableModels);
    } catch (error) {
      console.warn('Could not fetch available models:', error.message);
    }
    
    // If requested model is not available, try alternatives
    if (!availableModels.includes(geminiModelName)) {
      console.log(`Model ${geminiModelName} not available. Trying alternatives...`);
      
      // Try these model names in order
      const modelAlternatives = [
        'models/gemini-pro',  // Try with models/ prefix
        'gemini-pro',
        'models/gemini-1.0-pro',
        'gemini-1.0-pro',
        'models/text-bison-001',  // Fallback to older model
      ];
      
      for (const altModel of modelAlternatives) {
        if (availableModels.includes(altModel) || availableModels.includes(altModel.replace('models/', ''))) {
          geminiModelName = altModel;
          console.log(`Using alternative model: ${geminiModelName}`);
          break;
        }
      }
      
      // If still no model found, use the first available or default
      if (!availableModels.includes(geminiModelName) && availableModels.length > 0) {
        geminiModelName = availableModels[0];
        console.log(`Using first available model: ${geminiModelName}`);
      }
    }
    
    console.log(`Final model selected: ${geminiModelName}`);

    // Get AI response
    const geminiModel = genAI.getGenerativeModel({ 
      model: geminiModelName,
      generationConfig: {
        temperature: parseFloat(temperature),
        maxOutputTokens: parseInt(maxTokens),
        topP: 0.95,
        topK: 40
      }
    });

    let aiResponse = '';
    
    try {
      // Prepare the prompt
      const prompt = message;
      
      // For chat history, convert to Gemini format
      const history = conversation.messages
        .filter(msg => msg.role !== 'system')
        .map(msg => ({
          role: msg.role === 'user' ? 'user' : 'model',
          parts: [{ text: msg.content }]
        }));
      
      // Start chat with history
      const chat = geminiModel.startChat({
        history: history.slice(-10), // Last 10 messages for context
        generationConfig: {
          maxOutputTokens: parseInt(maxTokens),
          temperature: parseFloat(temperature),
          topP: 0.95,
          topK: 40
        },
      });

      const result = await chat.sendMessage(prompt);
      aiResponse = result.response.text();
      
    } catch (chatError) {
      console.error('Chat sendMessage error:', chatError);
      
      // Fallback to simple generateContent if chat fails
      try {
        const result = await geminiModel.generateContent(prompt);
        aiResponse = result.response.text();
      } catch (generateError) {
        throw new Error(`Both chat and generateContent failed: ${generateError.message}`);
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
      modelUsed: geminiModelName // Return which model was actually used
    });

  } catch (error) {
    console.error('Chat error:', error);
    
    // More detailed error logging
    if (error.message.includes('404')) {
      console.error('Model not found error. Please check:');
      console.error('1. Your API key is valid');
      console.error('2. You have access to Gemini API');
      console.error('3. The model name is correct for your region');
    }
    
    res.status(500).json({ 
      success: false, 
      message: 'Failed to get AI response',
      error: error.message,
      errorType: error.name
    });
  }
});

// Get available models endpoint
router.get('/models', auth, async (req, res) => {
  try {
    let availableModels = [];
    try {
      const models = await genAI.listModels();
      availableModels = models.models.map(model => ({
        name: model.name,
        displayName: model.displayName || model.name.replace('models/', ''),
        supportedMethods: model.supportedGenerationMethods || [],
        description: model.description || '',
        inputTokenLimit: model.inputTokenLimit || 'Unknown',
        outputTokenLimit: model.outputTokenLimit || 'Unknown'
      }));
    } catch (error) {
      console.warn('Could not fetch models from API:', error.message);
      // Fallback to known models
      availableModels = [
        {
          name: 'models/gemini-pro',
          displayName: 'Gemini Pro',
          description: 'Standard Gemini model for text generation'
        },
        {
          name: 'gemini-pro',
          displayName: 'Gemini Pro (short name)',
          description: 'Standard Gemini model'
        }
      ];
    }

    res.json({
      success: true,
      models: availableModels,
      defaultModel: 'gemini-pro'
    });
  } catch (error) {
    console.error('Get models error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to get available models'
    });
  }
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

// Test endpoint to check API key and models
router.get('/test', auth, async (req, res) => {
  try {
    console.log('Testing Gemini API connection...');
    
    // Test 1: List models
    let models;
    try {
      models = await genAI.listModels();
      console.log('Successfully listed models');
    } catch (error) {
      return res.json({
        success: false,
        message: 'Failed to list models',
        error: error.message,
        suggestion: 'Check your API key and ensure it has access to Gemini API'
      });
    }
    
    // Test 2: Try to generate content with a known model
    const availableModels = models.models.map(m => m.name);
    console.log('Available models:', availableModels);
    
    // Try to use the first available model
    const testModelName = availableModels[0];
    console.log(`Testing with model: ${testModelName}`);
    
    try {
      const testModel = genAI.getGenerativeModel({ model: testModelName });
      const testResult = await testModel.generateContent('Hello');
      const testResponse = testResult.response.text();
      
      res.json({
        success: true,
        message: 'API connection successful',
        availableModels: availableModels,
        testModel: testModelName,
        testResponse: testResponse.substring(0, 100) + '...',
        recommendation: `Use model: ${testModelName} in your requests`
      });
    } catch (generateError) {
      res.json({
        success: false,
        message: 'Model test failed',
        availableModels: availableModels,
        error: generateError.message,
        recommendation: 'Try using a different model from the available list'
      });
    }
    
  } catch (error) {
    console.error('Test endpoint error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Test failed',
      error: error.message 
    });
  }
});

module.exports = router;