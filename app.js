/* ============================================
   TaskFlow - Application Logic
   ============================================ */

// ---- Utility: HTML Sanitization ----
function sanitizeHTML(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function escapeForDisplay(str) {
    return sanitizeHTML(str);
}

// ---- Data Layer (localStorage) ----
const DB = {
    USERS_KEY: 'taskflow_users',
    TASKS_KEY: 'taskflow_tasks',
    SESSION_KEY: 'taskflow_session',
    LOGIN_ATTEMPTS_KEY: 'taskflow_login_attempts',

    getUsers() {
        return JSON.parse(localStorage.getItem(this.USERS_KEY) || '[]');
    },
    saveUsers(users) {
        localStorage.setItem(this.USERS_KEY, JSON.stringify(users));
    },
    getTasks() {
        return JSON.parse(localStorage.getItem(this.TASKS_KEY) || '[]');
    },
    saveTasks(tasks) {
        localStorage.setItem(this.TASKS_KEY, JSON.stringify(tasks));
    },
    getSession() {
        return JSON.parse(localStorage.getItem(this.SESSION_KEY) || 'null');
    },
    setSession(user) {
        localStorage.setItem(this.SESSION_KEY, JSON.stringify(user));
    },
    clearSession() {
        localStorage.removeItem(this.SESSION_KEY);
    },
    getLoginAttempts(email) {
        const attempts = JSON.parse(localStorage.getItem(this.LOGIN_ATTEMPTS_KEY) || '{}');
        return attempts[email] || { count: 0, lockedUntil: null };
    },
    setLoginAttempts(email, data) {
        const attempts = JSON.parse(localStorage.getItem(this.LOGIN_ATTEMPTS_KEY) || '{}');
        attempts[email] = data;
        localStorage.setItem(this.LOGIN_ATTEMPTS_KEY, JSON.stringify(attempts));
    }
};

// ---- Seed default admin user ----
(function seedData() {
    const users = DB.getUsers();
    if (users.length === 0) {
        DB.saveUsers([
            {
                id: 'usr_admin',
                name: 'Admin',
                email: 'admin@test.com',
                password: 'Abc@1234',
                role: 'admin',
                createdAt: new Date().toISOString()
            }
        ]);
    }
})();

// ---- Validation Helpers ----
const Validator = {
    isValidEmail(email) {
        // Standard email regex
        return /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/.test(email);
    },

    isStrongPassword(password) {
        // At least 8 chars
        return password.length >= 8;
    },

    getPasswordStrength(password) {
        let score = 0;
        if (password.length >= 8) score++;
        if (password.length >= 12) score++;
        if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
        if (/\d/.test(password)) score++;
        if (/[^a-zA-Z0-9]/.test(password)) score++;

        if (score <= 1) return { level: 'weak', text: 'Yếu', color: '#ef4444', percent: 20 };
        if (score <= 2) return { level: 'fair', text: 'Trung bình', color: '#f59e0b', percent: 40 };
        if (score <= 3) return { level: 'good', text: 'Khá', color: '#3b82f6', percent: 65 };
        if (score <= 4) return { level: 'strong', text: 'Mạnh', color: '#10b981', percent: 85 };
        return { level: 'very-strong', text: 'Rất mạnh', color: '#10b981', percent: 100 };
    },

    sanitizeName(name) {
        // Remove HTML tags and trim
        return name.replace(/<[^>]*>/g, '').trim();
    }
};

// ---- Toast Notifications ----
const Toast = {
    show(message, type = 'info', duration = 3500) {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        const icons = { success: '✅', error: '❌', info: 'ℹ️' };
        toast.className = `toast toast-${type}`;
        toast.innerHTML = `
            <span class="toast-icon">${icons[type] || icons.info}</span>
            <span class="toast-message">${escapeForDisplay(message)}</span>
            <button class="toast-close" aria-label="Đóng">✕</button>
        `;
        container.appendChild(toast);

        const closeBtn = toast.querySelector('.toast-close');
        const remove = () => {
            toast.style.animation = 'toastSlideOut 0.3s ease forwards';
            setTimeout(() => toast.remove(), 300);
        };
        closeBtn.addEventListener('click', remove);
        setTimeout(remove, duration);
    },
    success(msg) { this.show(msg, 'success'); },
    error(msg) { this.show(msg, 'error'); },
    info(msg) { this.show(msg, 'info'); }
};

// ---- App State ----
const AppState = {
    currentUser: null,
    currentFilter: 'all',
    currentPriorityFilter: null,
    searchQuery: '',
    sortBy: 'created-desc',
    isSubmitting: false
};

// ---- Auth Module ----
const Auth = {
    init() {
        this.bindEvents();
        this.checkSession();
    },

    bindEvents() {
        // Toggle auth pages
        document.getElementById('show-register').addEventListener('click', (e) => {
            e.preventDefault();
            this.showPage('register');
        });
        document.getElementById('show-login').addEventListener('click', (e) => {
            e.preventDefault();
            this.showPage('login');
        });

        // Form submissions
        document.getElementById('login-form').addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleLogin();
        });
        document.getElementById('register-form').addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleRegister();
        });

        // Toggle password visibility
        document.getElementById('toggle-login-password').addEventListener('click', () => {
            this.togglePasswordVisibility('login-password', 'toggle-login-password');
        });
        document.getElementById('toggle-register-password').addEventListener('click', () => {
            this.togglePasswordVisibility('register-password', 'toggle-register-password');
        });

        // Password strength indicator
        document.getElementById('register-password').addEventListener('input', (e) => {
            this.updatePasswordStrength(e.target.value);
        });

        // Logout
        document.getElementById('logout-btn').addEventListener('click', () => {
            this.logout();
        });

        // Enter key support
        document.querySelectorAll('.auth-card input').forEach(input => {
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    const form = input.closest('form');
                    if (form) form.dispatchEvent(new Event('submit'));
                }
            });
        });
    },

    showPage(page) {
        const loginPage = document.getElementById('login-page');
        const registerPage = document.getElementById('register-page');
        if (page === 'register') {
            loginPage.style.display = 'none';
            registerPage.style.display = 'block';
            registerPage.style.animation = 'fadeInUp 0.4s ease';
        } else {
            registerPage.style.display = 'none';
            loginPage.style.display = 'block';
            loginPage.style.animation = 'fadeInUp 0.4s ease';
        }
        this.clearErrors();
    },

    clearErrors() {
        document.querySelectorAll('.error-message').forEach(el => el.textContent = '');
        document.querySelectorAll('.form-alert').forEach(el => {
            el.className = 'form-alert';
            el.textContent = '';
        });
        document.querySelectorAll('.input-error').forEach(el => el.classList.remove('input-error'));
    },

    setFieldError(fieldId, message) {
        const errorEl = document.getElementById(fieldId + '-error');
        const inputEl = document.getElementById(fieldId);
        if (errorEl) errorEl.textContent = message;
        if (inputEl) inputEl.classList.add('input-error');
    },

    clearFieldError(fieldId) {
        const errorEl = document.getElementById(fieldId + '-error');
        const inputEl = document.getElementById(fieldId);
        if (errorEl) errorEl.textContent = '';
        if (inputEl) inputEl.classList.remove('input-error');
    },

    setFormAlert(formPrefix, message, type = 'error') {
        const alertEl = document.getElementById(formPrefix + '-alert');
        if (alertEl) {
            alertEl.textContent = message;
            alertEl.className = `form-alert alert-${type}`;
        }
    },

    togglePasswordVisibility(inputId, toggleId) {
        const input = document.getElementById(inputId);
        const toggle = document.getElementById(toggleId);
        if (input.type === 'password') {
            input.type = 'text';
            toggle.textContent = '🙈';
        } else {
            input.type = 'password';
            toggle.textContent = '👁';
        }
    },

    updatePasswordStrength(password) {
        const fill = document.getElementById('strength-fill');
        const text = document.getElementById('strength-text');
        if (!password) {
            fill.style.width = '0%';
            text.textContent = '';
            return;
        }
        const strength = Validator.getPasswordStrength(password);
        fill.style.width = strength.percent + '%';
        fill.style.background = strength.color;
        text.textContent = strength.text;
        text.style.color = strength.color;
    },

    handleLogin() {
        if (AppState.isSubmitting) return;
        this.clearErrors();

        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;

        // Validate
        let hasError = false;
        if (!email) {
            this.setFieldError('login-email', 'Vui lòng nhập email');
            hasError = true;
        } else if (!Validator.isValidEmail(email)) {
            this.setFieldError('login-email', 'Email không hợp lệ');
            hasError = true;
        }
        if (!password) {
            this.setFieldError('login-password', 'Vui lòng nhập mật khẩu');
            hasError = true;
        }
        if (hasError) return;

        // Check login attempts (lockout after 5 failed attempts)
        const attempts = DB.getLoginAttempts(email);
        if (attempts.lockedUntil && new Date(attempts.lockedUntil) > new Date()) {
            const remainingSec = Math.ceil((new Date(attempts.lockedUntil) - new Date()) / 1000);
            this.setFormAlert('login', `Tài khoản bị khóa tạm thời. Vui lòng thử lại sau ${remainingSec} giây.`);
            return;
        }

        // Simulate loading
        AppState.isSubmitting = true;
        const btn = document.getElementById('login-submit-btn');
        btn.querySelector('.btn-text').textContent = 'Đang xử lý...';
        btn.disabled = true;

        setTimeout(() => {
            const users = DB.getUsers();
            const user = users.find(u => u.email.toLowerCase() === email.toLowerCase() && u.password === password);

            if (user) {
                // Reset attempts on success
                DB.setLoginAttempts(email, { count: 0, lockedUntil: null });
                AppState.currentUser = user;
                DB.setSession(user);
                this.showDashboard();
                Toast.success(`Chào mừng ${escapeForDisplay(user.name)}!`);
            } else {
                // Increment failed attempts
                const newCount = (attempts.count || 0) + 1;
                const lockData = { count: newCount, lockedUntil: null };
                if (newCount >= 5) {
                    // Lock for 30 seconds
                    lockData.lockedUntil = new Date(Date.now() + 30000).toISOString();
                    this.setFormAlert('login', `Đăng nhập thất bại 5 lần. Tài khoản bị khóa 30 giây.`);
                } else {
                    this.setFormAlert('login', `Sai email hoặc mật khẩu. Còn ${5 - newCount} lần thử.`);
                }
                DB.setLoginAttempts(email, lockData);
            }

            AppState.isSubmitting = false;
            btn.querySelector('.btn-text').textContent = 'Đăng nhập';
            btn.disabled = false;
        }, 600);
    },

    handleRegister() {
        if (AppState.isSubmitting) return;
        this.clearErrors();

        const name = document.getElementById('register-name').value.trim();
        const email = document.getElementById('register-email').value.trim();
        const password = document.getElementById('register-password').value;
        const confirmPassword = document.getElementById('register-confirm-password').value;

        // Validate
        let hasError = false;

        if (!name) {
            this.setFieldError('register-name', 'Vui lòng nhập họ tên');
            hasError = true;
        } else if (name.length < 2) {
            this.setFieldError('register-name', 'Họ tên phải có ít nhất 2 ký tự');
            hasError = true;
        } else if (name.length > 100) {
            this.setFieldError('register-name', 'Họ tên không được quá 100 ký tự');
            hasError = true;
        }

        if (!email) {
            this.setFieldError('register-email', 'Vui lòng nhập email');
            hasError = true;
        } else if (!Validator.isValidEmail(email)) {
            this.setFieldError('register-email', 'Email không hợp lệ');
            hasError = true;
        }

        if (!password) {
            this.setFieldError('register-password', 'Vui lòng nhập mật khẩu');
            hasError = true;
        } else if (password.length < 8) {
            this.setFieldError('register-password', 'Mật khẩu phải có ít nhất 8 ký tự');
            hasError = true;
        } else if (password.length > 255) {
            this.setFieldError('register-password', 'Mật khẩu không được quá 255 ký tự');
            hasError = true;
        }

        if (!confirmPassword) {
            this.setFieldError('register-confirm-password', 'Vui lòng xác nhận mật khẩu');
            hasError = true;
        } else if (password !== confirmPassword) {
            this.setFieldError('register-confirm-password', 'Mật khẩu xác nhận không khớp');
            hasError = true;
        }

        if (hasError) return;

        // Check if email exists
        const users = DB.getUsers();
        if (users.find(u => u.email.toLowerCase() === email.toLowerCase())) {
            this.setFieldError('register-email', 'Email đã được sử dụng');
            return;
        }

        // Simulate loading
        AppState.isSubmitting = true;
        const btn = document.getElementById('register-submit-btn');
        btn.querySelector('.btn-text').textContent = 'Đang xử lý...';
        btn.disabled = true;

        setTimeout(() => {
            // Sanitize name
            const sanitizedName = Validator.sanitizeName(name);

            const newUser = {
                id: 'usr_' + Date.now(),
                name: sanitizedName,
                email: email.toLowerCase(),
                password: password,
                role: 'user',
                createdAt: new Date().toISOString()
            };

            users.push(newUser);
            DB.saveUsers(users);

            this.setFormAlert('register', 'Đăng ký thành công! Đang chuyển đến đăng nhập...', 'success');

            setTimeout(() => {
                this.showPage('login');
                document.getElementById('login-email').value = newUser.email;
                Toast.success('Đăng ký thành công! Hãy đăng nhập.');
            }, 1200);

            AppState.isSubmitting = false;
            btn.querySelector('.btn-text').textContent = 'Đăng ký';
            btn.disabled = false;
        }, 600);
    },

    checkSession() {
        const session = DB.getSession();
        if (session) {
            // Verify user still exists
            const users = DB.getUsers();
            const user = users.find(u => u.id === session.id);
            if (user) {
                AppState.currentUser = user;
                this.showDashboard();
                return;
            }
            DB.clearSession();
        }
    },

    showDashboard() {
        document.getElementById('auth-container').style.display = 'none';
        document.getElementById('dashboard-container').style.display = 'flex';
        Dashboard.init();
    },

    logout() {
        AppState.currentUser = null;
        DB.clearSession();
        document.getElementById('dashboard-container').style.display = 'none';
        document.getElementById('auth-container').style.display = 'flex';
        // Clear forms
        document.getElementById('login-form').reset();
        document.getElementById('register-form').reset();
        this.clearErrors();
        Toast.info('Đã đăng xuất thành công.');
    }
};

