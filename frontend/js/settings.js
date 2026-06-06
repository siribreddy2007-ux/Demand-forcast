/**
 * User Settings Module Logic
 */

document.addEventListener('DOMContentLoaded', async () => {
    // Check auth
    const user = getUser();
    if (!user) {
        window.location.href = 'index.html';
        return;
    }

    // Display basic info
    updateBasicInfo(user);

    // Tab switching logic
    const navItems = document.querySelectorAll('.settings-nav-item');
    const sections = document.querySelectorAll('.settings-section');

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            const targetSection = item.getAttribute('data-section');

            // Update nav active state
            navItems.forEach(i => i.classList.remove('active'));
            item.classList.add('active');

            // Update section visibility
            sections.forEach(s => s.classList.remove('active'));
            const targetEl = document.getElementById(targetSection);
            if (targetEl) targetEl.classList.add('active');
        });
    });

    // Load persisted settings from backend
    await loadSettings();

    // Setup form submit handlers
    setupFormHandlers();
});

let currentSettings = null;

function updateBasicInfo(user) {
    const nameEls = document.querySelectorAll('#username, #prof-username');
    nameEls.forEach(el => {
        if (el.tagName === 'INPUT') el.value = user.username;
        else el.textContent = user.username;
    });

    const emailEl = document.getElementById('prof-email');
    if (emailEl) emailEl.value = user.email;

    const roleEl = document.getElementById('prof-role-badge');
    if (roleEl) roleEl.textContent = user.role.toUpperCase();

    const avatar = document.getElementById('avatarCircle');
    if (avatar && user.username) avatar.textContent = user.username[0].toUpperCase();

    const loginEl = document.getElementById('lastLoginDisplay');
    if (loginEl) {
        loginEl.textContent = user.lastLogin ? new Date(user.lastLogin).toLocaleString() : "Unknown";
    }
}

/**
 * Fetch and populate user settings
 */
async function loadSettings() {
    try {
        currentSettings = await apiRequest('/user-settings');
        if (!currentSettings) return;

        // Populate Dashboard Form
        if (currentSettings.dashboard) {
            if (document.getElementById('dash-dateRange'))
                document.getElementById('dash-dateRange').value = currentSettings.dashboard.dateRange || '30';

            if (currentSettings.dashboard.widgets) {
                const w = currentSettings.dashboard.widgets;
                if (document.getElementById('dash-salesTrend')) document.getElementById('dash-salesTrend').checked = !!w.salesTrend;
                if (document.getElementById('dash-inventoryStatus')) document.getElementById('dash-inventoryStatus').checked = !!w.inventoryStatus;
                if (document.getElementById('dash-alertsSummary')) document.getElementById('dash-alertsSummary').checked = !!w.alertsSummary;
                if (document.getElementById('dash-forecastComparison')) document.getElementById('dash-forecastComparison').checked = !!w.forecastComparison;
            }
        }

        // Populate Notifications Form
        if (currentSettings.notifications) {
            if (document.getElementById('notify-inApp')) document.getElementById('notify-inApp').checked = !!currentSettings.notifications.inApp;
            if (document.getElementById('notify-email')) document.getElementById('notify-email').checked = !!currentSettings.notifications.email;

            const severityRadio = document.querySelector(`input[name="severity"][value="${currentSettings.notifications.severity}"]`);
            if (severityRadio) severityRadio.checked = true;
        }

        // Populate UI Form
        if (currentSettings.ui) {
            const themeRadio = document.querySelector(`input[name="theme"][value="${currentSettings.ui.theme}"]`);
            if (themeRadio) themeRadio.checked = true;

            const layoutRadio = document.querySelector(`input[name="layout"][value="${currentSettings.ui.layout}"]`);
            if (layoutRadio) layoutRadio.checked = true;
        }

    } catch (err) {
        console.error('Failed to load settings:', err);
    }
}

/**
 * Handle save operations for different forms
 */
