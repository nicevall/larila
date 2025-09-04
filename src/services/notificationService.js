// src/services/notificationService.js - Servicio de notificaciones FCM
const { getMessaging, getFirestore } = require('../config/firebase');

/**
 * Enviar notificación push a un usuario específico
 * @param {string} userId - ID del usuario
 * @param {string} title - Título de la notificación
 * @param {string} body - Cuerpo de la notificación
 * @param {Object} data - Datos adicionales (opcional)
 * @returns {Promise<boolean>} - true si se envió correctamente
 */
async function sendNotificationToUser(userId, title, body, data = {}) {
  try {
    const db = getFirestore();
    const messaging = getMessaging();

    // Obtener token FCM del usuario
    const tokenDoc = await db.collection('fcm_tokens').doc(userId).get();
    
    if (!tokenDoc.exists) {
      console.log(`⚠️ No se encontró token FCM para usuario: ${userId}`);
      return false;
    }

    const tokenData = tokenDoc.data();
    const fcmToken = tokenData.token;

    if (!fcmToken) {
      console.log(`⚠️ Token FCM vacío para usuario: ${userId}`);
      return false;
    }

    // Crear mensaje de notificación
    const message = {
      notification: {
        title,
        body
      },
      data: {
        userId,
        timestamp: new Date().toISOString(),
        ...data
      },
      token: fcmToken,
      android: {
        notification: {
          sound: 'default',
          priority: 'high'
        }
      },
      apns: {
        payload: {
          aps: {
            sound: 'default'
          }
        }
      }
    };

    // Enviar notificación
    const response = await messaging.send(message);
    console.log(`✅ Notificación enviada a ${userId}:`, response);

    // Guardar notificación en Firestore
    await saveNotificationToFirestore(userId, title, body, data);

    return true;

  } catch (error) {
    console.error(`❌ Error enviando notificación a ${userId}:`, error.message);
    
    // Si el token es inválido, eliminarlo
    if (error.code === 'messaging/registration-token-not-registered') {
      await removeInvalidToken(userId);
    }
    
    return false;
  }
}

/**
 * Enviar notificación a múltiples usuarios
 * @param {Array<string>} userIds - Array de IDs de usuarios
 * @param {string} title - Título de la notificación
 * @param {string} body - Cuerpo de la notificación
 * @param {Object} data - Datos adicionales (opcional)
 * @returns {Promise<Object>} - Resultado del envío masivo
 */
async function sendNotificationToMultipleUsers(userIds, title, body, data = {}) {
  try {
    const db = getFirestore();
    const messaging = getMessaging();

    // Obtener todos los tokens FCM
    const tokens = [];
    const validUserIds = [];

    for (const userId of userIds) {
      try {
        const tokenDoc = await db.collection('fcm_tokens').doc(userId).get();
        if (tokenDoc.exists && tokenDoc.data().token) {
          tokens.push(tokenDoc.data().token);
          validUserIds.push(userId);
        }
      } catch (error) {
        console.log(`⚠️ Error obteniendo token para ${userId}:`, error.message);
      }
    }

    if (tokens.length === 0) {
      console.log('⚠️ No se encontraron tokens válidos');
      return { success: false, sent: 0, failed: userIds.length };
    }

    // Crear mensaje multicast
    const message = {
      notification: {
        title,
        body
      },
      data: {
        timestamp: new Date().toISOString(),
        ...data
      },
      tokens,
      android: {
        notification: {
          sound: 'default',
          priority: 'high'
        }
      },
      apns: {
        payload: {
          aps: {
            sound: 'default'
          }
        }
      }
    };

    // Enviar notificaciones
    const response = await messaging.sendEachForMulticast(message);
    
    console.log(`✅ Notificaciones enviadas: ${response.successCount}/${tokens.length}`);

    // Guardar notificaciones en Firestore
    for (const userId of validUserIds) {
      await saveNotificationToFirestore(userId, title, body, data);
    }

    // Manejar tokens inválidos
    if (response.responses) {
      for (let i = 0; i < response.responses.length; i++) {
        const resp = response.responses[i];
        if (!resp.success && resp.error?.code === 'messaging/registration-token-not-registered') {
          await removeInvalidToken(validUserIds[i]);
        }
      }
    }

    return {
      success: true,
      sent: response.successCount,
      failed: response.failureCount,
      total: tokens.length
    };

  } catch (error) {
    console.error('❌ Error enviando notificaciones masivas:', error.message);
    return { success: false, sent: 0, failed: userIds.length };
  }
}

