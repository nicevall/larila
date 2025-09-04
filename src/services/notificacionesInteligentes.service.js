// src/services/notificacionesInteligentes.service.js
// Sistema avanzado de notificaciones push inteligentes con temporizadores

const { getFirestore } = require('../config/firestore');
const logger = require('../config/logger');

class NotificacionesInteligenteService {
  constructor() {
    this.db = null;
    this.timersNotificaciones = new Map();
    this.configuracionesEvento = new Map();
  }

  _getDb() {
    if (!this.db) {
      this.db = getFirestore();
    }
    return this.db;
  }

  /**
   * Configurar notificaciones para un evento multi-día
   */
  async configurarNotificacionesEvento(eventoId, configuracion) {
    try {
      const configDefault = {
        sesionIniciando: {
          habilitado: true,
          anticipacion: 5, // minutos antes
          mensaje: "La sesión '{sesionNombre}' iniciará en {minutos} minutos"
        },
        fuereDelCerco: {
          habilitado: true,
          mensaje: "Regresa al área del evento. Tienes {minutos} minutos restantes",
          frecuencia: 60 // segundos entre notificaciones
        },
        desconexionDetectada: {
          habilitado: true,
          mensaje: "Se detectó desconexión. Reconéctate en {minutos} minutos",
          frecuencia: 30
        },
        tiempoGraciaAgotado: {
          habilitado: true,
          mensaje: "Tiempo de gracia agotado. Has sido marcado como ausente"
        },
        sesionTerminada: {
          habilitado: true,
          mensaje: "Sesión '{sesionNombre}' finalizada. Próxima sesión: {proximaSesion} a las {proximaHora}"
        },
        eventoPausado: {
          habilitado: true,
          mensaje: "Evento pausado hasta {fechaReactivacion} a las {horaReactivacion}"
        }
      };

      // Combinar configuración por defecto con la proporcionada
      const configFinal = { ...configDefault, ...configuracion };

      // Guardar configuración en memoria y Firestore
      this.configuracionesEvento.set(eventoId, configFinal);

      await this._getDb().collection('configNotificaciones').doc(eventoId).set({
        configuracion: configFinal,
        fechaCreacion: new Date(),
        fechaActualizacion: new Date()
      });

      logger.info(`🔔 Configuración de notificaciones guardada para evento: ${eventoId}`);

      return {
        ok: true,
        mensaje: 'Configuración de notificaciones actualizada',
        configuracion: configFinal
      };

    } catch (error) {
      logger.error('❌ Error configurando notificaciones:', error);
      throw error;
    }
  }

  /**
   * Programar notificación de sesión iniciando
   */
  async programarNotificacionSesionIniciando(eventoId, fecha, sesion, sesionIndex, participantes = []) {
    try {
      const config = await this._obtenerConfiguracion(eventoId);
      
      if (!config.sesionIniciando.habilitado) {
        return { ok: false, mensaje: 'Notificaciones de inicio de sesión deshabilitadas' };
      }

      const fechaSesion = new Date(fecha);
      const [hora, minuto] = sesion.horaInicio.split(':').map(Number);
      fechaSesion.setHours(hora, minuto, 0, 0);

      const tiempoNotificacion = new Date(fechaSesion.getTime() - config.sesionIniciando.anticipacion * 60 * 1000);
      const ahora = new Date();

      if (tiempoNotificacion <= ahora) {
        logger.warn(`⚠️ Tiempo de notificación ya pasó para sesión: ${sesion.nombre}`);
        return { ok: false, mensaje: 'La hora de notificación ya pasó' };
      }

      const notificacionId = `sesion_iniciando_${eventoId}_${fecha}_${sesionIndex}`;
      const delay = tiempoNotificacion.getTime() - ahora.getTime();

      const timer = setTimeout(async () => {
        const mensaje = config.sesionIniciando.mensaje
          .replace('{sesionNombre}', sesion.nombre)
          .replace('{minutos}', config.sesionIniciando.anticipacion);

        await this._enviarNotificacionGrupo(participantes, {
          titulo: 'Sesión por iniciar',
          mensaje,
          datos: {
            tipo: 'sesion_iniciando',
            eventoId,
            fecha,
            sesionIndex,
            sesionNombre: sesion.nombre
          }
        });

        this.timersNotificaciones.delete(notificacionId);
      }, delay);

      this.timersNotificaciones.set(notificacionId, {
        timer,
        tipo: 'sesion_iniciando',
        eventoId,
        fecha,
        sesionIndex,
        programadoPara: tiempoNotificacion
      });

      logger.info(`📅 Notificación programada: ${sesion.nombre} para ${tiempoNotificacion.toISOString()}`);

      return {
        ok: true,
        mensaje: 'Notificación de sesión programada',
        programadaPara: tiempoNotificacion,
        participantes: participantes.length
      };

    } catch (error) {
      logger.error('❌ Error programando notificación de sesión:', error);
      throw error;
    }
  }

