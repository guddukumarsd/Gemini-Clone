
        const API_BASE_URL = 'http://localhost:5000/api';
        
        // State
        let currentUser = null;
        let currentConversationId = null;
        let uploadedFiles = [];
        let isTyping = false;
        let isLoadingConversations = false;
        let conversations = [];

        // DOM Elements
        const sidebar = document.getElementById('sidebar');
        const mobileOverlay = document.getElementById('mobileOverlay');
        const menuToggle = document.getElementById('menuToggle');
        const chatContainer = document.getElementById('chatContainer');
        const welcomeScreen = document.getElementById('welcomeScreen');
        const conversationHistory = document.getElementById('conversationHistory');
        const messageInput = document.getElementById('messageInput');
        const sendBtn = document.getElementById('sendBtn');
        const uploadBtn = document.getElementById('uploadBtn');
        const micBtn = document.getElementById('micBtn');
        const newChatBtn = document.getElementById('newChatBtn');
        const userMenu = document.getElementById('userMenu');
        const userAvatar = document.getElementById('userAvatar');
        const userName = document.getElementById('userName');
        const userEmail = document.getElementById('userEmail');
        const filePreview = document.getElementById('filePreview');
        const modelSelector = document.getElementById('modelSelector');

        // Initialize
        document.addEventListener('DOMContentLoaded', () => {
            checkAuth();
            setupEventListeners();
            setupMobileMenu();
        });

        // Check authentication
        async function checkAuth() {
            const token = localStorage.getItem('token');
            const userData = localStorage.getItem('user');
            
            if (!token || !userData) {
                window.location.href = 'index.html';
                return;
            }
            
            try {
                const response = await fetch(`${API_BASE_URL}/auth/verify`, {
                    headers: {
                        'Authorization': `Bearer ${token}`
                    }
                });
                
                const data = await response.json();
                
                if (data.success) {
                    currentUser = data.user;
                    updateUserInfo();
                    loadConversations();
                } else {
                    localStorage.removeItem('token');
                    localStorage.removeItem('user');
                    window.location.href = 'index.html';
                }
            } catch (error) {
                console.error('Auth check error:', error);
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                window.location.href = 'index.html';
            }
        }

        // Update user info in UI
        function updateUserInfo() {
            if (!currentUser) return;
            
            const initials = currentUser.name
                .split(' ')
                .map(word => word[0])
                .join('')
                .toUpperCase()
                .substring(0, 2);
            
            userAvatar.textContent = initials;
            userName.textContent = currentUser.name;
            userEmail.textContent = currentUser.email;
        }

        // Setup event listeners
        function setupEventListeners() {
            // Message input
            messageInput.addEventListener('input', updateSendButton);
            messageInput.addEventListener('keydown', handleKeyDown);
            
            // Send button
            sendBtn.addEventListener('click', sendMessage);
            
            // Upload button
            uploadBtn.addEventListener('click', handleFileUpload);
            
            // New chat button
            newChatBtn.addEventListener('click', startNewChat);
            
            // Voice input
            micBtn.addEventListener('click', startVoiceInput);
            
            // User menu
            userMenu.addEventListener('click', () => {
                if (confirm('Are you sure you want to logout?')) {
                    logout();
                }
            });
            
            // Model selector
            modelSelector.addEventListener('click', () => {
                alert('Model selection would open here. Currently using Gemini Pro.');
            });
        }

        // Setup mobile menu
        function setupMobileMenu() {
            if (window.innerWidth <= 768) {
                menuToggle.style.display = 'block';
                menuToggle.addEventListener('click', toggleSidebar);
                mobileOverlay.addEventListener('click', toggleSidebar);
            }
            
            window.addEventListener('resize', () => {
                if (window.innerWidth <= 768) {
                    menuToggle.style.display = 'block';
                } else {
                    menuToggle.style.display = 'none';
                    sidebar.classList.remove('active');
                    mobileOverlay.classList.remove('active');
                }
            });
        }

        // Toggle sidebar on mobile
        function toggleSidebar() {
            sidebar.classList.toggle('active');
            mobileOverlay.classList.toggle('active');
        }

        // Update send button state
        function updateSendButton() {
            const hasText = messageInput.value.trim().length > 0;
            const hasFiles = uploadedFiles.length > 0;
            sendBtn.disabled = !(hasText || hasFiles) || isTyping;
        }

        // Handle key down in message input
        function handleKeyDown(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!sendBtn.disabled) {
                    sendMessage();
                }
            }
            
            // Auto-resize textarea
            messageInput.style.height = 'auto';
            messageInput.style.height = Math.min(messageInput.scrollHeight, 200) + 'px';
        }

        // Send message to AI
        async function sendMessage() {
            const message = messageInput.value.trim();
            if (!message && uploadedFiles.length === 0) return;
            
            // Hide welcome screen
            welcomeScreen.style.display = 'none';
            
            // Add user message to chat
            addMessage(message, 'user');
            
            // Clear input
            messageInput.value = '';
            messageInput.style.height = 'auto';
            uploadedFiles = [];
            filePreview.innerHTML = '';
            updateSendButton();
            
            // Show typing indicator
            showTypingIndicator();
            
            try {
                const token = localStorage.getItem('token');
                const response = await fetch(`${API_BASE_URL}/chat/message`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        message,
                        conversationId: currentConversationId,
                        files: uploadedFiles
                    })
                });
                
                const data = await response.json();
                
                // Remove typing indicator
                removeTypingIndicator();
                
                if (data.success) {
                    // Add AI response
                    addMessage(data.response, 'ai');
                    
                    // Update conversation ID if new conversation
                    if (!currentConversationId) {
                        currentConversationId = data.conversationId;
                        loadConversations();
                    }
                    
                    // Update credits
                    if (currentUser) {
                        currentUser.subscription.credits = data.credits;
                        localStorage.setItem('user', JSON.stringify(currentUser));
                    }
                } else {
                    addMessage(`Error: ${data.message}`, 'ai');
                }
            } catch (error) {
                console.error('Send message error:', error);
                removeTypingIndicator();
                addMessage('Sorry, I encountered an error. Please try again.', 'ai');
            }
        }

        // Send suggestion
        function sendSuggestion(text) {
            messageInput.value = text;
            messageInput.style.height = 'auto';
            messageInput.style.height = Math.min(messageInput.scrollHeight, 200) + 'px';
            updateSendButton();
            sendMessage();
        }

        // Add message to chat UI
        function addMessage(text, sender) {
            const messageDiv = document.createElement('div');
            messageDiv.className = `message ${sender}-message`;
            
            const avatar = document.createElement('div');
            avatar.className = 'message-avatar';
            avatar.textContent = sender === 'user' ? 'U' : 'G';
            
            const content = document.createElement('div');
            content.className = 'message-content';
            
            const textDiv = document.createElement('div');
            textDiv.className = 'message-text';
            textDiv.textContent = text;
            
            content.appendChild(textDiv);
            messageDiv.appendChild(avatar);
            messageDiv.appendChild(content);
            chatContainer.appendChild(messageDiv);
            
            // Scroll to bottom
            chatContainer.scrollTop = chatContainer.scrollHeight;
        }

        // Show typing indicator
        function showTypingIndicator() {
            isTyping = true;
            updateSendButton();
            
            const typingDiv = document.createElement('div');
            typingDiv.className = 'message ai-message';
            typingDiv.id = 'typingIndicator';
            
            const avatar = document.createElement('div');
            avatar.className = 'message-avatar';
            avatar.textContent = 'G';
            
            const content = document.createElement('div');
            content.className = 'message-content';
            
            const typing = document.createElement('div');
            typing.className = 'typing-indicator';
            typing.innerHTML = `
                <div class="typing-dot"></div>
                <div class="typing-dot"></div>
                <div class="typing-dot"></div>
            `;
            
            content.appendChild(typing);
            typingDiv.appendChild(avatar);
            typingDiv.appendChild(content);
            chatContainer.appendChild(typingDiv);
            
            chatContainer.scrollTop = chatContainer.scrollHeight;
        }

        // Remove typing indicator
        function removeTypingIndicator() {
            isTyping = false;
            updateSendButton();
            
            const typingIndicator = document.getElementById('typingIndicator');
            if (typingIndicator) {
                typingIndicator.remove();
            }
        }

        // Handle file upload
        function handleFileUpload() {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/*,.pdf,.txt,.doc,.docx';
            input.multiple = true;
            
            input.onchange = async (e) => {
                const files = Array.from(e.target.files);
                
                if (files.length > 5) {
                    alert('Maximum 5 files allowed');
                    return;
                }
                
                for (const file of files) {
                    if (file.size > 10 * 1024 * 1024) {
                        alert(`File ${file.name} is too large. Maximum size is 10MB.`);
                        continue;
                    }
                    
                    try {
                        const token = localStorage.getItem('token');
                        const formData = new FormData();
                        formData.append('file', file);
                        
                        const response = await fetch(`${API_BASE_URL}/files/upload`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${token}`
                            },
                            body: formData
                        });
                        
                        const data = await response.json();
                        
                        if (data.success) {
                            uploadedFiles.push(data.file);
                            showFilePreview(data.file);
                            updateSendButton();
                        } else {
                            alert(`Failed to upload ${file.name}: ${data.message}`);
                        }
                    } catch (error) {
                        console.error('File upload error:', error);
                        alert(`Failed to upload ${file.name}`);
                    }
                }
            };
            
            input.click();
        }

        // Show file preview
        function showFilePreview(file) {
            const chip = document.createElement('div');
            chip.className = 'file-chip';
            
            chip.innerHTML = `
                <span>📎 ${file.name}</span>
                <span class="remove" onclick="removeFile('${file.name}')">×</span>
            `;
            
            filePreview.appendChild(chip);
        }

        // Remove file
        function removeFile(fileName) {
            uploadedFiles = uploadedFiles.filter(f => f.name !== fileName);
            filePreview.innerHTML = '';
            uploadedFiles.forEach(showFilePreview);
            updateSendButton();
        }

        // Start new chat
        function startNewChat() {
            currentConversationId = null;
            chatContainer.innerHTML = '';
            chatContainer.appendChild(welcomeScreen);
            welcomeScreen.style.display = 'block';
            messageInput.value = '';
            uploadedFiles = [];
            filePreview.innerHTML = '';
            updateSendButton();
            
            // Update active conversation in history
            const activeItems = document.querySelectorAll('.history-item.active');
            activeItems.forEach(item => item.classList.remove('active'));
            
            // Close mobile sidebar
            if (window.innerWidth <= 768) {
                toggleSidebar();
            }
        }

        // Load conversations
        async function loadConversations() {
            if (isLoadingConversations) return;
            
            isLoadingConversations = true;
            
            try {
                const token = localStorage.getItem('token');
                const response = await fetch(`${API_BASE_URL}/conversations`, {
                    headers: {
                        'Authorization': `Bearer ${token}`
                    }
                });
                
                const data = await response.json();
                
                if (data.success) {
                    conversations = data.conversations;
                    updateConversationHistory();
                }
            } catch (error) {
                console.error('Load conversations error:', error);
            } finally {
                isLoadingConversations = false;
            }
        }

        // Update conversation history UI
        function updateConversationHistory() {
            conversationHistory.innerHTML = '';
            
            conversations.forEach(conv => {
                const item = document.createElement('div');
                item.className = 'history-item';
                if (conv._id === currentConversationId) {
                    item.classList.add('active');
                }
                
                item.innerHTML = `
                    <div class="history-icon">
                        <svg width="20" height="20" viewBox="0 0 24 24">
                            <path fill="currentColor" d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/>
                        </svg>
                    </div>
                    <div>${conv.title}</div>
                `;
                
                item.addEventListener('click', () => loadConversation(conv));
                conversationHistory.appendChild(item);
            });
        }

        // Load conversation
        async function loadConversation(conversation) {
            try {
                const token = localStorage.getItem('token');
                const response = await fetch(`${API_BASE_URL}/conversations/${conversation._id}`, {
                    headers: {
                        'Authorization': `Bearer ${token}`
                    }
                });
                
                const data = await response.json();
                
                if (data.success) {
                    currentConversationId = conversation._id;
                    chatContainer.innerHTML = '';
                    welcomeScreen.style.display = 'none';
                    
                    // Add all messages
                    data.conversation.messages.forEach(msg => {
                        addMessage(msg.content, msg.role);
                    });
                    
                    // Update conversation history UI
                    updateConversationHistory();
                    
                    // Close mobile sidebar
                    if (window.innerWidth <= 768) {
                        toggleSidebar();
                    }
                }
            } catch (error) {
                console.error('Load conversation error:', error);
            }
        }

        // Start voice input
        function startVoiceInput() {
            if (!('webkitSpeechRecognition' in window)) {
                alert('Speech recognition not supported in your browser');
                return;
            }
            
            const recognition = new webkitSpeechRecognition();
            recognition.continuous = false;
            recognition.interimResults = false;
            
            recognition.onstart = () => {
                micBtn.style.color = '#ea4335';
            };
            
            recognition.onresult = (event) => {
                const transcript = event.results[0][0].transcript;
                messageInput.value = transcript;
                messageInput.style.height = 'auto';
                messageInput.style.height = Math.min(messageInput.scrollHeight, 200) + 'px';
                updateSendButton();
                micBtn.style.color = '#9aa0a6';
            };
            
            recognition.onerror = () => {
                micBtn.style.color = '#9aa0a6';
            };
            
            recognition.start();
        }

        // Logout
        function logout() {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            window.location.href = 'index.html';
        }

        // Auto-resize textarea on load
        messageInput.style.height = 'auto';
        messageInput.style.height = messageInput.scrollHeight + 'px';
 