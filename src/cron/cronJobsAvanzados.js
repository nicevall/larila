// src/cron/cronJobsAvanzados.js
// Sistema de cron jobs avanzados para eventos multi-día

const cron = require('node-cron');
const logger = require('../config/logger');
const tiempoGraciaService = require('../services/tiempoGracia.service');
const notificacionesService = require('../services/notificacionesInteligentes.service');
const { getFirestore } = require('../config/firestore');

class CronJobsAvanzados {
  constructor() {
    this.db = null;
    this.jobs = new Map();
    this.isInitialized = false;
  }

  _getDb() {
    if (!this.db) {
      this.db = getFirestore();
    }
    return this.db;
  }

  /**
   * Inicializar todos los cron jobs
   */
  init() {
    if (this.isInitialized) {
      logger.warn('🕐 Cron jobs ya están inicializados');
      return;
    }

    try {
      this._configurarJobVerificarSesiones();
      this._configurarJobLimpiarTimers();
      this._configurarJobActualizarEstados();
      this._configurarJobGenerarReportes();
      this._configurarJobMantenimiento();

      this.isInitialized = true;
      logger.info('✅ Cron jobs avanzados inicializados correctamente');

    } catch (error) {
      logger.error('❌ Error inicializando cron jobs:', error);
    }
  }

  /**
   * Job cada minuto: verificar sesiones que deben iniciar/finalizar
   */
  _configurarJobVerificarSesiones() {
    const job = cron.schedule('* * * * *', async () => {
      try {
        const ahora = new Date();
        
        // Buscar eventos multi-día activos
        const eventosSnapshot = await this._getDb().collection('eventosMultiDia')
          .where('estado', '==', 'activo')
          .get();

        for (const eventoDoc of eventosSnapshot.docs) {
          const evento = eventoDoc.data();
          const eventoId = eventoDoc.id;

          // Procesar cada día del evento
          for (const horario of evento.horarios) {
            const fechaEvento = new Date(horario.fecha);
            const esHoyOFuturo = fechaEvento >= new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());

            if (!esHoyOFuturo) continue;

            // Verificar cada sesión
            for (let i = 0; i < horario.sesiones.length; i++) {
              const sesion = horario.sesiones[i];
              
              if (sesion.tipo === 'break') continue;

              const [horaInicio, minutoInicio] = sesion.horaInicio.split(':').map(Number);
              const [horaFin, minutoFin] = sesion.horaFin.split(':').map(Number);

              const inicioSesion = new Date(fechaEvento);
              inicioSesion.setHours(horaInicio, minutoInicio, 0, 0);

              const finSesion = new Date(fechaEvento);
              finSesion.setHours(horaFin, minutoFin, 0, 0);

              // Verificar si la sesión debe iniciar en 5 minutos
              const diferencia = inicioSesion.getTime() - ahora.getTime();
              if (diferencia > 0 && diferencia <= 5 * 60 * 1000) {
                await this._procesarInicioDeSesion(eventoId, horario.fecha, sesion, i);
              }

              // Verificar si la sesión acaba de finalizar
              const diferenciaFin = ahora.getTime() - finSesion.getTime();
              if (diferenciaFin >= 0 && diferenciaFin <= 60 * 1000) { // 1 minuto de tolerancia
                await this._procesarFinDeSesion(eventoId, horario.fecha, sesion, i, evento);
              }
            }
          }
        }

      } catch (error) {
        logger.error('❌ Error en job verificar sesiones:', error);
      }
    }, {
      scheduled: false
    });

