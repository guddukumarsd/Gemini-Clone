        const API_BASE_URL = 'http://localhost:5000/api';
        let isLoading = false;

        // DOM Elements
        const registerForm = document.getElementById('registerForm');
        const nameInput = document.getElementById('name');
        const emailInput = document.getElementById('email');
        const passwordInput = document.getElementById('password');
        const confirmPasswordInput = document.getElementById('confirmPassword');
        const registerBtn = document.getElementById('registerBtn');
        const messageDiv = document.getElementById('message');
        const nameError = document.getElementById('nameError');
        const emailError = document.getElementById('emailError');
        const passwordError = document.getElementById('passwordError');
        const confirmPasswordError = document.getElementById('confirmPasswordError');
        const strengthText = document.getElementById('strengthText');
        const strengthFill = document.getElementById('strengthFill');

        // Validate email
        function validateEmail(email) {
            const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            return re.test(email);
        }

        // Check password strength
        function checkPasswordStrength(password) {
            let strength = 0;
            
            if (password.length >= 8) strength++;
            if (/[A-Z]/.test(password)) strength++;
            if (/[a-z]/.test(password)) strength++;
            if (/[0-9]/.test(password)) strength++;
            if (/[^A-Za-z0-9]/.test(password)) strength++;
            
            return strength;
        }

        // Update password strength indicator
        function updatePasswordStrength(password) {
            const strength = checkPasswordStrength(password);
            const strengthLabels = ['Very Weak', 'Weak', 'Fair', 'Good', 'Strong', 'Very Strong'];
            const strengthColors = ['#ea4335', '#fbbc05', '#fbbc05', '#34a853', '#34a853', '#34a853'];
            const strengthWidths = [20, 40, 60, 80, 90, 100];
            
            strengthText.textContent = `Password strength: ${strengthLabels[strength]}`;
            strengthFill.style.width = `${strengthWidths[strength]}%`;
            strengthFill.style.background = strengthColors[strength];
        }

        // Show error message
        function showError(element, message) {
            element.textContent = message;
            element.classList.add('show');
        }

        // Clear error
        function clearError(element) {
            element.textContent = '';
            element.classList.remove('show');
        }

        // Show message
        function showMessage(type, text) {
            messageDiv.textContent = text;
            messageDiv.className = `message ${type}`;
        }

        // Clear message
        function clearMessage() {
            messageDiv.textContent = '';
            messageDiv.className = 'message';
        }

        // Set loading state
        function setLoading(loading) {
            isLoading = loading;
            registerBtn.disabled = loading;
            registerBtn.classList.toggle('loading', loading);
        }

        // Handle registration
        async function handleRegistration(name, email, password) {
            try {
                setLoading(true);
                clearMessage();

                const response = await fetch(`${API_BASE_URL}/auth/register`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ name, email, password })
                });

                const data = await response.json();

                if (data.success) {
                    // Store token and user data
                    localStorage.setItem('token', data.token);
                    localStorage.setItem('user', JSON.stringify(data.user));
                    
                    showMessage('success', 'Account created successfully! Redirecting...');
                    
                    // Redirect to chat page after delay
                    setTimeout(() => {
                        window.location.href = 'chat.html';
                    }, 1000);
                } else {
                    if (data.errors) {
                        data.errors.forEach(error => {
                            if (error.path === 'email') {
                                showError(emailError, error.msg);
                            } else if (error.path === 'password') {
                                showError(passwordError, error.msg);
                            }
                        });
                    } else {
                        showMessage('error', data.message || 'Registration failed');
                    }
                }
            } catch (error) {
                console.error('Registration error:', error);
                showMessage('error', 'Failed to connect to server');
            } finally {
                setLoading(false);
            }
        }

        // Form validation
        function validateForm() {
            let isValid = true;
            const name = nameInput.value.trim();
            const email = emailInput.value.trim();
            const password = passwordInput.value;
            const confirmPassword = confirmPasswordInput.value;

            clearError(nameError);
            clearError(emailError);
            clearError(passwordError);
            clearError(confirmPasswordError);

            // Validate name
            if (!name) {
                showError(nameError, 'Name is required');
                isValid = false;
            } else if (name.length < 2) {
                showError(nameError, 'Name must be at least 2 characters');
                isValid = false;
            }

            // Validate email
            if (!email) {
                showError(emailError, 'Email is required');
                isValid = false;
            } else if (!validateEmail(email)) {
                showError(emailError, 'Please enter a valid email');
                isValid = false;
            }

            // Validate password
            if (!password) {
                showError(passwordError, 'Password is required');
                isValid = false;
            } else if (password.length < 6) {
                showError(passwordError, 'Password must be at least 6 characters');
                isValid = false;
            }

            // Validate confirm password
            if (!confirmPassword) {
                showError(confirmPasswordError, 'Please confirm your password');
                isValid = false;
            } else if (password !== confirmPassword) {
                showError(confirmPasswordError, 'Passwords do not match');
                isValid = false;
            }

            return isValid;
        }

        // Event Listeners
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            if (validateForm() && !isLoading) {
                const name = nameInput.value.trim();
                const email = emailInput.value.trim();
                const password = passwordInput.value;
                await handleRegistration(name, email, password);
            }
        });

        // Password strength indicator
        passwordInput.addEventListener('input', () => {
            updatePasswordStrength(passwordInput.value);
            clearError(passwordError);
        });

        // Clear errors on input
        nameInput.addEventListener('input', () => clearError(nameError));
        emailInput.addEventListener('input', () => clearError(emailError));
        confirmPasswordInput.addEventListener('input', () => clearError(confirmPasswordError));

        // Check if already logged in
        window.addEventListener('DOMContentLoaded', () => {
            const token = localStorage.getItem('token');
            if (token) {
                window.location.href = 'chat.html';
            }
            
            // Initialize password strength
            updatePasswordStrength('');
        });