// ---- Dashboard Module ----
const Dashboard = {
    deleteTargetId: null,

    init() {
        this.updateUserInfo();
        this.bindEvents();
        this.render();
    },

    updateUserInfo() {
        const user = AppState.currentUser;
        if (!user) return;
        document.getElementById('user-name').textContent = user.name;
        document.getElementById('user-email').textContent = user.email;
        document.getElementById('user-avatar').textContent = user.name.charAt(0).toUpperCase();
    },

    bindEvents() {
        // Sidebar navigation
        document.querySelectorAll('.nav-item[data-filter]').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                AppState.currentFilter = item.dataset.filter;
                AppState.currentPriorityFilter = null;
                this.updateActiveNav(item);
                this.render();
            });
           //fix loi 500 khi search
        });
        document.querySelectorAll('.nav-item[data-priority]').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                AppState.currentPriorityFilter = item.dataset.priority;
                AppState.currentFilter = 'all';
                this.updateActiveNav(item);
                this.render();
            });
        });

        // Search
        const searchInput = document.getElementById('search-input');
        const searchClear = document.getElementById('search-clear');
        let searchTimeout;
        searchInput.addEventListener('input', () => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                AppState.searchQuery = searchInput.value.trim();
                searchClear.style.display = AppState.searchQuery ? 'block' : 'none';
                this.render();
            }, 250);
        });
        searchClear.addEventListener('click', () => {
            searchInput.value = '';
            AppState.searchQuery = '';
            searchClear.style.display = 'none';
            this.render();
        });

        // Sort
        document.getElementById('sort-select').addEventListener('change', (e) => {
            AppState.sortBy = e.target.value;
            this.render();
        });

        // Clear filter
        document.getElementById('clear-filter').addEventListener('click', () => {
            AppState.currentFilter = 'all';
            AppState.currentPriorityFilter = null;
            AppState.searchQuery = '';
            searchInput.value = '';
            searchClear.style.display = 'none';
            document.querySelector('.nav-item[data-filter="all"]').click();
        });

        // Add task button
        document.getElementById('add-task-btn').addEventListener('click', () => {
            TaskModal.open();
        });

        // Task modal events
        document.getElementById('task-form').addEventListener('submit', (e) => {
            e.preventDefault();
            TaskModal.handleSubmit();
        });
        document.getElementById('modal-close').addEventListener('click', () => TaskModal.close());
        document.getElementById('modal-cancel').addEventListener('click', () => TaskModal.close());
        document.getElementById('task-modal').addEventListener('click', (e) => {
            if (e.target.id === 'task-modal') TaskModal.close();
        });

        // Character counts
        document.getElementById('task-title').addEventListener('input', (e) => {
            document.getElementById('title-char-count').textContent = e.target.value.length;
        });
        document.getElementById('task-description').addEventListener('input', (e) => {
            document.getElementById('desc-char-count').textContent = e.target.value.length;
        });

        // Delete modal
        document.getElementById('delete-confirm').addEventListener('click', () => this.confirmDelete());
        document.getElementById('delete-cancel').addEventListener('click', () => this.closeDeleteModal());
        document.getElementById('delete-modal-close').addEventListener('click', () => this.closeDeleteModal());
        document.getElementById('delete-modal').addEventListener('click', (e) => {
            if (e.target.id === 'delete-modal') this.closeDeleteModal();
        });

        // Mobile sidebar
        document.getElementById('hamburger').addEventListener('click', () => this.toggleSidebar(true));
        document.getElementById('sidebar-toggle').addEventListener('click', () => this.toggleSidebar(false));

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                TaskModal.close();
                this.closeDeleteModal();
                this.toggleSidebar(false);
            }
        });
    },

    toggleSidebar(open) {
        const sidebar = document.getElementById('sidebar');
        let overlay = document.querySelector('.sidebar-overlay');
        if (open) {
            sidebar.classList.add('open');
            if (!overlay) {
                overlay = document.createElement('div');
                overlay.className = 'sidebar-overlay active';
                overlay.addEventListener('click', () => this.toggleSidebar(false));
                document.body.appendChild(overlay);
            } else {
                overlay.classList.add('active');
            }
        } else {
            sidebar.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
        }
    },

    updateActiveNav(activeItem) {
        document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
        activeItem.classList.add('active');
    },

    getUserTasks() {
        const allTasks = DB.getTasks();
        const user = AppState.currentUser;
        if (!user) return [];
        if (user.role === 'admin') return allTasks;
        return allTasks.filter(t => t.userId === user.id);
    },

    getFilteredTasks() {
        let tasks = this.getUserTasks();

        // Status filter
        if (AppState.currentFilter !== 'all') {
            tasks = tasks.filter(t => t.status === AppState.currentFilter);
        }

        // Priority filter
        if (AppState.currentPriorityFilter) {
            tasks = tasks.filter(t => t.priority === AppState.currentPriorityFilter);
        }

        // Search
        if (AppState.searchQuery) {
            const query = AppState.searchQuery.toLowerCase();
            tasks = tasks.filter(t =>
                (t.title && t.title.toLowerCase().includes(query)) ||
                (t.description && t.description.toLowerCase().includes(query))
            );
        }

        // Sort
        tasks = this.sortTasks(tasks, AppState.sortBy);

        return tasks;
    },

    sortTasks(tasks, sortBy) {
        const priorityOrder = { high: 3, medium: 2, low: 1 };
        return [...tasks].sort((a, b) => {
            switch (sortBy) {
                case 'created-desc':
                    return new Date(b.createdAt) - new Date(a.createdAt);
                case 'created-asc':
                    return new Date(a.createdAt) - new Date(b.createdAt);
                case 'deadline-asc':
                    if (!a.deadline) return 1;
                    if (!b.deadline) return -1;
                    return new Date(a.deadline) - new Date(b.deadline);
                case 'deadline-desc':
                    if (!a.deadline) return 1;
                    if (!b.deadline) return -1;
                    return new Date(b.deadline) - new Date(a.deadline);
                case 'priority-desc':
                    return (priorityOrder[b.priority] || 0) - (priorityOrder[a.priority] || 0);
                case 'priority-asc':
                    return (priorityOrder[a.priority] || 0) - (priorityOrder[b.priority] || 0);
                case 'title-asc':
                    return (a.title || '').localeCompare(b.title || '', 'vi');
                default:
                    return 0;
            }
        });
    },

    render() {
        const allUserTasks = this.getUserTasks();
        const filteredTasks = this.getFilteredTasks();
        const taskList = document.getElementById('task-list');
        const emptyState = document.getElementById('empty-state');
        const noResults = document.getElementById('no-results');
        const activeFilter = document.getElementById('active-filter');

        // Stats
        const todoCnt = allUserTasks.filter(t => t.status === 'todo').length;
        const inProgressCnt = allUserTasks.filter(t => t.status === 'in-progress').length;
        const doneCnt = allUserTasks.filter(t => t.status === 'done').length;
        const total = allUserTasks.length;
        const overdueCnt = allUserTasks.filter(t => t.deadline && new Date(t.deadline) < new Date() && t.status !== 'done').length;
        const progress = total > 0 ? Math.round((doneCnt / total) * 100) : 0;

        document.getElementById('stat-total').textContent = total;
        document.getElementById('stat-progress').textContent = progress + '%';
        document.getElementById('stat-done').textContent = doneCnt;
        document.getElementById('stat-overdue').textContent = overdueCnt;

        // Nav counts
        document.getElementById('count-all').textContent = total;
        document.getElementById('count-todo').textContent = todoCnt;
        document.getElementById('count-in-progress').textContent = inProgressCnt;
        document.getElementById('count-done').textContent = doneCnt;
        document.getElementById('count-high').textContent = allUserTasks.filter(t => t.priority === 'high').length;
        document.getElementById('count-medium').textContent = allUserTasks.filter(t => t.priority === 'medium').length;
        document.getElementById('count-low').textContent = allUserTasks.filter(t => t.priority === 'low').length;

        // Active filter indicator
        const hasFilter = AppState.currentFilter !== 'all' || AppState.currentPriorityFilter || AppState.searchQuery;
        activeFilter.style.display = hasFilter ? 'flex' : 'none';
        if (hasFilter) {
            const parts = [];
            if (AppState.currentFilter !== 'all') {
                const labels = { todo: 'Chưa làm', 'in-progress': 'Đang làm', done: 'Hoàn thành' };
                parts.push(labels[AppState.currentFilter] || AppState.currentFilter);
            }
            if (AppState.currentPriorityFilter) {
                const labels = { high: 'Ưu tiên Cao', medium: 'Ưu tiên TB', low: 'Ưu tiên Thấp' };
                parts.push(labels[AppState.currentPriorityFilter]);
            }
            if (AppState.searchQuery) {
                parts.push(`"${AppState.searchQuery}"`);
            }
            document.getElementById('filter-label').textContent = 'Đang lọc: ' + parts.join(' + ');
        }

        // Render tasks
        if (total === 0) {
            taskList.innerHTML = '';
            emptyState.style.display = 'block';
            noResults.style.display = 'none';
        } else if (filteredTasks.length === 0) {
            taskList.innerHTML = '';
            emptyState.style.display = 'none';
            noResults.style.display = 'block';
        } else {
            emptyState.style.display = 'none';
            noResults.style.display = 'none';
            taskList.innerHTML = filteredTasks.map(task => this.renderTaskItem(task)).join('');
            this.bindTaskEvents();
        }
    },

    renderTaskItem(task) {
        const isDone = task.status === 'done';
        const isOverdue = task.deadline && new Date(task.deadline) < new Date() && !isDone;

        const priorityLabels = { high: '🔴 Cao', medium: '🟡 TB', low: '🟢 Thấp' };
        const statusLabels = { todo: '⏳ Chưa làm', 'in-progress': '🔄 Đang làm', done: '✅ Hoàn thành' };

        let deadlineHTML = '';
        if (task.deadline) {
            const d = new Date(task.deadline);
            const dateStr = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
            deadlineHTML = `<span class="task-deadline ${isOverdue ? 'overdue' : ''}">📅 ${dateStr}${isOverdue ? ' (Quá hạn!)' : ''}</span>`;
        }

        return `
        <div class="task-item ${isDone ? 'task-done' : ''}" data-id="${task.id}">
            <div class="task-checkbox">
                <input type="checkbox" ${isDone ? 'checked' : ''} data-task-toggle="${task.id}" 
                       aria-label="Đánh dấu hoàn thành: ${escapeForDisplay(task.title)}"
                       id="checkbox-${task.id}">
            </div>
            <div class="task-body">
                <div class="task-header">
                    <h3 class="task-title">${escapeForDisplay(task.title)}</h3>
                    <div class="task-actions">
                        <button class="task-action-btn" data-task-edit="${task.id}" aria-label="Sửa task" title="Sửa">✏️</button>
                        <button class="task-action-btn btn-delete" data-task-delete="${task.id}" aria-label="Xóa task" title="Xóa">🗑️</button>
                    </div>
                </div>
                ${task.description ? `<p class="task-description">${escapeForDisplay(task.description)}</p>` : ''}
                <div class="task-meta">
                    <span class="task-badge badge-priority-${task.priority}">${priorityLabels[task.priority]}</span>
                    <span class="task-badge badge-status-${task.status}">${statusLabels[task.status]}</span>
                    ${deadlineHTML}
                </div>
            </div>
        </div>`;
    },

    bindTaskEvents() {
        // Checkbox toggles
        document.querySelectorAll('[data-task-toggle]').forEach(cb => {
            cb.addEventListener('change', (e) => {
                const taskId = e.target.dataset.taskToggle;
                this.toggleTaskStatus(taskId);
            });
        });

        // Edit buttons
        document.querySelectorAll('[data-task-edit]').forEach(btn => {
            btn.addEventListener('click', () => {
                const taskId = btn.dataset.taskEdit;
                TaskModal.openEdit(taskId);
            });
        });

        // Delete buttons
        document.querySelectorAll('[data-task-delete]').forEach(btn => {
            btn.addEventListener('click', () => {
                const taskId = btn.dataset.taskDelete;
                this.openDeleteModal(taskId);
            });
        });
    },

    toggleTaskStatus(taskId) {
        const tasks = DB.getTasks();
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;

        // Check authorization
        if (AppState.currentUser.role !== 'admin' && task.userId !== AppState.currentUser.id) {
            Toast.error('Bạn không có quyền chỉnh sửa task này.');
            this.render();
            return;
        }

        if (task.status === 'done') {
            task.status = 'todo';
            Toast.info('Task đã chuyển lại trạng thái "Chưa làm".');
        } else {
            task.status = 'done';
            Toast.success('Task đã hoàn thành! 🎉');
        }
        task.updatedAt = new Date().toISOString();
        DB.saveTasks(tasks);
        this.render();
    },

    openDeleteModal(taskId) {
        const tasks = DB.getTasks();
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;

        // Check authorization
        if (AppState.currentUser.role !== 'admin' && task.userId !== AppState.currentUser.id) {
            Toast.error('Bạn không có quyền xóa task này.');
            return;
        }

        this.deleteTargetId = taskId;
        document.getElementById('delete-task-name').textContent = task.title;
        document.getElementById('delete-modal').style.display = 'flex';
    },

    closeDeleteModal() {
        document.getElementById('delete-modal').style.display = 'none';
        this.deleteTargetId = null;
    },

    confirmDelete() {
        if (!this.deleteTargetId) return;
        let tasks = DB.getTasks();
        const task = tasks.find(t => t.id === this.deleteTargetId);
        if (!task) return;

        tasks = tasks.filter(t => t.id !== this.deleteTargetId);
        DB.saveTasks(tasks);
        this.closeDeleteModal();
        Toast.success('Đã xóa task thành công.');
        this.render();
    }
};

