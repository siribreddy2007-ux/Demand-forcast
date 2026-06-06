// Check authentication
if (!checkAuth()) {
    throw new Error('Not authenticated');
}

// Display username
const user = getUser();
if (user) {
    document.getElementById('username').textContent = user.username;
}

let salesChart, forecastChart;
let userSettings = null;

// Load dashboard data
async function loadDashboard() {
    try {
        // Load user settings
        try {
            userSettings = await apiRequest('/user-settings');
            applyDashboardSettings(userSettings);
        } catch (e) {
            console.warn('Could not load user settings, using defaults');
        }

        // Load summary statistics
        const summary = await apiRequest('/reports/summary');

        if (document.getElementById('totalProducts')) document.getElementById('totalProducts').textContent = formatNumber(summary.totalProducts || 0);
        if (document.getElementById('totalSales')) document.getElementById('totalSales').textContent = formatNumber(summary.totalSales || 0);
        if (document.getElementById('predictedDemand')) document.getElementById('predictedDemand').textContent = formatNumber(summary.predictedDemand || 0);
        if (document.getElementById('forecastAccuracy')) document.getElementById('forecastAccuracy').textContent = (summary.forecastAccuracy || 0) + '%';

        // Load sales data for chart
        await loadSalesChart();

        // Load forecast data
        await loadForecastChart();

        // Load recent alerts
        await loadRecentAlerts();
    } catch (error) {
        console.error('Dashboard load error:', error);
        showAlert('Failed to load dashboard data', 'danger');
    }
}

// Load sales chart
async function loadSalesChart() {
    try {
        const endDate = new Date();
        const startDate = new Date();
        const days = userSettings ? parseInt(userSettings.dashboard.dateRange) : 30;
        startDate.setDate(startDate.getDate() - days);

        // Try to get last 30 days
        let sales = await apiRequest(`/sales?startDate=${startDate.toISOString()}&endDate=${endDate.toISOString()}&limit=100`);

        // Fallback: If no recent sales, get the latest records available in the system
        if (sales.length === 0) {
            sales = await apiRequest(`/sales?limit=30`);
        }

        // Sort by date ascending for the chart
        sales.sort((a, b) => new Date(a.date) - new Date(b.date));

        const dates = sales.map(s => formatDate(s.date));
        const quantities = sales.map(s => s.quantity);

        const ctx = document.getElementById('salesChart').getContext('2d');

        if (salesChart) {
            salesChart.destroy();
        }

        salesChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: dates,
                datasets: [{
                    label: 'Sales Quantity',
                    data: quantities,
                    borderColor: '#2563eb',
                    backgroundColor: 'rgba(37, 99, 235, 0.1)',
                    tension: 0.4,
                    fill: true
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: true
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true
                    }
                }
            }
        });
    } catch (error) {
        console.error('Sales chart error:', error);
    }
}

// Load forecast chart
async function loadForecastChart() {
    try {
        const forecasts = await apiRequest('/forecasts?limit=30');

        if (forecasts.length === 0) {
            return;
        }

        const dates = forecasts.map(f => formatDate(f.forecastDate));
        const predicted = forecasts.map(f => f.predictedDemand);
        const confMin = forecasts.map(f => f.confidenceMin);
        const confMax = forecasts.map(f => f.confidenceMax);

        const ctx = document.getElementById('forecastChart').getContext('2d');

        if (forecastChart) {
            forecastChart.destroy();
        }

        forecastChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: dates,
                datasets: [
                    {
                        label: 'Predicted Demand',
                        data: predicted,
                        borderColor: '#10b981',
                        backgroundColor: 'rgba(16, 185, 129, 0.1)',
                        tension: 0.4
                    },
                    {
                        label: 'Confidence Min',
                        data: confMin,
                        borderColor: '#f59e0b',
                        borderDash: [5, 5],
                        tension: 0.4,
                        fill: false
                    },
                    {
                        label: 'Confidence Max',
                        data: confMax,
                        borderColor: '#ef4444',
                        borderDash: [5, 5],
                        tension: 0.4,
                        fill: false
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: true
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true
                    }
                }
            }
        });
    } catch (error) {
        console.error('Forecast chart error:', error);
    }
}

// Load recent alerts
async function loadRecentAlerts() {
    try {
        const alerts = await apiRequest('/alerts?limit=5');

        const alertsList = document.getElementById('alertsList');

        if (alerts.length === 0) {
            alertsList.innerHTML = '<p style="color: var(--text-secondary); padding: 1rem;">No alerts</p>';
            return;
        }

        alertsList.innerHTML = alerts.map(alert => `
            <div class="alert alert-${alert.severity === 'high' ? 'danger' : alert.severity === 'medium' ? 'warning' : 'info'}" style="margin-bottom: 0.5rem;">
                <div>
                    <strong>${alert.alertType.replace('_', ' ').toUpperCase()}</strong>
                    <p style="margin: 0.25rem 0 0 0;">${alert.message}</p>
                </div>
                <span class="badge badge-${alert.severity === 'high' ? 'danger' : alert.severity === 'medium' ? 'warning' : 'info'}">${alert.severity}</span>
            </div>
        `).join('');
    } catch (error) {
        console.error('Alerts load error:', error);
    }
}

/**
 * Apply user dashboard preferences (widgets visibility)
 */
function applyDashboardSettings(settings) {
    if (!settings || !settings.dashboard) return;

    const widgets = settings.dashboard.widgets;

    const setVisibility = (id, visible) => {
        const el = document.getElementById(id);
        if (el) el.style.display = visible ? '' : 'none';
    };

    if (widgets) {
        setVisibility('salesTrend', widgets.salesTrend !== false);
        setVisibility('forecastComparison', widgets.forecastComparison !== false);
        setVisibility('alertsSummary', widgets.alertsSummary !== false);
        setVisibility('inventoryStatus', widgets.inventoryStatus !== false);
    }
}

// Auto-refresh every 30 seconds
setInterval(loadDashboard, 30000);

// Initial load
loadDashboard().catch(console.error);