function setupFormHandlers() {
    // 1. Profile Form
    const profileForm = document.getElementById('profileForm');
    if (profileForm) {
        profileForm.onsubmit = async (e) => {
            e.preventDefault();
            const username = document.getElementById('prof-username').value.trim();

            if (!username) return showAlert('Username cannot be empty', 'error');

            try {
                const updatedUser = await apiRequest('/user-settings/profile', {
                    method: 'PUT',
                    body: JSON.stringify({ username })
                });

                // Sync local user data
                const currentUser = getUser();
                const newUser = { ...currentUser, username: updatedUser.username };
                localStorage.setItem('user', JSON.stringify(newUser));

                // Update UI immediately
                updateBasicInfo(newUser);
                showAlert('Profile updated successfully', 'success');
            } catch (err) {
                showAlert(err.message || 'Failed to update profile', 'error');
            }
        };
    }

    // 2. Dashboard Form
    const dashboardForm = document.getElementById('dashboardForm');
    if (dashboardForm) {
        dashboardForm.onsubmit = async (e) => {
            e.preventDefault();
            const body = {
                dashboard: {
                    dateRange: document.getElementById('dash-dateRange').value,
                    widgets: {
                        salesTrend: document.getElementById('dash-salesTrend').checked,
                        inventoryStatus: document.getElementById('dash-inventoryStatus').checked,
                        alertsSummary: document.getElementById('dash-alertsSummary').checked,
                        forecastComparison: document.getElementById('dash-forecastComparison').checked
                    }
                }
            };
            await savePreferences(body, 'Dashboard preferences saved');
        };
    }

    // 3. Notifications Form
    const notificationForm = document.getElementById('notificationForm');
    if (notificationForm) {
        notificationForm.onsubmit = async (e) => {
            e.preventDefault();
            const severityEl = document.querySelector('input[name="severity"]:checked');
            const body = {
                notifications: {
                    inApp: document.getElementById('notify-inApp').checked,
                    email: document.getElementById('notify-email').checked,
                    severity: severityEl ? severityEl.value : 'all'
                }
            };
            await savePreferences(body, 'Notification preferences saved');
        };
    }

    // 4. UI Form
    const uiForm = document.getElementById('uiForm');
    if (uiForm) {
        uiForm.onsubmit = async (e) => {
            e.preventDefault();
            const themeEl = document.querySelector('input[name="theme"]:checked');
            const layoutEl = document.querySelector('input[name="layout"]:checked');

            const theme = themeEl ? themeEl.value : 'light';
            const layout = layoutEl ? layoutEl.value : 'comfortable';

            const body = { ui: { theme, layout } };

            // Immediate preview persistence
            if (theme !== 'system') {
                document.documentElement.setAttribute('data-theme', theme);
                localStorage.setItem('theme', theme);
            }

            await savePreferences(body, 'UI preferences applied');
        };
    }

    // 5. Password Form
    const passwordForm = document.getElementById('passwordForm');
    if (passwordForm) {
        passwordForm.onsubmit = async (e) => {
            e.preventDefault();
            const currentPassword = document.getElementById('curr-pass').value;
            const newPassword = document.getElementById('new-pass').value;
            const confPassword = document.getElementById('conf-pass').value;

            if (newPassword !== confPassword) {
                return showAlert('Passwords do not match', 'error');
            }

            try {
                await apiRequest('/user-settings/change-password', {
                    method: 'PUT',
                    body: JSON.stringify({ currentPassword, newPassword })
                });
                showAlert('Password updated successfully', 'success');
                passwordForm.reset();
            } catch (err) {
                showAlert(err.message, 'error');
            }
        };
    }
}

/**
 * Generic helper for preference saving
 */
async function savePreferences(body, successMsg) {
    try {
        await apiRequest('/user-settings', {
            method: 'PUT',
            body: JSON.stringify(body)
        });
        await loadSettings(); // Re-sync with server
        showAlert(successMsg, 'success');
    } catch (err) {
        showAlert(err.message || 'Error saving preferences', 'error');
    }
}
