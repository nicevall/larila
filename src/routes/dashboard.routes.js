const express = require('express');
const router = express.Router();
const controller = require('../controllers/dashboard.controller');
const auth = require('../middlewares/auth');

// Obtener todas las metricas (admin/profesor)
router.get('/metrics', auth(['admin','profesor']), controller.getMetrics);
// Actualizar o crear una metrica
router.post('/metrics', auth(['admin','profesor']), controller.updateMetric);

// Métricas específicas para estudiantes
router.get('/student/metrics', auth(['estudiante']), controller.getStudentMetrics);

router.get('/metrics/event/:id', auth(['admin','profesor']), controller.getEventMetrics);

router.get('/overview', auth(['admin','profesor']), controller.getDashboardOverview);

module.exports = router;
