// src/config/db.js
// Configuración de MongoDB (DESHABILITADA - Migrado a Firestore)

const logger = require('./logger');

const connectDB = async () => {
  try {
    // MongoDB deshabilitado - Sistema migrado completamente a Firestore
    logger.info('🚫 MongoDB deshabilitado - Sistema usando Firestore únicamente');
    logger.info('✅ Configuración de base de datos: Firestore activo');
    
    // No hacer nada, solo log informativo
    return Promise.resolve();
  } catch (error) {
    logger.warn(`MongoDB deshabilitado: ${error.message}`);
    // No salir del proceso, el sistema usa Firestore
  }
};

// Función dummy para mantener compatibilidad
const disconnectDB = async () => {
  logger.info('🚫 MongoDB ya desconectado - Sistema usando Firestore');
};

module.exports = connectDB;
