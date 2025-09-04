// src/routes/promediosConfigurables.routes.js
// Rutas para sistema de cálculo de promedios configurables

const express = require('express');
const router = express.Router();
const promediosController = require('../controllers/promediosConfigurables.controller');
const authMiddleware = require('../middlewares/auth');

// Middleware de autenticación para todas las rutas
router.use(authMiddleware);

/**
 * @swagger
 * /api/promedios-configurables/{eventoId}/configurar:
 *   post:
 *     summary: Configurar evaluación de promedios para un evento
 *     tags: [Promedios Configurables]
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *         description: ID del evento
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               modoEvaluacion:
 *                 type: string
 *                 enum: [detallado, promedio]
 *                 description: Modo de cálculo de promedios
 *               porcentajeAprobacion:
 *                 type: number
 *                 description: Porcentaje mínimo para aprobar
 *               configuracionAdicional:
 *                 type: object
 *                 properties:
 *                   permiteJustificaciones:
 *                     type: boolean
 *                   puntosPorJustificacion:
 *                     type: number
 *                   maximasJustificaciones:
 *                     type: number
 *     responses:
 *       200:
 *         description: Configuración actualizada exitosamente
 *       400:
 *         description: Configuración inválida
 *       401:
 *         description: No autorizado
 */
router.post('/:eventoId/configurar', promediosController.configurarEvaluacionEvento);

/**
 * @swagger
 * /api/promedios-configurables/{eventoId}/estudiante/{estudianteId}:
 *   get:
 *     summary: Calcular promedio de un estudiante específico
 *     tags: [Promedios Configurables]
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: estudianteId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Promedio calculado exitosamente
 *       400:
 *         description: Parámetros requeridos faltantes
 *       401:
 *         description: No autorizado
 */
router.get('/:eventoId/estudiante/:estudianteId', promediosController.calcularPromedioEstudiante);

/**
 * @swagger
 * /api/promedios-configurables/{eventoId}/mi-promedio:
 *   get:
 *     summary: Calcular mi promedio (estudiante autenticado)
 *     tags: [Promedios Configurables]
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Promedio calculado exitosamente
 *       400:
 *         description: EventoId requerido
 *       401:
 *         description: No autorizado
 */
router.get('/:eventoId/mi-promedio', promediosController.calcularMiPromedio);

/**
 * @swagger
 * /api/promedios-configurables/{eventoId}/todos:
 *   get:
 *     summary: Calcular promedios de todos los estudiantes de un evento
 *     tags: [Promedios Configurables]
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Promedios calculados exitosamente
 *       400:
 *         description: EventoId requerido
 *       401:
 *         description: No autorizado
 */
router.get('/:eventoId/todos', promediosController.calcularPromediosEvento);

/**
 * @swagger
 * /api/promedios-configurables/{eventoId}/configuracion:
 *   get:
 *     summary: Obtener configuración actual de evaluación
 *     tags: [Promedios Configurables]
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Configuración obtenida exitosamente
 *       400:
 *         description: EventoId requerido
 *       401:
 *         description: No autorizado
 */
router.get('/:eventoId/configuracion', promediosController.obtenerConfiguracionEvaluacion);

/**
 * @swagger
 * /api/promedios-configurables/{eventoId}/reporte:
 *   get:
 *     summary: Generar reporte detallado de promedios
 *     tags: [Promedios Configurables]
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: formato
 *         schema:
 *           type: string
 *           enum: [json, csv, excel]
 *         description: Formato del reporte
 *     responses:
 *       200:
 *         description: Reporte generado exitosamente
 *       400:
 *         description: EventoId requerido
 *       401:
 *         description: No autorizado
 *       501:
 *         description: Formato no implementado
 */
router.get('/:eventoId/reporte', promediosController.generarReportePromedios);

/**
 * @swagger
 * /api/promedios-configurables/{eventoId}/estadisticas:
 *   get:
 *     summary: Obtener estadísticas de evaluación por evento
 *     tags: [Promedios Configurables]
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Estadísticas obtenidas exitosamente
 *       400:
 *         description: EventoId requerido
 *       401:
 *         description: No autorizado
 */
router.get('/:eventoId/estadisticas', promediosController.obtenerEstadisticasEvaluacion);

module.exports = router;