// src/cron/eventReminder.cron.js
// Cron job para enviar recordatorios 5 minutos antes de eventos

const cron = require('node-cron');
const { pushService } = require('../services/push.service');
const logger = require('../config/logger');

/**
 * 🕐 Cron job que se ejecuta cada minuto para verificar eventos próximos
 * y enviar recordatorios 5 minutos antes SOLO a estudiantes pre-registrados
 */
function initEventReminderCron() {
  // Ejecutar cada minuto: '* * * * *'
  // Para testing puedes usar cada 30 segundos: '*/30 * * * * *'
  cron.schedule('* * * * *', async () => {
    try {
      logger.debug('🔍 Verificando eventos para recordatorios...');
      
      const eventosNotificados = await pushService.checkAndSendEventReminders();
      
      if (eventosNotificados > 0) {
        logger.info(`⏰ Cron: Enviados recordatorios para ${eventosNotificados} eventos`);
      }
      
    } catch (error) {
      logger.error('❌ Error en cron de recordatorios:', error.message);
    }
  }, {
    scheduled: true,
    timezone: "America/Bogota" // Ajusta según tu zona horaria
  });

  logger.info('⏰ Cron job de recordatorios de eventos iniciado (cada minuto)');
}

/**
 * 🧪 Función para probar recordatorios manualmente
 * Útil para testing y debugging
 */
async function testEventReminders() {
  try {
    logger.info('🧪 Ejecutando prueba manual de recordatorios...');
    const eventosNotificados = await pushService.checkAndSendEventReminders();
    logger.info(`🧪 Prueba completada: ${eventosNotificados} eventos procesados`);
    return eventosNotificados;
  } catch (error) {
    logger.error('❌ Error en prueba de recordatorios:', error.message);
    return 0;
  }
}

module.exports = {
  initEventReminderCron,
  testEventReminders
};