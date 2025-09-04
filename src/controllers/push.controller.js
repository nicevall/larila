// src/controllers/push.controller.js
// Controlador para manejo de notificaciones push

const { pushService } = require('../services/push.service');
const { getFirestore } = require('../config/firestore');
const logger = require('../config/logger');

/**
 * Registrar token FCM del usuario
 */
exports.registerFCMToken = async (req, res) => {
  try {
    const { fcmToken } = req.body;
    const userId = req.user.id;

    if (!fcmToken) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Token FCM es requerido'
      });
    }

    const db = getFirestore();
    
    // Actualizar token FCM del usuario
    await db.collection('usuarios').doc(userId).update({
      fcmToken,
      fcmTokenUpdatedAt: new Date()
    });

    logger.info(`✅ Token FCM registrado para usuario ${userId}`);

    res.json({
      ok: true,
      mensaje: 'Token FCM registrado correctamente'
    });

  } catch (error) {
    logger.error('❌ Error registrando token FCM:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error registrando token FCM',
      error: error.message
    });
  }
};

/**
 * Enviar notificación de prueba (solo para desarrollo)
 */
exports.sendTestNotification = async (req, res) => {
  try {
    const { title, body, userId } = req.body;
    const targetUserId = userId || req.user.id;

    if (!title || !body) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Título y cuerpo son requeridos'
      });
    }

    const success = await pushService.sendToUser(
      targetUserId,
      title,
      body,
      { type: 'test', timestamp: new Date().toISOString() }
    );

    res.json({
      ok: success,
      mensaje: success 
        ? 'Notificación de prueba enviada' 
        : 'Error enviando notificación de prueba'
    });

  } catch (error) {
    logger.error('❌ Error enviando notificación de prueba:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error enviando notificación de prueba',
      error: error.message
    });
  }
};

/**
 * Enviar notificación masiva (solo administradores)
 */
exports.sendBroadcastNotification = async (req, res) => {
  try {
    const { title, body, targetRole } = req.body;
    
    // Verificar que el usuario sea administrador
    if (req.user.rol !== 'admin') {
      return res.status(403).json({
        ok: false,
        mensaje: 'Acceso denegado. Solo administradores pueden enviar notificaciones masivas'
      });
    }

    if (!title || !body) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Título y cuerpo son requeridos'
      });
    }

    const db = getFirestore();
    
    // Construir query base
    let query = db.collection('usuarios').where('estado', '==', 'activo');
    
    // Filtrar por rol si se especifica
    if (targetRole && targetRole !== 'all') {
      query = query.where('rol', '==', targetRole);
    }

    const usuariosSnapshot = await query.get();
    
    if (usuariosSnapshot.empty) {
      return res.json({
        ok: false,
        mensaje: 'No se encontraron usuarios para notificar'
      });
    }

    const userIds = usuariosSnapshot.docs.map(doc => doc.id);
    
    const result = await pushService.sendToMultipleUsers(
      userIds,
      title,
      body,
      { 
        type: 'broadcast',
        timestamp: new Date().toISOString(),
        sentBy: req.user.id
      }
    );

    res.json({
      ok: true,
      mensaje: 'Notificación masiva procesada',
      enviadas: result.success,
      fallidas: result.failed,
      total: userIds.length
    });

  } catch (error) {
    logger.error('❌ Error enviando notificación masiva:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error enviando notificación masiva',
      error: error.message
    });
  }
};

/**
 * 🧪 Probar recordatorios de eventos manualmente
 */
exports.testEventReminders = async (req, res) => {
  try {
    const { testEventReminders } = require('../cron/eventReminder.cron');
    
    const eventosNotificados = await testEventReminders();
    
    res.json({
      ok: true,
      mensaje: 'Prueba de recordatorios ejecutada',
      eventosNotificados
    });

  } catch (error) {
    logger.error('❌ Error en prueba de recordatorios:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error ejecutando prueba de recordatorios',
      error: error.message
    });
  }
};

/**
 * Obtener estado del servicio de notificaciones
 */
exports.getNotificationStatus = async (req, res) => {
  try {
    const db = getFirestore();
    
    // Contar usuarios con tokens FCM
    const usuariosConToken = await db.collection('usuarios')
      .where('fcmToken', '!=', null)
      .get();
    
    // Contar por rol
    const stats = {
      totalUsuarios: 0,
      usuariosConToken: usuariosConToken.size,
      estudiantes: 0,
      profesors: 0,
      admins: 0
    };

    usuariosConToken.docs.forEach(doc => {
      const data = doc.data();
      stats.totalUsuarios++;
      
      if (data.rol === 'estudiante') stats.estudiantes++;
      else if (data.rol === 'profesor') stats.profesors++;
      else if (data.rol === 'admin') stats.admins++;
    });

    res.json({
      ok: true,
      serviceActive: pushService.isInitialized,
      stats
    });

  } catch (error) {
    logger.error('❌ Error obteniendo estado de notificaciones:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error obteniendo estado del servicio',
      error: error.message
    });
  }
};