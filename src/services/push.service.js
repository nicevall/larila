// src/services/push.service.js
// Servicio de notificaciones push usando Firebase Admin SDK
// ✅ Completamente GRATIS en plan Spark de Firebase

const admin = require('firebase-admin');
const logger = require('../config/logger');
const { getFirestore } = require('../config/firestore');

class PushNotificationService {
  constructor() {
    this.isInitialized = false;
    this.init();
  }

  init() {
    try {
      // Inicializar Firebase Admin SDK si no está inicializado
      if (!admin.apps.length) {
        // Verificar que las variables de entorno estén configuradas
        if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_PRIVATE_KEY || !process.env.FIREBASE_CLIENT_EMAIL) {
          logger.warn('🚫 Variables de entorno de Firebase Admin SDK no configuradas');
          logger.info('📝 Para habilitar push notifications, configure:');
          logger.info('   - FIREBASE_PROJECT_ID');
          logger.info('   - FIREBASE_PRIVATE_KEY');
          logger.info('   - FIREBASE_CLIENT_EMAIL');
          return;
        }

        admin.initializeApp({
          credential: admin.credential.cert({
            projectId: process.env.FIREBASE_PROJECT_ID,
            privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          }),
          projectId: process.env.FIREBASE_PROJECT_ID,
        });

        this.isInitialized = true;
        logger.info('✅ Firebase Admin SDK inicializado para push notifications');
      } else {
        this.isInitialized = true;
        logger.info('✅ Firebase Admin SDK ya estaba inicializado');
      }
    } catch (error) {
      logger.error('❌ Error inicializando Firebase Admin SDK:', error.message);
      this.isInitialized = false;
    }
  }

  /**
   * Envía notificación push a un usuario específico
   * @param {string} userId - ID del usuario
   * @param {string} title - Título de la notificación
   * @param {string} body - Cuerpo de la notificación
   * @param {Object} data - Datos adicionales (opcional)
   * @returns {Promise<boolean>} - Éxito del envío
   */
  async sendToUser(userId, title, body, data = {}) {
    if (!this.isInitialized) {
      logger.warn('🚫 Push notifications no disponibles - Firebase Admin SDK no inicializado');
      return false;
    }

    try {
      const db = getFirestore();
      
      // Obtener token FCM del usuario
      const userDoc = await db.collection('usuarios').doc(userId).get();
      if (!userDoc.exists) {
        logger.warn(`👤 Usuario ${userId} no encontrado`);
        return false;
      }

      const userData = userDoc.data();
      const fcmToken = userData.fcmToken;

      if (!fcmToken) {
        logger.warn(`📱 Usuario ${userId} no tiene token FCM registrado`);
        return false;
      }

      // Preparar mensaje
      const message = {
        token: fcmToken,
        notification: {
          title,
          body,
        },
        data: {
          click_action: 'FLUTTER_NOTIFICATION_CLICK',
          sound: 'default',
          ...data
        },
        android: {
          notification: {
            sound: 'default',
            priority: 'high',
            channelId: 'geo_asist_notifications'
          }
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              badge: 1
            }
          }
        }
      };

      // Enviar notificación
      const response = await admin.messaging().send(message);
      
      logger.info(`✅ Notificación enviada a usuario ${userId}: ${response}`);
      return true;

    } catch (error) {
      if (error.code === 'messaging/registration-token-not-registered') {
        logger.warn(`📱 Token FCM inválido para usuario ${userId}, eliminando del perfil`);
        
        // Limpiar token inválido
        try {
          const db = getFirestore();
          await db.collection('usuarios').doc(userId).update({
            fcmToken: admin.firestore.FieldValue.delete()
          });
        } catch (updateError) {
          logger.error('Error limpiando token FCM inválido:', updateError);
        }
      } else {
        logger.error(`❌ Error enviando push a usuario ${userId}:`, error.message);
      }
      return false;
    }
  }

  /**
   * Envía notificación push a múltiples usuarios
   * @param {Array<string>} userIds - Array de IDs de usuarios
   * @param {string} title - Título de la notificación
   * @param {string} body - Cuerpo de la notificación
   * @param {Object} data - Datos adicionales (opcional)
   * @returns {Promise<Object>} - Resultado del envío
   */
  async sendToMultipleUsers(userIds, title, body, data = {}) {
    if (!this.isInitialized) {
      logger.warn('🚫 Push notifications no disponibles - Firebase Admin SDK no inicializado');
      return { success: 0, failed: userIds.length };
    }

    let successCount = 0;
    let failedCount = 0;

    // Procesar en lotes para evitar sobrecarga
    const batchSize = 10;
    for (let i = 0; i < userIds.length; i += batchSize) {
      const batch = userIds.slice(i, i + batchSize);
      
      const promises = batch.map(userId => 
        this.sendToUser(userId, title, body, data)
      );

      const results = await Promise.allSettled(promises);
      
      results.forEach(result => {
        if (result.status === 'fulfilled' && result.value === true) {
          successCount++;
        } else {
          failedCount++;
        }
      });
    }

    logger.info(`📊 Notificaciones masivas: ${successCount} exitosas, ${failedCount} fallidas`);
    return { success: successCount, failed: failedCount };
  }

  /**
   * 🎯 Envía notificación cuando se crea un nuevo evento
   * NUEVA LÓGICA: Solo notifica disponibilidad para pre-registro
   * @param {Object} evento - Datos del evento
   * @returns {Promise<boolean>}
   */
  async notifyNewEvent(evento) {
    try {
      const db = getFirestore();
      
      // Obtener todos los usuarios activos (estudiantes)
      const usuariosSnapshot = await db.collection('usuarios')
        .where('rol', '==', 'estudiante')
        .where('estado', '==', 'activo')
        .get();

      if (usuariosSnapshot.empty) {
        logger.info('📭 No hay estudiantes activos para notificar');
        return false;
      }

      const userIds = usuariosSnapshot.docs.map(doc => doc.id);
      
      const title = '📅 Nuevo Evento - ¡Pre-regístrate Ya!';
      const body = `${evento.titulo} - Pre-regístrate para recibir recordatorio 5 minutos antes`;
      const data = {
        type: 'new_event_preregister',
        eventId: evento.id,
        eventTitle: evento.titulo,
        action: 'preregister'
      };

      await this.sendToMultipleUsers(userIds, title, body, data);
      return true;

    } catch (error) {
      logger.error('❌ Error notificando nuevo evento:', error.message);
      return false;
    }
  }

  /**
   * 🎯 Envía recordatorio 5 minutos antes del evento SOLO a pre-registrados
   * @param {Object} evento - Datos del evento
   * @returns {Promise<boolean>}
   */
  async notifyEventReminder(evento) {
    try {
      const db = getFirestore();
      
      // Obtener estudiantes PRE-REGISTRADOS en este evento específico
      const preRegistrosSnapshot = await db.collection('preRegistros')
        .where('eventoId', '==', evento.id)
        .where('estado', '==', 'activo')
        .where('notificacionEnviada', '==', false)
        .get();

      if (preRegistrosSnapshot.empty) {
        logger.info(`📭 No hay estudiantes pre-registrados para evento ${evento.id}`);
        return false;
      }

      const userIds = preRegistrosSnapshot.docs.map(doc => doc.data().estudianteId);
      
      const title = '⏰ ¡Tu Evento Iniciará en 5 Minutos!';
      const body = `${evento.titulo || evento.nombre} está por comenzar. ¡Es hora de dirigirte al lugar!`;
      const data = {
        type: 'event_reminder_5min',
        eventId: evento.id,
        eventTitle: evento.titulo || evento.nombre,
        location: evento.ubicacion || '',
        urgent: 'true'
      };

      // Enviar notificaciones
      const result = await this.sendToMultipleUsers(userIds, title, body, data);
      
      // Marcar notificaciones como enviadas para evitar spam
      const batch = db.batch();
      preRegistrosSnapshot.docs.forEach(doc => {
        batch.update(doc.ref, {
          notificacionEnviada: true,
          fechaNotificacion: new Date()
        });
      });
      await batch.commit();
      
      logger.info(`⏰ Recordatorios enviados: ${result.success} exitosos, ${result.failed} fallidos para evento ${evento.id}`);
      return true;

    } catch (error) {
      logger.error('❌ Error enviando recordatorio 5min:', error.message);
      return false;
    }
  }

  /**
   * 🕐 Verifica y envía recordatorios automáticos (para usar con cron jobs)
   * Busca eventos que inicien en 5 minutos y envía notificaciones
   */
  async checkAndSendEventReminders() {
    try {
      const db = getFirestore();
      const now = new Date();
      const fiveMinutesFromNow = new Date(now.getTime() + 5 * 60 * 1000);
      const threeMinutesFromNow = new Date(now.getTime() + 3 * 60 * 1000);
      
      logger.info(`🔍 Buscando eventos que inicien entre ${threeMinutesFromNow.toISOString()} y ${fiveMinutesFromNow.toISOString()}`);
      
      // Buscar eventos activos o programados que inicien en los próximos 5 minutos
      const eventosSnapshot = await db.collection('eventos')
        .where('estado', 'in', ['activo', 'programado'])
        .get();

      let eventosNotificados = 0;

      for (const eventoDoc of eventosSnapshot.docs) {
        const eventoData = eventoDoc.data();
        const eventoId = eventoDoc.id;
        
        // Construir fecha y hora del evento
        let fechaInicioEvento;
        try {
          if (eventoData.fechaInicio && eventoData.horaInicio) {
            const fechaBase = eventoData.fechaInicio.toDate ? eventoData.fechaInicio.toDate() : new Date(eventoData.fechaInicio);
            const [horas, minutos] = eventoData.horaInicio.split(':').map(Number);
            
            fechaInicioEvento = new Date(fechaBase);
            fechaInicioEvento.setHours(horas, minutos || 0, 0, 0);
          } else {
            continue; // Skip eventos sin fecha/hora definida
          }
        } catch (dateError) {
          logger.warn(`Error parseando fecha del evento ${eventoId}:`, dateError);
          continue;
        }
        
        // Verificar si el evento inicia en el rango de 3-5 minutos
        const tiempoRestante = fechaInicioEvento.getTime() - now.getTime();
        const esEnRango = tiempoRestante >= (3 * 60 * 1000) && tiempoRestante <= (5 * 60 * 1000);
        
        if (esEnRango) {
          logger.info(`⏰ Evento ${eventoData.nombre} iniciará en ${Math.round(tiempoRestante / 60000)} minutos`);
          
          const notificationSent = await this.notifyEventReminder({
            id: eventoId,
            titulo: eventoData.nombre,
            nombre: eventoData.nombre,
            ubicacion: eventoData.ubicacion
          });
          
          if (notificationSent) {
            eventosNotificados++;
          }
        }
      }
      
      if (eventosNotificados > 0) {
        logger.info(`✅ Procesados ${eventosNotificados} eventos para recordatorios`);
      } else {
        logger.debug('📭 No hay eventos próximos que requieran recordatorios');
      }
      
      return eventosNotificados;

    } catch (error) {
      logger.error('❌ Error verificando recordatorios automáticos:', error.message);
      return 0;
    }
  }

  /**
   * Notifica cambio de estado de justificación
   * @param {string} userId - ID del estudiante
   * @param {Object} justificacion - Datos de la justificación
   * @returns {Promise<boolean>}
   */
  async notifyJustificationStatus(userId, justificacion) {
    const title = justificacion.estado === 'aprobada' 
      ? '✅ Justificación Aprobada' 
      : '❌ Justificación Rechazada';
    
    const body = `Tu justificación para el evento ha sido ${justificacion.estado}`;
    
    const data = {
      type: 'justification_status',
      justificationId: justificacion.id,
      status: justificacion.estado
    };

    return await this.sendToUser(userId, title, body, data);
  }
}

// Instancia singleton
const pushService = new PushNotificationService();

module.exports = {
  pushService,
  PushNotificationService
};