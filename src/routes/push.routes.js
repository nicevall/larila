// src/routes/push.routes.js
// Rutas para notificaciones push

const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const {
  registerFCMToken,
  sendTestNotification,
  sendBroadcastNotification,
  getNotificationStatus,
  testEventReminders
} = require('../controllers/push.controller');

/**
 * @swagger
 * /api/push/register-token:
 *   post:
 *     summary: Registrar token FCM del dispositivo
 *     tags: [Push Notifications]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - fcmToken
 *             properties:
 *               fcmToken:
 *                 type: string
 *                 description: Token FCM del dispositivo
 *     responses:
 *       200:
 *         description: Token registrado correctamente
 *       400:
 *         description: Token FCM es requerido
 *       401:
 *         description: No autorizado
 *       500:
 *         description: Error del servidor
 */
router.post('/register-token', auth(), registerFCMToken);

/**
 * @swagger
 * /api/push/test:
 *   post:
 *     summary: Enviar notificación de prueba
 *     tags: [Push Notifications]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - title
 *               - body
 *             properties:
 *               title:
 *                 type: string
 *                 description: Título de la notificación
 *               body:
 *                 type: string
 *                 description: Cuerpo de la notificación
 *               userId:
 *                 type: string
 *                 description: ID del usuario destino (opcional, por defecto usuario actual)
 *     responses:
 *       200:
 *         description: Notificación enviada
 *       400:
 *         description: Datos inválidos
 *       401:
 *         description: No autorizado
 *       500:
 *         description: Error del servidor
 */
router.post('/test', auth(), sendTestNotification);

/**
 * @swagger
 * /api/push/broadcast:
 *   post:
 *     summary: Enviar notificación masiva (solo administradores)
 *     tags: [Push Notifications]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - title
 *               - body
 *             properties:
 *               title:
 *                 type: string
 *                 description: Título de la notificación
 *               body:
 *                 type: string
 *                 description: Cuerpo de la notificación
 *               targetRole:
 *                 type: string
 *                 enum: [all, estudiante, profesor, admin]
 *                 description: Rol objetivo (por defecto todos)
 *     responses:
 *       200:
 *         description: Notificación masiva enviada
 *       400:
 *         description: Datos inválidos
 *       401:
 *         description: No autorizado
 *       403:
 *         description: Solo administradores
 *       500:
 *         description: Error del servidor
 */
router.post('/broadcast', auth(['admin']), sendBroadcastNotification);

/**
 * @swagger
 * /api/push/status:
 *   get:
 *     summary: Obtener estado del servicio de notificaciones
 *     tags: [Push Notifications]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Estado del servicio
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ok:
 *                   type: boolean
 *                 serviceActive:
 *                   type: boolean
 *                 stats:
 *                   type: object
 *                   properties:
 *                     totalUsuarios:
 *                       type: number
 *                     usuariosConToken:
 *                       type: number
 *                     estudiantes:
 *                       type: number
 *                     profesors:
 *                       type: number
 *                     admins:
 *                       type: number
 *       401:
 *         description: No autorizado
 *       500:
 *         description: Error del servidor
 */
router.get('/status', auth(), getNotificationStatus);

/**
 * @swagger
 * /api/push/test-reminders:
 *   post:
 *     summary: Probar recordatorios de eventos manualmente
 *     tags: [Push Notifications]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Prueba ejecutada
 *       401:
 *         description: No autorizado
 *       500:
 *         description: Error del servidor
 */
router.post('/test-reminders', auth(['admin', 'profesor']), testEventReminders);

module.exports = router;