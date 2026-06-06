const express = require('express');
const router = express.Router();
const Alert = require('../models/Alert');
const Product = require('../models/Product');
const Forecast = require('../models/Forecast');
const SystemSettings = require('../models/SystemSettings');
const { authenticate } = require('../middleware/auth');

// @route   POST /api/alerts/generate
// @desc    Generate inventory alerts based on forecasts
// @access  Private
router.post('/generate', authenticate, async (req, res) => {
    try {
        let settings = await SystemSettings.findOne();
        if (!settings) {
            settings = {
                lowStockThreshold: 15,
                overstockThreshold: 150,
                reorderThreshold: 14,
                anomalyThreshold: 3
            };
        }

        const products = await Product.find({ userId: req.user._id });
        const alerts = [];

        for (const product of products) {
            // Check for low stock (using percentage of reorderLevel if logic requires, but standard is currentStock <= reorderLevel)
            // If user wants "Global Low Stock (%)", we might interpret it as severity levels
            if (product.currentStock <= product.reorderLevel) {
                const severity = product.currentStock === 0 ? 'high' :
                    product.currentStock < product.reorderLevel * (settings.lowStockThreshold / 100) ? 'medium' : 'low';

                alerts.push({
                    productId: product.productId,
                    storeId: 'default',
                    alertType: 'low_stock',
                    severity,
                    message: `Low stock alert: ${product.name} has only ${product.currentStock} ${product.unit} remaining`,
                    recommendations: `Reorder ${product.reorderQuantity} ${product.unit} immediately`,
                    currentStock: product.currentStock,
                    suggestedReorderQty: product.reorderQuantity,
                    suggestedReorderDate: new Date(),
                    userId: req.user._id
                });
            }

            // Check for overstock based on forecasts
            const recentForecasts = await Forecast.find({
                productId: product.productId,
                userId: req.user._id,
                forecastDate: { $gte: new Date() }
            }).limit(30);

            if (recentForecasts.length > 0) {
                const avgPredictedDemand = recentForecasts.reduce((sum, f) => sum + f.predictedDemand, 0) / recentForecasts.length;
                const daysOfStock = product.currentStock / (avgPredictedDemand || 1);

                if (daysOfStock > settings.overstockThreshold) {
                    alerts.push({
                        productId: product.productId,
                        storeId: 'default',
                        alertType: 'overstock',
                        severity: 'medium',
                        message: `Overstock alert: ${product.name} has ${daysOfStock.toFixed(0)} days of stock`,
                        recommendations: `Consider reducing orders or running promotions`,
                        currentStock: product.currentStock,
                        userId: req.user._id
                    });
                }
            }

            // check for global reorder threshold (quantity based)
            if (product.currentStock <= settings.reorderQuantityThreshold) {
                // Check if already added via low_stock (prevent duplicates)
                const alreadyAdded = alerts.find(a => a.productId === product.productId && a.alertType === 'low_stock');

                if (!alreadyAdded) {
                    alerts.push({
                        productId: product.productId,
                        storeId: 'default',
                        alertType: 'reorder',
                        severity: 'low',
                        message: `Global Reorder Trigger: ${product.name} has reached ${product.currentStock} units (Threshold: ${settings.reorderQuantityThreshold})`,
                        recommendations: `Plan to reorder ${product.reorderQuantity} ${product.unit}`,
                        currentStock: product.currentStock,
                        suggestedReorderQty: product.reorderQuantity,
                        suggestedReorderDate: new Date(),
                        userId: req.user._id
                    });
                }
            }
        }

        // Insert alerts
        if (alerts.length > 0) {
            await Alert.insertMany(alerts);
        }

        res.status(201).json({
            message: `Generated ${alerts.length} alerts`,
            count: alerts.length
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// @route   GET /api/alerts
// @desc    Get alerts with filters
// @access  Private
router.get('/', authenticate, async (req, res) => {
    try {
        const { alertType, severity, isRead } = req.query;
        let query = { userId: req.user._id };

        if (alertType) query.alertType = alertType;
        if (severity) query.severity = severity;
        if (isRead !== undefined) query.isRead = isRead === 'true';

        const alerts = await Alert.find(query).sort({ createdAt: -1 });
        res.json(alerts);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// @route   PUT /api/alerts/:id/read
// @desc    Mark alert as read
// @access  Private
router.put('/:id/read', authenticate, async (req, res) => {
    try {
        const alert = await Alert.findOneAndUpdate(
            { _id: req.params.id, userId: req.user._id },
            { isRead: true },
            { new: true }
        );

        if (!alert) {
            return res.status(404).json({ message: 'Alert not found' });
        }

        res.json(alert);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