    this.jobs.set('verificarSesiones', job);
    job.start();
    logger.info('🕐 Job "verificarSesiones" iniciado (cada minuto)');
  }

  /**
   * Job cada 30 segundos: verificar y limpiar timers expirados
   */
  _configurarJobLimpiarTimers() {
    const job = cron.schedule('*/30 * * * * *', async () => {
      try {
        // Limpiar timers de tiempo de gracia expirados
        await tiempoGraciaService.limpiarTimersExpirados();
        
        // Limpiar notificaciones expiradas
        await notificacionesService.limpiarNotificacionesExpiradas();

      } catch (error) {
        logger.error('❌ Error en job limpiar timers:', error);
      }
    }, {
      scheduled: false
    });

    this.jobs.set('limpiarTimers', job);
    job.start();
    logger.info('🧹 Job "limpiarTimers" iniciado (cada 30 segundos)');
  }

  /**
   * Job cada hora: actualizar estados de eventos
   */
  _configurarJobActualizarEstados() {
    const job = cron.schedule('0 * * * *', async () => {
      try {
        const ahora = new Date();

        // Actualizar eventos multi-día que han finalizado
        const eventosFinalizadosQuery = this._getDb().collection('eventosMultiDia')
          .where('estado', '==', 'activo')
          .where('fechaFin', '<', ahora);

        const eventosFinalizados = await eventosFinalizadosQuery.get();

        for (const eventoDoc of eventosFinalizados.docs) {
          await eventoDoc.ref.update({
            estado: 'finalizado',
            fechaActualizacion: ahora
          });

          logger.info(`📅 Evento multi-día finalizado automáticamente: ${eventoDoc.id}`);
        }

      } catch (error) {
        logger.error('❌ Error en job actualizar estados:', error);
      }
    }, {
      scheduled: false
    });

    this.jobs.set('actualizarEstados', job);
    job.start();
    logger.info('📊 Job "actualizarEstados" iniciado (cada hora)');
  }

  /**
   * Job diario: generar reportes automáticos
   */
  _configurarJobGenerarReportes() {
    const job = cron.schedule('0 2 * * *', async () => { // 2:00 AM todos los días
      try {
        const ayer = new Date();
        ayer.setDate(ayer.getDate() - 1);

        // Buscar eventos que tuvieron sesiones ayer
        const eventosConSesiones = await this._obtenerEventosConSesionesEnFecha(ayer);

        for (const eventoId of eventosConSesiones) {
          await this._generarReporteDiario(eventoId, ayer);
        }

        logger.info(`📋 Reportes diarios generados para ${eventosConSesiones.length} eventos`);

      } catch (error) {
        logger.error('❌ Error en job generar reportes:', error);
      }
    }, {
      scheduled: false
    });

    this.jobs.set('generarReportes', job);
    job.start();
    logger.info('📋 Job "generarReportes" iniciado (diario a las 2:00 AM)');
  }

  /**
   * Job semanal: mantenimiento general
   */
  _configurarJobMantenimiento() {
    const job = cron.schedule('0 3 * * 0', async () => { // Domingos a las 3:00 AM
      try {
        logger.info('🧹 Iniciando mantenimiento semanal...');

        // Limpiar registros antiguos (más de 3 meses)
        const fechaLimite = new Date();
        fechaLimite.setMonth(fechaLimite.getMonth() - 3);

        const colecciones = [
          'tiemposGracia',
          'notificacionesEnviadas',
          'promediosCalculados'
        ];

        let totalLimpiados = 0;

        for (const coleccion of colecciones) {
          const batch = this._getDb().batch();
          const antiguosSnapshot = await this._getDb().collection(coleccion)
            .where('fechaCreacion', '<', fechaLimite)
            .limit(500)
            .get();

          antiguosSnapshot.docs.forEach(doc => {
            batch.delete(doc.ref);
          });

          if (antiguosSnapshot.docs.length > 0) {
            await batch.commit();
            totalLimpiados += antiguosSnapshot.docs.length;
          }
        }

        logger.info(`✅ Mantenimiento completado: ${totalLimpiados} registros antiguos eliminados`);

      } catch (error) {
        logger.error('❌ Error en job mantenimiento:', error);
      }
    }, {
      scheduled: false
    });

    this.jobs.set('mantenimiento', job);
    job.start();
    logger.info('🧹 Job "mantenimiento" iniciado (semanal, domingos 3:00 AM)');
  }

  /**
   * Procesar inicio de sesión
   * @private
   */
  async _procesarInicioDeSesion(eventoId, fecha, sesion, sesionIndex) {
    try {
      logger.info(`🚀 Iniciando sesión: ${sesion.nombre} (${eventoId})`);

      // Obtener participantes del evento
      const participantes = await this._obtenerParticipantesEvento(eventoId);

      // Programar notificación de inicio
      await notificacionesService.programarNotificacionSesionIniciando(
        eventoId,
        fecha,
        sesion,
        sesionIndex,
        participantes
      );

      // Actualizar estado del evento
      await this._getDb().collection('eventosMultiDia').doc(eventoId).update({
        'sesionActiva.fecha': fecha,
        'sesionActiva.sesionIndex': sesionIndex,
        'sesionActiva.nombre': sesion.nombre,
        'sesionActiva.estado': 'activo_sesion',
        'sesionActiva.horaInicio': sesion.horaInicio,
        'sesionActiva.horaFin': sesion.horaFin,
        fechaActualizacion: new Date()
      });

    } catch (error) {
      logger.error('❌ Error procesando inicio de sesión:', error);
    }
  }

  /**
   * Procesar fin de sesión
   * @private
   */
  async _procesarFinDeSesion(eventoId, fecha, sesion, sesionIndex, evento) {
    try {
      logger.info(`⏹️ Finalizando sesión: ${sesion.nombre} (${eventoId})`);

      // Obtener participantes
      const participantes = await this._obtenerParticipantesEvento(eventoId);

      // Buscar próxima sesión
      const proximaSesion = this._obtenerProximaSesion(evento, fecha, sesionIndex);

      // Enviar notificación de finalización
      await notificacionesService.notificarFinalizacionSesion(
        eventoId,
        fecha,
        sesion,
        proximaSesion,
        participantes
      );

      // Actualizar estadísticas del día
      const updatePath = `estadisticasPorDia.${fecha}.sesionesCompletadas`;
      await this._getDb().collection('eventosMultiDia').doc(eventoId).update({
        [updatePath]: this._getDb().FieldValue.increment(1),
        'sesionActiva': null,
        fechaActualizacion: new Date()
      });

    } catch (error) {
      logger.error('❌ Error procesando fin de sesión:', error);
    }
  }

  /**
   * Obtener participantes de un evento
   * @private
   */
  async _obtenerParticipantesEvento(eventoId) {
    try {
      const asistenciasSnapshot = await this._getDb().collection('asistenciasMultiDia')
        .where('eventoId', '==', eventoId)
        .get();

      const participantes = new Set();
      asistenciasSnapshot.docs.forEach(doc => {
        participantes.add(doc.data().estudianteId);
      });

      return Array.from(participantes);

    } catch (error) {
      logger.error('❌ Error obteniendo participantes:', error);
      return [];
    }
  }

  /**
   * Obtener próxima sesión
   * @private
   */
  _obtenerProximaSesion(evento, fechaActual, sesionActualIndex) {
    // Buscar en el mismo día
    const horarioActual = evento.horarios.find(h => h.fecha === fechaActual);
    
    if (horarioActual && sesionActualIndex + 1 < horarioActual.sesiones.length) {
      const proximaSesion = horarioActual.sesiones[sesionActualIndex + 1];
      if (proximaSesion.tipo !== 'break') {
        return proximaSesion;
      }
      
      // Si la próxima es break, buscar la siguiente
      if (sesionActualIndex + 2 < horarioActual.sesiones.length) {
        return horarioActual.sesiones[sesionActualIndex + 2];
      }
    }

    // Buscar en días siguientes
    const fechaActualObj = new Date(fechaActual);
    for (const horario of evento.horarios) {
      const fechaHorario = new Date(horario.fecha);
      if (fechaHorario > fechaActualObj) {
        const primeraSesionNoBreak = horario.sesiones.find(s => s.tipo !== 'break');
        if (primeraSesionNoBreak) {
          return {
            ...primeraSesionNoBreak,
            fecha: horario.fecha
          };
        }
      }
    }

    return null;
  }

  /**
   * Obtener eventos con sesiones en una fecha específica
   * @private
   */
  async _obtenerEventosConSesionesEnFecha(fecha) {
    const fechaStr = fecha.toISOString().split('T')[0];
    
    const eventosSnapshot = await this._getDb().collection('eventosMultiDia')
      .where('estado', 'in', ['activo', 'finalizado'])
      .get();

    const eventosConSesiones = [];

    eventosSnapshot.docs.forEach(doc => {
      const evento = doc.data();
      const tieneSesionesEnFecha = evento.horarios?.some(h => h.fecha === fechaStr);
      
      if (tieneSesionesEnFecha) {
        eventosConSesiones.push(doc.id);
      }
    });

    return eventosConSesiones;
  }

  /**
   * Generar reporte diario para un evento
   * @private
   */
  async _generarReporteDiario(eventoId, fecha) {
    try {
      const fechaStr = fecha.toISOString().split('T')[0];
      
      // Obtener asistencias del día
      const asistenciasSnapshot = await this._getDb().collection('asistenciasMultiDia')
        .where('eventoId', '==', eventoId)
        .where('fecha', '==', fechaStr)
        .get();

      const resumenPorEstado = {};
      const estudiantesUnicos = new Set();

      asistenciasSnapshot.docs.forEach(doc => {
        const data = doc.data();
        resumenPorEstado[data.estado] = (resumenPorEstado[data.estado] || 0) + 1;
        estudiantesUnicos.add(data.estudianteId);
      });

      const reporteDiario = {
        eventoId,
        fecha: fechaStr,
        totalRegistros: asistenciasSnapshot.docs.length,
        estudiantesUnicos: estudiantesUnicos.size,
        resumenPorEstado,
        fechaGeneracion: new Date()
      };

      await this._getDb().collection('reportesDiarios').add(reporteDiario);
      
      logger.info(`📊 Reporte diario generado: ${eventoId} (${fechaStr})`);

    } catch (error) {
      logger.error('❌ Error generando reporte diario:', error);
    }
  }

  /**
   * Detener todos los cron jobs
   */
  stop() {
    this.jobs.forEach((job, nombre) => {
      job.stop();
      logger.info(`⏹️ Job "${nombre}" detenido`);
    });

    this.jobs.clear();
    this.isInitialized = false;
    logger.info('🔴 Todos los cron jobs detenidos');
  }

  /**
   * Obtener estado de los cron jobs
   */
  getEstado() {
    const estado = {};
    
    this.jobs.forEach((job, nombre) => {
      estado[nombre] = {
        corriendo: job.running || false,
        programado: job.scheduled || false
      };
    });

    return {
      inicializado: this.isInitialized,
      totalJobs: this.jobs.size,
      jobs: estado
    };
  }
}

// Singleton instance
const cronJobsAvanzados = new CronJobsAvanzados();

module.exports = cronJobsAvanzados;