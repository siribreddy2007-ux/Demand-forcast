const express = require('express');
const router = express.Router();
const axios = require('axios');
const Forecast = require('../models/Forecast');
const SalesData = require('../models/SalesData');
const { authenticate } = require('../middleware/auth');

// @route   POST /api/forecasts/generate
// @desc    Generate demand forecast
// @access  Private
router.post('/generate', authenticate, async (req, res) => {
    try {
        const { productId, storeId, forecastDays = 30, model = 'auto' } = req.body;

        if (!productId || !storeId) {
            return res.status(400).json({ message: 'productId and storeId are required' });
        }

        // Fetch historical sales data
        // Fetch historical sales data
        const salesData = await SalesData.find({
            productId: { $regex: new RegExp(`^${productId}$`, 'i') },
            storeId: { $regex: new RegExp(`^${storeId}$`, 'i') },
            userId: req.user._id
        }).sort({ date: 1 });

        if (salesData.length < 10) {
            return res.status(400).json({
                message: 'Insufficient data. At least 10 historical records required for forecasting'
            });
        }

        // Prepare data for ML service
        const historicalData = salesData.map(record => ({
            date: record.date.toISOString().split('T')[0],
            quantity: record.quantity
        }));

        // Call ML service
        const mlResponse = await axios.post(
            `${process.env.ML_SERVICE_URL}/api/ml/predict`,
            {
                historical_data: historicalData,
                forecast_days: forecastDays,
                model: model
            },
            { timeout: 60000 } // 60 second timeout
        );

        const { predictions, best_model, accuracy, seasonality, trend } = mlResponse.data;

        // Save forecast results
        const forecastRecords = predictions.map(pred => ({
            productId,
            storeId,
            forecastDate: new Date(pred.date),
            predictedDemand: pred.predicted_demand,
            confidenceMin: pred.confidence_min,
            confidenceMax: pred.confidence_max,
            modelUsed: best_model,
            accuracy: accuracy,
            seasonalityDetected: seasonality.detected,
            trendDetected: trend.direction,
            userId: req.user._id
        }));

        await Forecast.insertMany(forecastRecords);

        res.status(201).json({
            message: 'Forecast generated successfully',
            productId,
            storeId,
            model: best_model,
            accuracy,
            seasonality,
            trend,
            predictions
        });
    } catch (error) {
        console.error('Forecast generation error:', error.message);
        res.status(500).json({
            message: 'Failed to generate forecast',
            error: error.response?.data?.error || error.message
        });
    }
});

// @route   GET /api/forecasts
// @desc    Get forecast results
// @access  Private
router.get('/', authenticate, async (req, res) => {
    try {
        const { productId, storeId, startDate, endDate } = req.query;
        let query = { userId: req.user._id };

        if (productId) query.productId = productId;
        if (storeId) query.storeId = storeId;

        if (startDate || endDate) {
            query.forecastDate = {};
            if (startDate) query.forecastDate.$gte = new Date(startDate);
            if (endDate) query.forecastDate.$lte = new Date(endDate);
        }

        const forecasts = await Forecast.find(query).sort({ forecastDate: 1 });
        res.json(forecasts);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// @route   GET /api/forecasts/comparison
// @desc    Get model comparison data
// @access  Private
router.get('/comparison', authenticate, async (req, res) => {
    try {
        const { productId, storeId } = req.query;

        if (!productId || !storeId) {
            return res.status(400).json({ message: 'productId and storeId are required' });
        }

        // Get latest forecasts for each model
        const forecasts = await Forecast.aggregate([
            {
                $match: {
                    productId,
                    storeId,
                    userId: req.user._id
                }
            },
            {
                $group: {
                    _id: '$modelUsed',
                    latestForecast: { $last: '$$ROOT' }
                }
            }
        ]);

        const comparison = forecasts.map(f => ({
            model: f._id,
            rmse: f.latestForecast.accuracy?.rmse,
            mae: f.latestForecast.accuracy?.mae,
            r2: f.latestForecast.accuracy?.r2,
            mape: f.latestForecast.accuracy?.mape
        }));

        res.json(comparison);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
