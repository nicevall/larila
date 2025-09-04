// src/routes/notificacionesInteligentes.routes.js
// Rutas para sistema de notificaciones push inteligentes

const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const {
  configurarNotificacionesEvento,
  programarNotificacionSesion,
  iniciarNotificacionesTiempoGracia,
  cancelarNotificacionesTiempoGracia,
  notificarFinalizacionSesion,
  obtenerEstadisticasNotificaciones,
  limpiarNotificacionesExpiradas,
  obtenerConfiguracionNotificaciones,
  enviarNotificacionPrueba
} = require('../controllers/notificacionesInteligentes.controller');

/**
 * @swagger
 * /api/notificaciones-inteligentes/configurar/{eventoId}:
 *   put:
 *     summary: Configurar notificaciones inteligentes para un evento
 *     tags: [Notificaciones Inteligentes]
 *     security:
 *       - bearerAuth: []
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
 *               sesionIniciando:
 *                 type: object
 *                 properties:
 *                   habilitado:
 *                     type: boolean
 *                     default: true
 *                   anticipacion:
 *                     type: integer
 *                     default: 5
 *                     description: Minutos antes de la sesión
 *                   mensaje:
 *                     type: string
 *                     default: "La sesión '{sesionNombre}' iniciará en {minutos} minutos"
 *               fuereDelCerco:
 *                 type: object
 *                 properties:
 *                   habilitado:
 *                     type: boolean
 *                     default: true
 *                   mensaje:
 *                     type: string
 *                     default: "Regresa al área del evento. Tienes {minutos} minutos restantes"
 *                   frecuencia:
 *                     type: integer
 *                     default: 60
 *                     description: Segundos entre notificaciones
 *     responses:
 *       200:
 *         description: Configuración actualizada exitosamente
 */
router.put('/configurar/:eventoId', auth(['profesor', 'admin']), configurarNotificacionesEvento);

/**
 * @swagger
 * /api/notificaciones-inteligentes/configuracion/{eventoId}:
 *   get:
 *     summary: Obtener configuración actual de notificaciones
 *     tags: [Notificaciones Inteligentes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Configuración de notificaciones
 */
router.get('/configuracion/:eventoId', auth(['estudiante', 'profesor', 'admin']), obtenerConfiguracionNotificaciones);

/**
 * @swagger
 * /api/notificaciones-inteligentes/programar-sesion:
 *   post:
 *     summary: Programar notificación de sesión iniciando
 *     tags: [Notificaciones Inteligentes]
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
 *               participantes:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Array de IDs de estudiantes
 *     responses:
 *       200:
 *         description: Notificación programada exitosamente
 */
router.post('/programar-sesion', auth(['profesor', 'admin']), programarNotificacionSesion);

/**
 * @swagger
 * /api/notificaciones-inteligentes/tiempo-gracia/iniciar:
 *   post:
 *     summary: Iniciar notificaciones de tiempo de gracia con temporizadores
 *     tags: [Notificaciones Inteligentes]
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
 *               tiempoGraciaMinutos:
 *                 type: integer
 *                 default: 5
 *     responses:
 *       200:
 *         description: Notificaciones de tiempo de gracia iniciadas
 */
router.post('/tiempo-gracia/iniciar', auth(['estudiante']), iniciarNotificacionesTiempoGracia);

/**
 * @swagger
 * /api/notificaciones-inteligentes/tiempo-gracia/cancelar:
 *   post:
 *     summary: Cancelar notificaciones de tiempo de gracia
 *     tags: [Notificaciones Inteligentes]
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
 *     responses:
 *       200:
 *         description: Notificaciones canceladas exitosamente
 */
router.post('/tiempo-gracia/cancelar', auth(['estudiante']), cancelarNotificacionesTiempoGracia);

/**
 * @swagger
 * /api/notificaciones-inteligentes/sesion-finalizada:
 *   post:
 *     summary: Enviar notificación de sesión finalizada
 *     tags: [Notificaciones Inteligentes]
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
 *               - sesionActual
 *             properties:
 *               eventoId:
 *                 type: string
 *               fecha:
 *                 type: string
 *                 format: date
 *               sesionActual:
 *                 type: object
 *                 properties:
 *                   nombre:
 *                     type: string
 *                   horaInicio:
 *                     type: string
 *                   horaFin:
 *                     type: string
 *               proximaSesion:
 *                 type: object
 *                 properties:
 *                   nombre:
 *                     type: string
 *                   horaInicio:
 *                     type: string
 *               participantes:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Notificación de finalización enviada
 */
router.post('/sesion-finalizada', auth(['profesor', 'admin']), notificarFinalizacionSesion);

/**
 * @swagger
 * /api/notificaciones-inteligentes/estadisticas/{eventoId}:
 *   get:
 *     summary: Obtener estadísticas de notificaciones enviadas
 *     tags: [Notificaciones Inteligentes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: desde
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: hasta
 *         schema:
 *           type: string
 *           format: date
 *     responses:
 *       200:
 *         description: Estadísticas de notificaciones
 */
router.get('/estadisticas/:eventoId', auth(['profesor', 'admin']), obtenerEstadisticasNotificaciones);

/**
 * @swagger
 * /api/notificaciones-inteligentes/prueba:
 *   post:
 *     summary: Enviar notificación de prueba
 *     tags: [Notificaciones Inteligentes]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - titulo
 *               - mensaje
 *               - destinatarios
 *             properties:
 *               titulo:
 *                 type: string
 *               mensaje:
 *                 type: string
 *               destinatarios:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Notificación de prueba enviada
 */
router.post('/prueba', auth(['admin']), enviarNotificacionPrueba);

/**
 * @swagger
 * /api/notificaciones-inteligentes/limpiar-expiradas:
 *   post:
 *     summary: Limpiar notificaciones expiradas (uso interno/cron)
 *     tags: [Notificaciones Inteligentes]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Limpieza completada
 */
router.post('/limpiar-expiradas', auth(['admin']), limpiarNotificacionesExpiradas);

module.exports = router;