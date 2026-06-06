if (!checkAuth()) throw new Error('Not authenticated');

const user = getUser();
if (user) document.getElementById('username').textContent = user.username;

let forecastChart;

// Generate forecast
document.getElementById('forecastForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const productId = document.getElementById('productId').value;
    const storeId = document.getElementById('storeId').value;
    const forecastDays = parseInt(document.getElementById('forecastDays').value);
    const model = document.getElementById('model').value;

    try {
        showAlert('Generating forecast... This may take a moment.', 'info');

        const result = await apiRequest('/forecasts/generate', {
            method: 'POST',
            body: JSON.stringify({ productId, storeId, forecastDays, model })
        });

        showAlert(`Forecast generated successfully using ${result.model}`, 'success');

        // Display model metrics
        displayModelMetrics(result);

        // Display forecast chart
        displayForecastChart(result.predictions);

        // Display forecast table
        displayForecastTable(result.predictions, result.model);

    } catch (error) {
        showAlert(error.message, 'danger');
    }
});

// Display model metrics
function displayModelMetrics(result) {
    const metricsDiv = document.getElementById('modelMetrics');
    const comparison = document.getElementById('modelComparison');

    comparison.style.display = 'block';

    metricsDiv.innerHTML = `
        <div class="kpi-card">
            <div class="kpi-label">RMSE</div>
            <div class="kpi-value" style="font-size: 1.5rem;">${result.accuracy.rmse.toFixed(2)}</div>
        </div>
        <div class="kpi-card secondary">
            <div class="kpi-label">MAE</div>
            <div class="kpi-value" style="font-size: 1.5rem;">${result.accuracy.mae.toFixed(2)}</div>
        </div>
        <div class="kpi-card accent">
            <div class="kpi-label">R² Score</div>
            <div class="kpi-value" style="font-size: 1.5rem;">${result.accuracy.r2.toFixed(4)}</div>
        </div>
        <div class="kpi-card warning">
            <div class="kpi-label">Model Used</div>
            <div class="kpi-value" style="font-size: 1rem;">${result.model.replace('_', ' ').toUpperCase()}</div>
        </div>
    `;
}

// Display forecast chart
function displayForecastChart(predictions) {
    const ctx = document.getElementById('forecastChart').getContext('2d');

    if (forecastChart) {
        forecastChart.destroy();
    }

    const dates = predictions.map(p => p.date);
    const predicted = predictions.map(p => p.predicted_demand);
    const confMin = predictions.map(p => p.confidence_min);
    const confMax = predictions.map(p => p.confidence_max);

    forecastChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: dates,
            datasets: [
                {
                    label: 'Predicted Demand',
                    data: predicted,
                    borderColor: '#2563eb',
                    backgroundColor: 'rgba(37, 99, 235, 0.1)',
                    tension: 0.4,
                    fill: true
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
                },
                zoom: {
                    zoom: {
                        wheel: {
                            enabled: true
                        },
                        pinch: {
                            enabled: true
                        },
                        mode: 'xy'
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true
                }
            }
        }
    });
}

// Display forecast table
function displayForecastTable(predictions, model) {
    const tbody = document.getElementById('forecastTable');

    tbody.innerHTML = predictions.map(p => `
        <tr>
            <td>${p.date}</td>
            <td>${formatNumber(p.predicted_demand)}</td>
            <td>${formatNumber(p.confidence_min)}</td>
            <td>${formatNumber(p.confidence_max)}</td>
            <td><span class="badge badge-info">${model.replace('_', ' ').toUpperCase()}</span></td>
        </tr>
    `).join('');
}