/**
 * Guardar notificación en Firestore
 * @param {string} userId - ID del usuario
 * @param {string} title - Título de la notificación
 * @param {string} body - Cuerpo de la notificación
 * @param {Object} data - Datos adicionales
 */
async function saveNotificationToFirestore(userId, title, body, data = {}) {
  try {
    const db = getFirestore();
    
    await db.collection('notificaciones').add({
      userId,
      titulo: title,
      mensaje: body,
      datos: data,
      leida: false,
      timestamp: new Date(),
      fechaCreacion: new Date()
    });

  } catch (error) {
    console.error('❌ Error guardando notificación en Firestore:', error.message);
  }
}

/**
 * Eliminar token FCM inválido
 * @param {string} userId - ID del usuario
 */
async function removeInvalidToken(userId) {
  try {
    const db = getFirestore();
    await db.collection('fcm_tokens').doc(userId).delete();
    console.log(`🗑️ Token inválido eliminado para usuario: ${userId}`);
  } catch (error) {
    console.error(`❌ Error eliminando token para ${userId}:`, error.message);
  }
}

/**
 * Registrar/actualizar token FCM de usuario
 * @param {string} userId - ID del usuario
 * @param {string} fcmToken - Token FCM del dispositivo
 * @returns {Promise<boolean>} - true si se guardó correctamente
 */
async function registerUserToken(userId, fcmToken) {
  try {
    const db = getFirestore();
    
    await db.collection('fcm_tokens').doc(userId).set({
      token: fcmToken,
      userId,
      fechaActualizacion: new Date(),
      activo: true
    }, { merge: true });

    console.log(`✅ Token FCM registrado para usuario: ${userId}`);
    return true;

  } catch (error) {
    console.error(`❌ Error registrando token FCM para ${userId}:`, error.message);
    return false;
  }
}

/**
 * Enviar notificación de asistencia registrada
 * @param {string} userId - ID del estudiante
 * @param {string} eventoNombre - Nombre del evento
 * @param {string} estado - Estado de asistencia
 */
async function sendAttendanceNotification(userId, eventoNombre, estado) {
  const estadoTexto = {
    'presente_temprano': 'llegaste temprano',
    'presente_a_tiempo': 'llegaste a tiempo',
    'presente_tarde': 'llegaste tarde',
    'presente_manual': 'se registró manualmente'
  };

  const title = 'Asistencia Registrada ✅';
  const body = `Tu asistencia a "${eventoNombre}" ${estadoTexto[estado] || 'fue registrada'}.`;

  return await sendNotificationToUser(userId, title, body, {
    type: 'attendance',
    evento: eventoNombre,
    estado
  });
}

/**
 * Enviar notificación de evento próximo
 * @param {Array<string>} userIds - IDs de usuarios
 * @param {string} eventoNombre - Nombre del evento
 * @param {number} minutosRestantes - Minutos hasta el evento
 */
async function sendUpcomingEventNotification(userIds, eventoNombre, minutosRestantes) {
  const title = `Evento en ${minutosRestantes} minutos ⏰`;
  const body = `"${eventoNombre}" comenzará pronto. ¡No olvides asistir!`;

  return await sendNotificationToMultipleUsers(userIds, title, body, {
    type: 'upcoming_event',
    evento: eventoNombre,
    minutos: minutosRestantes
  });
}

module.exports = {
  sendNotificationToUser,
  sendNotificationToMultipleUsers,
  registerUserToken,
  sendAttendanceNotification,
  sendUpcomingEventNotification
};