// src/routes/firebase.routes.js - Rutas para integración Firebase
const express = require('express');
const router = express.Router();
const { registerUserToken, sendNotificationToUser } = require('../services/notificationService');
const { procesarAsistenciaAutomatica } = require('../services/geofencingService');
const { getFirestore } = require('../config/firebase');

/**
 * @swagger
 * /api/firebase/register-token:
 *   post:
 *     summary: Registrar token FCM de usuario
 *     tags: [Firebase]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - fcmToken
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID del usuario
 *               fcmToken:
 *                 type: string
 *                 description: Token FCM del dispositivo
 *     responses:
 *       200:
 *         description: Token registrado correctamente
 *       400:
 *         description: Datos inválidos
 *       500:
 *         description: Error interno del servidor
 */
router.post('/register-token', async (req, res) => {
  try {
    const { userId, fcmToken } = req.body;

    if (!userId || !fcmToken) {
      return res.status(400).json({
        error: 'userId y fcmToken son requeridos'
      });
    }

    const resultado = await registerUserToken(userId, fcmToken);

    if (resultado) {
      res.json({
        success: true,
        mensaje: 'Token FCM registrado correctamente'
      });
    } else {
      res.status(500).json({
        success: false,
        error: 'Error registrando token FCM'
      });
    }

  } catch (error) {
    console.error('Error en /register-token:', error);
    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * @swagger
 * /api/firebase/send-notification:
 *   post:
 *     summary: Enviar notificación push a usuario
 *     tags: [Firebase]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - title
 *               - body
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID del usuario destinatario
 *               title:
 *                 type: string
 *                 description: Título de la notificación
 *               body:
 *                 type: string
 *                 description: Cuerpo de la notificación
 *               data:
 *                 type: object
 *                 description: Datos adicionales (opcional)
 *     responses:
 *       200:
 *         description: Notificación enviada correctamente
 *       400:
 *         description: Datos inválidos
 *       500:
 *         description: Error interno del servidor
 */
router.post('/send-notification', async (req, res) => {
  try {
    const { userId, title, body, data = {} } = req.body;

    if (!userId || !title || !body) {
      return res.status(400).json({
        error: 'userId, title y body son requeridos'
      });
    }

    const resultado = await sendNotificationToUser(userId, title, body, data);

    if (resultado) {
      res.json({
        success: true,
        mensaje: 'Notificación enviada correctamente'
      });
    } else {
      res.status(500).json({
        success: false,
        error: 'Error enviando notificación'
      });
    }

  } catch (error) {
    console.error('Error en /send-notification:', error);
    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * @swagger
 * /api/firebase/verify-attendance:
 *   post:
 *     summary: Verificar asistencia con geofencing automático
 *     tags: [Firebase]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - latitude
 *               - longitude
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID del usuario
 *               latitude:
 *                 type: number
 *                 description: Latitud del usuario
 *               longitude:
 *                 type: number
 *                 description: Longitud del usuario
 *               accuracy:
 *                 type: number
 *                 description: Precisión GPS en metros
 *               speed:
 *                 type: number
 *                 description: Velocidad en m/s
 *               bearing:
 *                 type: number
 *                 description: Rumbo en grados
 *     responses:
 *       200:
 *         description: Verificación completada
 *       400:
 *         description: Datos inválidos
 *       500:
 *         description: Error interno del servidor
 */
router.post('/verify-attendance', async (req, res) => {
  try {
    const { userId, latitude, longitude, accuracy, speed, bearing } = req.body;

    if (!userId || latitude === undefined || longitude === undefined) {
      return res.status(400).json({
        error: 'userId, latitude y longitude son requeridos'
      });
    }

    const context = {
      accuracy: accuracy || 10,
      speed: speed || 0,
      bearing: bearing || 0,
      time: new Date()
    };

    const resultado = await procesarAsistenciaAutomatica(userId, latitude, longitude, context);

    res.json(resultado);

  } catch (error) {
    console.error('Error en /verify-attendance:', error);
    res.status(500).json({
      error: 'Error interno del servidor',
      details: error.message
    });
  }
});

/**
 * @swagger
 * /api/firebase/sync-user:
 *   post:
 *     summary: Sincronizar usuario con Firestore
 *     tags: [Firebase]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID del usuario a sincronizar
 *     responses:
 *       200:
 *         description: Usuario sincronizado correctamente
 *       400:
 *         description: Datos inválidos
 *       404:
 *         description: Usuario no encontrado
 *       500:
 *         description: Error interno del servidor
 */
router.post('/sync-user', async (req, res) => {
  try {
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({
        error: 'userId es requerido'
      });
    }

    const db = getFirestore();
    
    // Aquí puedes implementar la lógica para sincronizar el usuario desde MongoDB a Firestore
    // Por ahora, solo verificamos que el usuario existe en Firestore
    const userDoc = await db.collection('usuarios').doc(userId).get();
    
    if (!userDoc.exists) {
      return res.status(404).json({
        error: 'Usuario no encontrado en Firestore'
      });
    }

    const userData = userDoc.data();

    res.json({
      success: true,
      usuario: userData,
      mensaje: 'Usuario encontrado en Firestore'
    });

  } catch (error) {
    console.error('Error en /sync-user:', error);
    res.status(500).json({
      error: 'Error interno del servidor',
      details: error.message
    });
  }
});

/**
 * @swagger
 * /api/firebase/health:
 *   get:
 *     summary: Verificar estado de conexión Firebase
 *     tags: [Firebase]
 *     responses:
 *       200:
 *         description: Firebase funcionando correctamente
 *       500:
 *         description: Error de conexión Firebase
 */
router.get('/health', async (req, res) => {
  try {
    const db = getFirestore();
    
    // Probar conexión escribiendo un documento de prueba
    const testDoc = await db.collection('health_check').doc('test').set({
      timestamp: new Date(),
      status: 'ok',
      from: 'nodejs_backend'
    });

    // Leer el documento para verificar que la escritura funcionó
    const testRead = await db.collection('health_check').doc('test').get();
    
    if (!testRead.exists) {
      throw new Error('No se pudo verificar la escritura en Firestore');
    }

    res.json({
      success: true,
      firebase: 'conectado',
      firestore: 'funcionando',
      fcm: 'disponible',
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('Error en Firebase health check:', error);
    res.status(500).json({
      success: false,
      error: 'Error de conexión Firebase',
      details: error.message
    });
  }
});

module.exports = router;