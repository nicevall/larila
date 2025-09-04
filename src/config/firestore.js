// src/config/firestore.js - Configuración Firestore para backend híbrido
const admin = require('firebase-admin');
const logger = require('./logger');

// Variables de configuración
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'tu-proyecto-firebase';
const SERVICE_ACCOUNT_PATH = process.env.FIREBASE_SERVICE_ACCOUNT || './firebase-service-account.json';

let db = null;
let messaging = null;

/**
 * Inicializar Firebase Admin SDK
 */
const initFirestore = () => {
  try {
    // Verificar si ya está inicializado
    if (admin.apps.length > 0) {
      logger.info('🔥 Firebase Admin ya inicializado');
      // CRITICAL FIX: Asegurar que db y messaging estén configurados
      if (!db) {
        db = admin.firestore();
        db.FieldValue = admin.firestore.FieldValue;
        db.settings({
          ignoreUndefinedProperties: true
        });
      }
      if (!messaging) {
        messaging = admin.messaging();
      }
      logger.info('✅ Referencias Firestore configuradas correctamente');
      return;
    }

    let credential;
    
    // Intentar usar service account file
    try {
      const path = require('path');
      const serviceAccountPath = path.resolve(SERVICE_ACCOUNT_PATH);
      const serviceAccount = require(serviceAccountPath);
      credential = admin.credential.cert(serviceAccount);
      logger.info(`🔑 Using service account file: ${serviceAccountPath}`);
    } catch (error) {
      // Fallback a variables de entorno (para producción)
      if (process.env.FIREBASE_PRIVATE_KEY) {
        const serviceAccountFromEnv = {
          type: "service_account",
          project_id: PROJECT_ID,
          private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
          private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
          client_email: process.env.FIREBASE_CLIENT_EMAIL,
          client_id: process.env.FIREBASE_CLIENT_ID,
          auth_uri: "https://accounts.google.com/o/oauth2/auth",
          token_uri: "https://oauth2.googleapis.com/token"
        };
        credential = admin.credential.cert(serviceAccountFromEnv);
        logger.info('🔑 Using environment variables for Firebase Auth');
      } else {
        throw new Error('No Firebase credentials found');
      }
    }

    // Inicializar Firebase Admin
    admin.initializeApp({
      credential: credential,
      projectId: PROJECT_ID
    });

    // Obtener referencias
    db = admin.firestore();
    messaging = admin.messaging();
    
    // Agregar FieldValue al objeto db para compatibilidad
    db.FieldValue = admin.firestore.FieldValue;

    // Configuraciones de Firestore
    db.settings({
      ignoreUndefinedProperties: true // Ignorar campos undefined
    });

    logger.info('✅ Firestore inicializado correctamente');
    logger.info(`📊 Proyecto: ${PROJECT_ID}`);

  } catch (error) {
    logger.error('❌ Error inicializando Firestore:', error.message);
    throw error;
  }
};

/**
 * Obtener instancia de Firestore
 */
const getFirestore = () => {
  if (!db) {
    throw new Error('Firestore no inicializado. Llama initFirestore() primero.');
  }
  return db;
};

/**
 * Obtener instancia de Firebase Messaging
 */
const getMessaging = () => {
  if (!messaging) {
    throw new Error('Firebase Messaging no inicializado. Llama initFirestore() primero.');
  }
  return messaging;
};

/**
 * Verificar conexión a Firestore
 */
const testConnection = async () => {
  try {
    const db = getFirestore();
    
    // Intentar hacer una lectura simple
    const testDoc = await db.collection('_health_check').doc('test').get();
    
    logger.info('✅ Conexión a Firestore verificada');
    return true;
  } catch (error) {
    logger.error('❌ Error verificando conexión Firestore:', error.message);
    return false;
  }
};

/**
 * Obtener estadísticas de uso (para monitorear límites Spark)
 */
const getUsageStats = async () => {
  try {
    const db = getFirestore();
    
    // Contar documentos en colecciones principales
    const stats = {};
    const collections = ['usuarios', 'eventos', 'asistencias', 'notificaciones'];
    
    for (const collection of collections) {
      try {
        const snapshot = await db.collection(collection).count().get();
        stats[collection] = snapshot.data().count;
      } catch (error) {
        stats[collection] = 'error';
      }
    }
    
    return {
      collections: stats,
      timestamp: new Date().toISOString(),
      project: PROJECT_ID
    };
  } catch (error) {
    logger.error('Error obteniendo estadísticas:', error.message);
    return null;
  }
};

/**
 * Cerrar conexión (para testing)
 */
const closeConnection = async () => {
  try {
    if (admin.apps.length > 0) {
      await admin.app().delete();
      db = null;
      messaging = null;
      logger.info('🔥 Conexión Firebase cerrada');
    }
  } catch (error) {
    logger.error('Error cerrando conexión Firebase:', error.message);
  }
};

// Manejo de señales para cierre limpio
process.on('SIGINT', closeConnection);
process.on('SIGTERM', closeConnection);

module.exports = {
  initFirestore,
  getFirestore,
  getMessaging,
  testConnection,
  getUsageStats,
  closeConnection
};