  /**
   * Iniciar notificaciones de tiempo de gracia con temporizador
   */
  async iniciarNotificacionesTiempoGracia(estudianteId, eventoId, fecha, sesionIndex, tipo, tiempoGraciaMinutos) {
    try {
      const config = await this._obtenerConfiguracion(eventoId);
      const configTipo = config[tipo === 'geofence' ? 'fuereDelCerco' : 'desconexionDetectada'];
      
      if (!configTipo?.habilitado) {
        return { ok: false, mensaje: `Notificaciones de ${tipo} deshabilitadas` };
      }

      const notificacionId = `tiempo_gracia_${tipo}_${estudianteId}_${eventoId}_${fecha}_${sesionIndex}`;
      
      // Cancelar notificaciones anteriores del mismo tipo si existen
      if (this.timersNotificaciones.has(notificacionId)) {
        this.cancelarNotificacionesTiempoGracia(notificacionId);
      }

      const tiempoGraciaMs = tiempoGraciaMinutos * 60 * 1000;
      const frecuenciaMs = configTipo.frecuencia * 1000;
      const totalNotificaciones = Math.floor(tiempoGraciaMs / frecuenciaMs);

      const timers = [];
      const fechaInicio = new Date();

      for (let i = 1; i <= totalNotificaciones; i++) {
        const delay = i * frecuenciaMs;
        const tiempoRestanteMinutos = Math.ceil((tiempoGraciaMs - delay) / (60 * 1000));

        if (tiempoRestanteMinutos <= 0) break;

        const timer = setTimeout(async () => {
          const mensaje = configTipo.mensaje.replace('{minutos}', tiempoRestanteMinutos);

          await this._enviarNotificacionIndividual(estudianteId, {
            titulo: `Tiempo de gracia - ${tipo}`,
            mensaje,
            datos: {
              tipo: `tiempo_gracia_${tipo}`,
              eventoId,
              fecha,
              sesionIndex,
              tiempoRestante: tiempoRestanteMinutos
            }
          });
        }, delay);

        timers.push(timer);
      }

      // Timer final para notificación de expiración
      const timerFinal = setTimeout(async () => {
        const configExpiracion = config.tiempoGraciaAgotado;
        if (configExpiracion.habilitado) {
          await this._enviarNotificacionIndividual(estudianteId, {
            titulo: 'Tiempo de gracia agotado',
            mensaje: configExpiracion.mensaje,
            datos: {
              tipo: 'tiempo_gracia_expirado',
              eventoId,
              fecha,
              sesionIndex,
              tipoGracia: tipo
            }
          });
        }

        this.timersNotificaciones.delete(notificacionId);
      }, tiempoGraciaMs);

      timers.push(timerFinal);

      this.timersNotificaciones.set(notificacionId, {
        timers,
        tipo: `tiempo_gracia_${tipo}`,
        estudianteId,
        eventoId,
        fecha,
        sesionIndex,
        fechaInicio,
        tiempoGraciaMinutos
      });

      logger.info(`⏰ Notificaciones de tiempo de gracia iniciadas: ${tipo} para ${estudianteId} (${totalNotificaciones + 1} notificaciones)`);

      return {
        ok: true,
        mensaje: `Notificaciones de tiempo de gracia (${tipo}) iniciadas`,
        totalNotificaciones: totalNotificaciones + 1,
        frecuencia: frecuenciaMs / 1000
      };

    } catch (error) {
      logger.error('❌ Error iniciando notificaciones de tiempo de gracia:', error);
      throw error;
    }
  }

