// src/routes/tiempoGracia.routes.js
// Rutas para sistema de tiempo de gracia

const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const {
  solicitarGraciaDesconexion,
  solicitarGraciaGeofence,
  solicitarGraciaApp,
  cancelarTiempoGracia,
  verificarGraciaActiva,
  obtenerEstadisticasGracia,
  limpiarTimersExpirados
} = require('../controllers/tiempoGracia.controller');

/**
 * @swagger
 * /api/tiempo-gracia/desconexion:
 *   post:
 *     summary: Solicitar tiempo de gracia por desconexión de internet
 *     tags: [Tiempo de Gracia]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - eventoId
 *               - fecha
 *               - sesionIndex
 *             properties:
 *               eventoId:
 *                 type: string
 *                 description: ID del evento multi-día
 *               fecha:
 *                 type: string
 *                 format: date
 *                 description: Fecha de la sesión (YYYY-MM-DD)
 *               sesionIndex:
 *                 type: integer
 *                 description: Índice de la sesión en el día
 *               tiempoGracia:
 *                 type: integer
 *                 default: 5
 *                 description: Tiempo de gracia en minutos
 *     responses:
 *       200:
 *         description: Tiempo de gracia iniciado exitosamente
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ok:
 *                   type: boolean
 *                   example: true
 *                 mensaje:
 *                   type: string
 *                   example: "Tiempo de gracia iniciado: 5 minutos"
 *                 graciaId:
 *                   type: string
 *                 tiempoRestante:
 *                   type: integer
 *                   description: Tiempo restante en segundos
 *       400:
 *         description: Error en la solicitud o ya existe tiempo de gracia activo
 *       401:
 *         description: No autorizado
 */
router.post('/desconexion', auth(['estudiante']), solicitarGraciaDesconexion);

/**
 * @swagger
 * /api/tiempo-gracia/geofence:
 *   post:
 *     summary: Solicitar tiempo de gracia por salida del área geográfica
 *     tags: [Tiempo de Gracia]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - eventoId
 *               - fecha
 *               - sesionIndex
 *             properties:
 *               eventoId:
 *                 type: string
 *               fecha:
 *                 type: string
 *                 format: date
 *               sesionIndex:
 *                 type: integer
 *               tiempoGracia:
 *                 type: integer
 *                 default: 3
 *                 description: Tiempo de gracia en minutos
 *     responses:
 *       200:
 *         description: Tiempo de gracia por geofence iniciado
 *       400:
 *         description: Error en la solicitud
 */
router.post('/geofence', auth(['estudiante']), solicitarGraciaGeofence);

/**
 * @swagger
 * /api/tiempo-gracia/app:
 *   post:
 *     summary: Solicitar tiempo de gracia por cierre accidental de aplicación
 *     tags: [Tiempo de Gracia]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - eventoId
 *               - fecha
 *               - sesionIndex
 *             properties:
 *               eventoId:
 *                 type: string
 *               fecha:
 *                 type: string
 *                 format: date
 *               sesionIndex:
 *                 type: integer
 *               tiempoGracia:
 *                 type: integer
 *                 default: 2
 *                 description: Tiempo de gracia en minutos
 *     responses:
 *       200:
 *         description: Tiempo de gracia por cierre de app iniciado
 *       400:
 *         description: Error en la solicitud
 */
router.post('/app', auth(['estudiante']), solicitarGraciaApp);

/**
 * @swagger
 * /api/tiempo-gracia/cancelar:
 *   post:
 *     summary: Cancelar tiempo de gracia cuando el estudiante regresa/se reconecta
 *     tags: [Tiempo de Gracia]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - eventoId
 *               - fecha
 *               - sesionIndex
 *               - tipo
 *             properties:
 *               eventoId:
 *                 type: string
 *               fecha:
 *                 type: string
 *                 format: date
 *               sesionIndex:
 *                 type: integer
 *               tipo:
 *                 type: string
 *                 enum: [desconexion, geofence, app]
 *                 description: Tipo de tiempo de gracia a cancelar
 *     responses:
 *       200:
 *         description: Tiempo de gracia cancelado exitosamente
 *       400:
 *         description: Error en la solicitud o no hay tiempo de gracia activo
 */
router.post('/cancelar', auth(['estudiante']), cancelarTiempoGracia);

/**
 * @swagger
 * /api/tiempo-gracia/verificar/{eventoId}/{fecha}/{sesionIndex}:
 *   get:
 *     summary: Verificar si el estudiante tiene tiempo de gracia activo
 *     tags: [Tiempo de Gracia]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *         description: ID del evento
 *       - in: path
 *         name: fecha
 *         required: true
 *         schema:
 *           type: string
 *         description: Fecha de la sesión (YYYY-MM-DD)
 *       - in: path
 *         name: sesionIndex
 *         required: true
 *         schema:
 *           type: integer
 *         description: Índice de la sesión
 *     responses:
 *       200:
 *         description: Estado del tiempo de gracia
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ok:
 *                   type: boolean
 *                 tieneGraciaActiva:
 *                   type: boolean
 *                 graciasActivas:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: string
 *                       tipo:
 *                         type: string
 *                       tiempoRestante:
 *                         type: integer
 *                       mensaje:
 *                         type: string
 */
router.get('/verificar/:eventoId/:fecha/:sesionIndex', auth(['estudiante']), verificarGraciaActiva);

/**
 * @swagger
 * /api/tiempo-gracia/estadisticas/{eventoId}:
 *   get:
 *     summary: Obtener estadísticas de tiempo de gracia para un evento
 *     tags: [Tiempo de Gracia]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *         description: ID del evento
 *     responses:
 *       200:
 *         description: Estadísticas de tiempo de gracia
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ok:
 *                   type: boolean
 *                 eventoId:
 *                   type: string
 *                 estadisticas:
 *                   type: object
 *                   properties:
 *                     total:
 *                       type: integer
 *                     porTipo:
 *                       type: object
 *                     porEstado:
 *                       type: object
 *                     estudiantesConGracia:
 *                       type: integer
 */
router.get('/estadisticas/:eventoId', auth(['profesor', 'admin']), obtenerEstadisticasGracia);

/**
 * @swagger
 * /api/tiempo-gracia/limpiar-expirados:
 *   post:
 *     summary: Limpiar timers expirados (uso interno/cron)
 *     tags: [Tiempo de Gracia]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Limpieza completada
 */
router.post('/limpiar-expirados', auth(['admin']), limpiarTimersExpirados);

module.exports = router;