// ---- Task Modal Module ----
const TaskModal = {
    isEditing: false,
    editId: null,

    open() {
        this.isEditing = false;
        this.editId = null;
        document.getElementById('modal-title').textContent = 'Tạo Task Mới';
        document.getElementById('task-submit-btn').querySelector('.btn-text').textContent = 'Tạo Task';
        document.getElementById('task-form').reset();
        document.getElementById('task-id').value = '';
        document.getElementById('title-char-count').textContent = '0';
        document.getElementById('desc-char-count').textContent = '0';
        this.clearErrors();
        document.getElementById('task-modal').style.display = 'flex';
        document.getElementById('task-title').focus();
    },

    openEdit(taskId) {
        const tasks = DB.getTasks();
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;

        // Check authorization
        if (AppState.currentUser.role !== 'admin' && task.userId !== AppState.currentUser.id) {
            Toast.error('Bạn không có quyền chỉnh sửa task này.');
            return;
        }

        this.isEditing = true;
        this.editId = taskId;
        document.getElementById('modal-title').textContent = 'Chỉnh sửa Task';
        document.getElementById('task-submit-btn').querySelector('.btn-text').textContent = 'Lưu thay đổi';

        document.getElementById('task-id').value = task.id;
        document.getElementById('task-title').value = task.title || '';
        document.getElementById('task-description').value = task.description || '';
        document.getElementById('task-priority').value = task.priority || 'medium';
        document.getElementById('task-status').value = task.status || 'todo';
        document.getElementById('task-deadline').value = task.deadline || '';
        document.getElementById('title-char-count').textContent = (task.title || '').length;
        document.getElementById('desc-char-count').textContent = (task.description || '').length;

        this.clearErrors();
        document.getElementById('task-modal').style.display = 'flex';
        document.getElementById('task-title').focus();
    },

    close() {
        document.getElementById('task-modal').style.display = 'none';
        this.isEditing = false;
        this.editId = null;
    },

    clearErrors() {
        document.getElementById('task-title-error').textContent = '';
        document.getElementById('task-deadline-error').textContent = '';
        const alertEl = document.getElementById('task-alert');
        alertEl.className = 'form-alert';
        alertEl.textContent = '';
        document.getElementById('task-title').classList.remove('input-error');
    },

    handleSubmit() {
        if (AppState.isSubmitting) return;
        this.clearErrors();

        const title = document.getElementById('task-title').value.trim();
        const description = document.getElementById('task-description').value.trim();
        const priority = document.getElementById('task-priority').value;
        const status = document.getElementById('task-status').value;
        const deadline = document.getElementById('task-deadline').value;

        // Validate
        let hasError = false;

        if (!title) {
            document.getElementById('task-title-error').textContent = 'Tiêu đề không được để trống';
            document.getElementById('task-title').classList.add('input-error');
            hasError = true;
        } else if (title.length > 200) {
            document.getElementById('task-title-error').textContent = 'Tiêu đề không được quá 200 ký tự';
            document.getElementById('task-title').classList.add('input-error');
            hasError = true;
        }

        // Deadline warning (past date)
        if (deadline) {
            const dl = new Date(deadline);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            if (dl < today) {
                document.getElementById('task-deadline-error').textContent = '⚠️ Hạn chót đã nằm trong quá khứ';
                // Warning only, not blocking
            }
        }

        if (hasError) return;

        AppState.isSubmitting = true;

        // Sanitize inputs
        const sanitizedTitle = sanitizeHTML(title);
        const sanitizedDesc = sanitizeHTML(description);

        const tasks = DB.getTasks();

        if (this.isEditing && this.editId) {
            // Update existing
            const task = tasks.find(t => t.id === this.editId);
            if (task) {
                task.title = sanitizedTitle;
                task.description = sanitizedDesc;
                task.priority = priority;
                task.status = status;
                task.deadline = deadline || null;
                task.updatedAt = new Date().toISOString();
                DB.saveTasks(tasks);
                Toast.success('Đã cập nhật task thành công.');
            }
        } else {
            // Create new - prevent double submit
            const newTask = {
                id: 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
                userId: AppState.currentUser.id,
                title: sanitizedTitle,
                description: sanitizedDesc,
                priority: priority,
                status: status,
                deadline: deadline || null,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            tasks.push(newTask);
            DB.saveTasks(tasks);
            Toast.success('Đã tạo task mới thành công! 🎉');
        }

        this.close();
        Dashboard.render();
        AppState.isSubmitting = false;
    }
};

// ---- Initialize ----
document.addEventListener('DOMContentLoaded', () => {
    Auth.init();
});
