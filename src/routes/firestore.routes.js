// src/routes/firestore.routes.js - Rutas para sistema híbrido Firestore
const express = require('express');
const { getFirestore, getMessaging, getUsageStats, testConnection } = require('../config/firestore');
const logger = require('../config/logger');

const router = express.Router();

/**
 * GET /api/firestore/health
 * Verificar estado del sistema híbrido
 */
router.get('/health', async (req, res) => {
  try {
    const isConnected = await testConnection();
    const usageStats = await getUsageStats();
    
    res.json({
      success: true,
      system: 'hybrid_nodejs_firestore',
      firestore: isConnected ? 'conectado' : 'desconectado',
      fcm: 'disponible',
      timestamp: new Date().toISOString(),
      project: process.env.FIREBASE_PROJECT_ID || 'not-configured',
      usage: usageStats
    });
  } catch (error) {
    logger.error('Error en health check:', error);
    res.status(500).json({
      success: false,
      error: 'Error verificando estado del sistema',
      details: error.message
    });
  }
});

/**
 * POST /api/firestore/test-write
 * Probar escritura en Firestore
 */
router.post('/test-write', async (req, res) => {
  try {
    const db = getFirestore();
    
    const testData = {
      message: 'Test desde sistema híbrido Node.js + Firestore',
      timestamp: new Date().toISOString(),
      source: 'nodejs_backend',
      ip: req.ip
    };
    
    const docRef = await db.collection('_test_collection').add(testData);
    
    res.json({
      success: true,
      message: 'Escritura exitosa en Firestore',
      documentId: docRef.id,
      data: testData
    });
    
  } catch (error) {
    logger.error('Error en test write:', error);
    res.status(500).json({
      success: false,
      error: 'Error escribiendo en Firestore',
      details: error.message
    });
  }
});

/**
 * GET /api/firestore/test-read
 * Probar lectura desde Firestore
 */
router.get('/test-read', async (req, res) => {
  try {
    const db = getFirestore();
    
    const snapshot = await db.collection('_test_collection')
      .orderBy('timestamp', 'desc')
      .limit(5)
      .get();
    
    const documents = [];
    snapshot.forEach(doc => {
      documents.push({
        id: doc.id,
        data: doc.data()
      });
    });
    
    res.json({
      success: true,
      message: 'Lectura exitosa desde Firestore',
      documentsCount: documents.length,
      documents: documents
    });
    
  } catch (error) {
    logger.error('Error en test read:', error);
    res.status(500).json({
      success: false,
      error: 'Error leyendo desde Firestore',
      details: error.message
    });
  }
});

/**
 * POST /api/firestore/register-token
 * Alias para register-fcm-token (compatibilidad con Flutter)
 */
router.post('/register-token', async (req, res) => {
  try {
    const { userId, fcmToken, deviceInfo } = req.body;
    
    if (!userId || !fcmToken) {
      return res.status(400).json({
        success: false,
        error: 'userId y fcmToken son requeridos'
      });
    }
    
    const db = getFirestore();
    
    // Actualizar o crear documento de usuario con FCM token
    await db.collection('usuarios').doc(userId).set({
      fcmToken: fcmToken,
      deviceInfo: deviceInfo || {},
      lastTokenUpdate: new Date().toISOString(),
      active: true
    }, { merge: true });
    
    logger.info(`Token FCM registrado para usuario: ${userId}`);
    
    res.json({
      success: true,
      message: 'Token FCM registrado correctamente en Firestore',
      userId: userId
    });
    
  } catch (error) {
    logger.error('Error registrando token FCM:', error);
    res.status(500).json({
      success: false,
      error: 'Error registrando token FCM',
      details: error.message
    });
  }
});

/**
 * POST /api/firestore/register-fcm-token
 * Registrar token FCM en Firestore
 */
router.post('/register-fcm-token', async (req, res) => {
  try {
    const { userId, fcmToken, deviceInfo } = req.body;
    
    if (!userId || !fcmToken) {
      return res.status(400).json({
        success: false,
        error: 'userId y fcmToken son requeridos'
      });
    }
    
    const db = getFirestore();
    
    // Actualizar o crear documento de usuario con FCM token
    await db.collection('usuarios').doc(userId).set({
      fcmToken: fcmToken,
      deviceInfo: deviceInfo || {},
      lastTokenUpdate: new Date().toISOString(),
      active: true
    }, { merge: true });
    
    logger.info(`Token FCM registrado para usuario: ${userId}`);
    
    res.json({
      success: true,
      message: 'Token FCM registrado correctamente en Firestore',
      userId: userId
    });
    
  } catch (error) {
    logger.error('Error registrando token FCM:', error);
    res.status(500).json({
      success: false,
      error: 'Error registrando token FCM',
      details: error.message
    });
  }
});

/**
 * POST /api/firestore/send-test-notification
 * Enviar notificación de prueba
 */
router.post('/send-test-notification', async (req, res) => {
  try {
    const { userId, title, body } = req.body;
    
    if (!userId) {
      return res.status(400).json({
        success: false,
        error: 'userId es requerido'
      });
    }
    
    const db = getFirestore();
    const messaging = getMessaging();
    
    // Obtener token FCM del usuario
    const userDoc = await db.collection('usuarios').doc(userId).get();
    
    if (!userDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'Usuario no encontrado'
      });
    }
    
    const userData = userDoc.data();
    const fcmToken = userData.fcmToken;
    
    if (!fcmToken) {
      return res.status(400).json({
        success: false,
        error: 'Usuario no tiene token FCM registrado'
      });
    }
    
    // Enviar notificación
    const message = {
      notification: {
        title: title || '🧪 Prueba Sistema Híbrido',
        body: body || 'Notificación desde Node.js + Firestore funcionando correctamente'
      },
      data: {
        type: 'test',
        timestamp: new Date().toISOString(),
        source: 'hybrid_backend'
      },
      token: fcmToken
    };
    
    const response = await messaging.send(message);
    
    // Guardar notificación en Firestore
    await db.collection('notificaciones').add({
      userId: userId,
      title: message.notification.title,
      body: message.notification.body,
      sent: true,
      fcmResponse: response,
      timestamp: new Date().toISOString()
    });
    
    res.json({
      success: true,
      message: 'Notificación enviada exitosamente',
      fcmResponse: response
    });
    
  } catch (error) {
    logger.error('Error enviando notificación:', error);
    res.status(500).json({
      success: false,
      error: 'Error enviando notificación',
      details: error.message
    });
  }
});

/**
 * GET /api/firestore/usage-stats
 * Obtener estadísticas de uso (monitorear límites Spark)
 */
router.get('/usage-stats', async (req, res) => {
  try {
    const stats = await getUsageStats();
    
    res.json({
      success: true,
      usage: stats,
      sparkLimits: {
        firestoreReads: '50,000/day',
        firestoreWrites: '20,000/day',
        firestoreDeletes: '20,000/day',
        fcmMessages: 'unlimited'
      }
    });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Error obteniendo estadísticas'
    });
  }
});

module.exports = router;