  /**
   * Cancelar notificaciones de tiempo de gracia
   */
  cancelarNotificacionesTiempoGracia(notificacionId) {
    if (this.timersNotificaciones.has(notificacionId)) {
      const notifInfo = this.timersNotificaciones.get(notificacionId);
      
      if (notifInfo.timers) {
        notifInfo.timers.forEach(timer => clearTimeout(timer));
      } else if (notifInfo.timer) {
        clearTimeout(notifInfo.timer);
      }

      this.timersNotificaciones.delete(notificacionId);
      
      logger.info(`❌ Notificaciones de tiempo de gracia canceladas: ${notificacionId}`);
      
      return {
        ok: true,
        mensaje: 'Notificaciones de tiempo de gracia canceladas'
      };
    }

    return {
      ok: false,
      mensaje: 'No hay notificaciones activas para cancelar'
    };
  }

  /**
   * Notificar finalización de sesión
   */
  async notificarFinalizacionSesion(eventoId, fecha, sesionActual, proximaSesion, participantes = []) {
    try {
      const config = await this._obtenerConfiguracion(eventoId);
      
      if (!config.sesionTerminada.habilitado) {
        return { ok: false, mensaje: 'Notificaciones de finalización deshabilitadas' };
      }

      let mensaje = config.sesionTerminada.mensaje.replace('{sesionNombre}', sesionActual.nombre);

      if (proximaSesion) {
        mensaje = mensaje
          .replace('{proximaSesion}', proximaSesion.nombre)
          .replace('{proximaHora}', proximaSesion.horaInicio);
      } else {
        mensaje = config.sesionTerminada.mensaje
          .replace('. Próxima sesión: {proximaSesion} a las {proximaHora}', '. No hay más sesiones programadas para hoy.');
      }

      await this._enviarNotificacionGrupo(participantes, {
        titulo: 'Sesión finalizada',
        mensaje,
        datos: {
          tipo: 'sesion_finalizada',
          eventoId,
          fecha,
          sesionFinalizada: sesionActual.nombre,
          proximaSesion: proximaSesion?.nombre || null
        }
      });

      logger.info(`✅ Notificación de finalización enviada: ${sesionActual.nombre}`);

      return {
        ok: true,
        mensaje: 'Notificación de finalización enviada',
        participantes: participantes.length
      };

    } catch (error) {
      logger.error('❌ Error enviando notificación de finalización:', error);
      throw error;
    }
  }

  /**
   * Obtener configuración de notificaciones para un evento
   * @private
   */
  async _obtenerConfiguracion(eventoId) {
    if (this.configuracionesEvento.has(eventoId)) {
      return this.configuracionesEvento.get(eventoId);
    }

    try {
      const configDoc = await this._getDb().collection('configNotificaciones').doc(eventoId).get();
      
      if (configDoc.exists) {
        const config = configDoc.data().configuracion;
        this.configuracionesEvento.set(eventoId, config);
        return config;
      }

      // Configuración por defecto si no existe
      const configDefault = {
        sesionIniciando: { habilitado: true, anticipacion: 5, mensaje: "La sesión '{sesionNombre}' iniciará en {minutos} minutos" },
        fuereDelCerco: { habilitado: true, mensaje: "Regresa al área del evento. Tienes {minutos} minutos restantes", frecuencia: 60 },
        desconexionDetectada: { habilitado: true, mensaje: "Se detectó desconexión. Reconéctate en {minutos} minutos", frecuencia: 30 },
        tiempoGraciaAgotado: { habilitado: true, mensaje: "Tiempo de gracia agotado. Has sido marcado como ausente" },
        sesionTerminada: { habilitado: true, mensaje: "Sesión '{sesionNombre}' finalizada. Próxima sesión: {proximaSesion} a las {proximaHora}" },
        eventoPausado: { habilitado: true, mensaje: "Evento pausado hasta {fechaReactivacion} a las {horaReactivacion}" }
      };

      await this.configurarNotificacionesEvento(eventoId, configDefault);
      return configDefault;

    } catch (error) {
      logger.error('❌ Error obteniendo configuración de notificaciones:', error);
      throw error;
    }
  }

  /**
   * Enviar notificación a un grupo de usuarios
   * @private
   */
  async _enviarNotificacionGrupo(participantes, notificacion) {
    // TODO: Implementar envío real de notificaciones push
    // Por ahora solo guardamos en Firestore para registro
    try {
      const notificacionData = {
        tipo: 'grupo',
        participantes: participantes,
        titulo: notificacion.titulo,
        mensaje: notificacion.mensaje,
        datos: notificacion.datos,
        fechaEnvio: new Date(),
        estado: 'enviada'
      };

      await this._getDb().collection('notificacionesEnviadas').add(notificacionData);
      
      logger.info(`📤 Notificación grupal enviada: ${notificacion.titulo} (${participantes.length} destinatarios)`);

      // Simular envío real (reemplazar con Firebase Admin SDK)
      participantes.forEach(participanteId => {
        logger.info(`📱 Push enviada a ${participanteId}: ${notificacion.mensaje}`);
      });

    } catch (error) {
      logger.error('❌ Error enviando notificación grupal:', error);
    }
  }

  /**
   * Enviar notificación a un usuario individual
   * @private
   */
  async _enviarNotificacionIndividual(estudianteId, notificacion) {
    try {
      const notificacionData = {
        tipo: 'individual',
        estudianteId,
        titulo: notificacion.titulo,
        mensaje: notificacion.mensaje,
        datos: notificacion.datos,
        fechaEnvio: new Date(),
        estado: 'enviada'
      };

      await this._getDb().collection('notificacionesEnviadas').add(notificacionData);
      
      logger.info(`📤 Notificación individual enviada: ${notificacion.titulo} → ${estudianteId}`);

      // Simular envío real (reemplazar con Firebase Admin SDK)
      logger.info(`📱 Push individual a ${estudianteId}: ${notificacion.mensaje}`);

    } catch (error) {
      logger.error('❌ Error enviando notificación individual:', error);
    }
  }

  /**
   * Obtener estadísticas de notificaciones por evento
   */
  async obtenerEstadisticasNotificaciones(eventoId, desde = null, hasta = null) {
    try {
      let query = this._getDb().collection('notificacionesEnviadas');
      
      if (eventoId) {
        query = query.where('datos.eventoId', '==', eventoId);
      }

      if (desde) {
        query = query.where('fechaEnvio', '>=', new Date(desde));
      }

      if (hasta) {
        query = query.where('fechaEnvio', '<=', new Date(hasta));
      }

      const snapshot = await query.get();

      const estadisticas = {
        total: 0,
        porTipo: {},
        porEstado: {},
        individual: 0,
        grupal: 0,
        totalDestinatarios: 0
      };

      snapshot.forEach(doc => {
        const data = doc.data();
        estadisticas.total++;
        
        estadisticas.porTipo[data.datos?.tipo || 'desconocido'] = 
          (estadisticas.porTipo[data.datos?.tipo || 'desconocido'] || 0) + 1;
        
        estadisticas.porEstado[data.estado] = 
          (estadisticas.porEstado[data.estado] || 0) + 1;
        
        if (data.tipo === 'individual') {
          estadisticas.individual++;
          estadisticas.totalDestinatarios++;
        } else if (data.tipo === 'grupo') {
          estadisticas.grupal++;
          estadisticas.totalDestinatarios += data.participantes?.length || 0;
        }
      });

      return estadisticas;

    } catch (error) {
      logger.error('❌ Error obteniendo estadísticas de notificaciones:', error);
      throw error;
    }
  }

  /**
   * Limpiar timers expirados y notificaciones antiguas
   */
  async limpiarNotificacionesExpiradas() {
    try {
      let limpiados = 0;
      const ahora = new Date();

      // Limpiar timers en memoria que ya no son necesarios
      for (const [notifId, info] of this.timersNotificaciones.entries()) {
        if (info.fechaInicio && (ahora - info.fechaInicio) > 24 * 60 * 60 * 1000) { // 24 horas
          this.cancelarNotificacionesTiempoGracia(notifId);
          limpiados++;
        }
      }

      // Limpiar notificaciones muy antiguas de Firestore (más de 30 días)
      const fechaLimite = new Date(ahora.getTime() - 30 * 24 * 60 * 60 * 1000);
      const antiguasSnapshot = await this._getDb().collection('notificacionesEnviadas')
        .where('fechaEnvio', '<', fechaLimite)
        .limit(100) // Procesar en lotes
        .get();

      const batch = this._getDb().batch();
      antiguasSnapshot.docs.forEach(doc => {
        batch.delete(doc.ref);
        limpiados++;
      });

      if (antiguasSnapshot.docs.length > 0) {
        await batch.commit();
      }

      logger.info(`🧹 Limpieza de notificaciones completada: ${limpiados} elementos procesados`);

      return { limpiados };

    } catch (error) {
      logger.error('❌ Error en limpieza de notificaciones:', error);
      throw error;
    }
  }
}

// Singleton instance
const notificacionesInteligenteService = new NotificacionesInteligenteService();

module.exports = notificacionesInteligenteService;