// src/services/tiempoGracia.service.js
// Sistema avanzado de tiempo de gracia para eventos multi-día

const { getFirestore } = require('../config/firestore');
const logger = require('../config/logger');

class TiempoGraciaService {
  constructor() {
    this.timersActivos = new Map(); // Almacenar timers activos en memoria
    this.db = null; // Inicialización diferida
  }

  // Obtener instancia de Firestore de forma diferida
  _getDb() {
    if (!this.db) {
      this.db = getFirestore();
    }
    return this.db;
  }

  /**
   * Inicia tiempo de gracia por desconexión de internet
   * @param {string} estudianteId - ID del estudiante
   * @param {string} eventoId - ID del evento
   * @param {string} fecha - Fecha de la sesión
   * @param {number} sesionIndex - Índice de la sesión
   * @param {number} tiempoGracia - Tiempo en minutos (default: 5)
   */
  async iniciarTiempoGraciaDesconexion(estudianteId, eventoId, fecha, sesionIndex, tiempoGracia = 5) {
    try {
      const graciaId = `${estudianteId}_${eventoId}_${fecha}_${sesionIndex}_desconexion`;
      
      // Verificar si ya existe un tiempo de gracia activo
      if (this.timersActivos.has(graciaId)) {
        logger.warn(`⏰ Tiempo de gracia ya activo para: ${graciaId}`);
        return { ok: false, mensaje: 'Ya tienes un tiempo de gracia activo' };
      }

      // Crear registro en Firestore
      const tiempoGraciaData = {
        estudianteId,
        eventoId,
        fecha,
        sesionIndex,
        tipo: 'desconexion',
        estado: 'activo',
        tiempoLimite: tiempoGracia,
        fechaInicio: new Date(),
        fechaFin: new Date(Date.now() + tiempoGracia * 60 * 1000),
        observaciones: 'Tiempo de gracia por desconexión de internet',
        fechaCreacion: new Date()
      };

      const docRef = await this._getDb().collection('tiemposGracia').add(tiempoGraciaData);
      
      // Crear timer en memoria
      const timer = setTimeout(async () => {
        await this._procesarTiempoGraciaExpirado(graciaId, docRef.id, 'desconexion');
      }, tiempoGracia * 60 * 1000);

      this.timersActivos.set(graciaId, {
        timer,
        docId: docRef.id,
        tipo: 'desconexion',
        estudianteId,
        eventoId
      });

      logger.info(`⏰ Tiempo de gracia iniciado: ${tiempoGracia}min para ${estudianteId} (desconexión)`);

      return {
        ok: true,
        mensaje: `Tiempo de gracia iniciado: ${tiempoGracia} minutos`,
        graciaId: docRef.id,
        tiempoRestante: tiempoGracia * 60
      };

    } catch (error) {
      logger.error('❌ Error iniciando tiempo de gracia (desconexión):', error);
      throw error;
    }
  }

  /**
   * Inicia tiempo de gracia por salida del cerco geográfico
   */
  async iniciarTiempoGraciaGeofence(estudianteId, eventoId, fecha, sesionIndex, tiempoGracia = 3) {
    try {
      const graciaId = `${estudianteId}_${eventoId}_${fecha}_${sesionIndex}_geofence`;
      
      if (this.timersActivos.has(graciaId)) {
        logger.warn(`⏰ Tiempo de gracia geofence ya activo para: ${graciaId}`);
        return { ok: false, mensaje: 'Ya tienes tiempo de gracia por ubicación activo' };
      }

      const tiempoGraciaData = {
        estudianteId,
        eventoId,
        fecha,
        sesionIndex,
        tipo: 'geofence',
        estado: 'activo',
        tiempoLimite: tiempoGracia,
        fechaInicio: new Date(),
        fechaFin: new Date(Date.now() + tiempoGracia * 60 * 1000),
        observaciones: 'Tiempo de gracia por salida del área geográfica',
        fechaCreacion: new Date()
      };

      const docRef = await this._getDb().collection('tiemposGracia').add(tiempoGraciaData);
      
      const timer = setTimeout(async () => {
        await this._procesarTiempoGraciaExpirado(graciaId, docRef.id, 'geofence');
      }, tiempoGracia * 60 * 1000);

      this.timersActivos.set(graciaId, {
        timer,
        docId: docRef.id,
        tipo: 'geofence',
        estudianteId,
        eventoId
      });

      logger.info(`🌍 Tiempo de gracia geofence: ${tiempoGracia}min para ${estudianteId}`);

      return {
        ok: true,
        mensaje: `Regresa al área del evento. Tienes ${tiempoGracia} minutos`,
        graciaId: docRef.id,
        tiempoRestante: tiempoGracia * 60
      };

    } catch (error) {
      logger.error('❌ Error iniciando tiempo de gracia (geofence):', error);
      throw error;
    }
  }

  /**
   * Inicia tiempo de gracia por cierre de aplicación
   */
  async iniciarTiempoGraciaApp(estudianteId, eventoId, fecha, sesionIndex, tiempoGracia = 2) {
    try {
      const graciaId = `${estudianteId}_${eventoId}_${fecha}_${sesionIndex}_app`;
      
      if (this.timersActivos.has(graciaId)) {
        return { ok: false, mensaje: 'Tiempo de gracia por app ya activo' };
      }

      const tiempoGraciaData = {
        estudianteId,
        eventoId,
        fecha,
        sesionIndex,
        tipo: 'app_cerrada',
        estado: 'activo',
        tiempoLimite: tiempoGracia,
        fechaInicio: new Date(),
        fechaFin: new Date(Date.now() + tiempoGracia * 60 * 1000),
        observaciones: 'Tiempo de gracia por cierre accidental de aplicación',
        fechaCreacion: new Date()
      };

      const docRef = await this._getDb().collection('tiemposGracia').add(tiempoGraciaData);
      
      const timer = setTimeout(async () => {
        await this._procesarTiempoGraciaExpirado(graciaId, docRef.id, 'app_cerrada');
      }, tiempoGracia * 60 * 1000);

      this.timersActivos.set(graciaId, {
        timer,
        docId: docRef.id,
        tipo: 'app_cerrada',
        estudianteId,
        eventoId
      });

      logger.info(`📱 Tiempo de gracia app: ${tiempoGracia}min para ${estudianteId}`);

      return {
        ok: true,
        mensaje: `Tiempo de gracia por cierre de app: ${tiempoGracia} minutos`,
        graciaId: docRef.id,
        tiempoRestante: tiempoGracia * 60
      };

    } catch (error) {
      logger.error('❌ Error iniciando tiempo de gracia (app):', error);
      throw error;
    }
  }

  /**
   * Cancela tiempo de gracia cuando el estudiante se reconecta/regresa
   */
  async cancelarTiempoGracia(estudianteId, eventoId, fecha, sesionIndex, tipo) {
    try {
      const graciaId = `${estudianteId}_${eventoId}_${fecha}_${sesionIndex}_${tipo}`;
      
      if (!this.timersActivos.has(graciaId)) {
        return { ok: false, mensaje: 'No hay tiempo de gracia activo para cancelar' };
      }

      const graciaInfo = this.timersActivos.get(graciaId);
      
      // Cancelar timer
      clearTimeout(graciaInfo.timer);
      this.timersActivos.delete(graciaId);

      // Actualizar estado en Firestore
      await this._getDb().collection('tiemposGracia').doc(graciaInfo.docId).update({
        estado: 'cancelado',
        fechaCancelacion: new Date(),
        observaciones: `Tiempo de gracia cancelado - estudiante regresó`
      });

      logger.info(`✅ Tiempo de gracia cancelado: ${graciaId}`);

      return {
        ok: true,
        mensaje: 'Tiempo de gracia cancelado exitosamente',
        tipo: graciaInfo.tipo
      };

    } catch (error) {
      logger.error('❌ Error cancelando tiempo de gracia:', error);
      throw error;
    }
  }

  /**
   * Verifica si un estudiante tiene tiempo de gracia activo
   */
  async verificarTiempoGraciaActivo(estudianteId, eventoId, fecha, sesionIndex) {
    try {
      const tiposGracia = ['desconexion', 'geofence', 'app'];
      const graciaActiva = [];

      for (const tipo of tiposGracia) {
        const graciaId = `${estudianteId}_${eventoId}_${fecha}_${sesionIndex}_${tipo}`;
        
        if (this.timersActivos.has(graciaId)) {
          const info = this.timersActivos.get(graciaId);
          
          // Obtener info detallada de Firestore
          const graciaDoc = await this._getDb().collection('tiemposGracia').doc(info.docId).get();
          
          if (graciaDoc.exists && graciaDoc.data().estado === 'activo') {
            const data = graciaDoc.data();
            const tiempoRestante = Math.max(0, Math.floor((data.fechaFin.toDate() - new Date()) / 1000));
            
            graciaActiva.push({
              id: info.docId,
              tipo: data.tipo,
              tiempoRestante,
              mensaje: data.observaciones
            });
          }
        }
      }

      return {
        tieneGraciaActiva: graciaActiva.length > 0,
        graciasActivas: graciaActiva
      };

    } catch (error) {
      logger.error('❌ Error verificando tiempo de gracia:', error);
      throw error;
    }
  }

  /**
   * Procesa la expiración del tiempo de gracia
   * @private
   */
  async _procesarTiempoGraciaExpirado(graciaId, docId, tipo) {
    try {
      logger.warn(`⏰ TIEMPO DE GRACIA EXPIRADO: ${graciaId}`);

      // Obtener información del tiempo de gracia
      const graciaDoc = await this._getDb().collection('tiemposGracia').doc(docId).get();
      
      if (!graciaDoc.exists) {
        logger.error(`❌ Documento de tiempo de gracia no encontrado: ${docId}`);
        // Limpiar timer de memoria si el documento no existe
        if (this.timersActivos.has(graciaId)) {
          this.timersActivos.delete(graciaId);
        }
        return;
      }

      const graciaData = graciaDoc.data();

      // Validar datos antes de procesar
      if (!graciaData) {
        logger.error(`❌ Datos del documento vacíos: ${docId}`);
        this.timersActivos.delete(graciaId);
        return;
      }

      // Marcar como expirado en Firestore
      const observacionesActuales = graciaData.observaciones || '';
      await this._getDb().collection('tiemposGracia').doc(docId).update({
        estado: 'expirado',
        fechaExpiracion: new Date(),
        observaciones: `${observacionesActuales} - TIEMPO EXPIRADO`
      });

      // Marcar asistencia como "ausente" si corresponde
      await this._marcarAsistenciaAusente(graciaData, tipo);

      // Remover de timers activos
      this.timersActivos.delete(graciaId);

      // TODO: Enviar notificación push al estudiante
      // await this.notificacionService.enviarNotificacion(
      //   graciaData.estudianteId,
      //   'Tiempo de gracia agotado',
      //   `Tu tiempo de gracia por ${tipo} ha expirado. Has sido marcado como ausente.`
      // );

      logger.info(`❌ Estudiante ${graciaData.estudianteId} marcado como ausente tras expirar tiempo de gracia (${tipo})`);

    } catch (error) {
      logger.error('❌ Error procesando expiración de tiempo de gracia:', error);
      // Limpiar timer de memoria en caso de error
      if (this.timersActivos.has(graciaId)) {
        this.timersActivos.delete(graciaId);
      }
    }
  }

  /**
   * Marca la asistencia como ausente cuando expira el tiempo de gracia
   * @private
   */
  async _marcarAsistenciaAusente(graciaData, tipo) {
    try {
      const { estudianteId, eventoId, fecha, sesionIndex } = graciaData;

      // Buscar asistencia existente para esta sesión
      const asistenciaSnapshot = await this._getDb().collection('asistenciasMultiDia')
        .where('estudianteId', '==', estudianteId)
        .where('eventoId', '==', eventoId)
        .where('fecha', '==', fecha)
        .where('sesionIndex', '==', sesionIndex)
        .get();

      if (!asistenciaSnapshot.empty) {
        // Actualizar asistencia existente
        const asistenciaDoc = asistenciaSnapshot.docs[0];
        await asistenciaDoc.ref.update({
          estado: 'ausente',
          observaciones: `Marcado como ausente tras expirar tiempo de gracia (${tipo})`,
          fechaActualizacion: new Date()
        });

        logger.info(`✅ Asistencia actualizada a "ausente" para ${estudianteId}`);
      } else {
        // Crear nueva entrada de asistencia como ausente
        const nuevaAsistencia = {
          estudianteId,
          eventoId,
          fecha,
          sesionIndex,
          estado: 'ausente',
          observaciones: `Ausente tras expirar tiempo de gracia (${tipo})`,
          fechaRegistro: new Date(),
          fechaCreacion: new Date()
        };

        await this._getDb().collection('asistenciasMultiDia').add(nuevaAsistencia);
        logger.info(`➕ Nueva asistencia "ausente" creada para ${estudianteId}`);
      }

    } catch (error) {
      logger.error('❌ Error marcando asistencia como ausente:', error);
    }
  }

  /**
   * Obtener estadísticas de tiempos de gracia por evento
   */
  async obtenerEstadisticasTiempoGracia(eventoId) {
    try {
      const snapshot = await this._getDb().collection('tiemposGracia')
        .where('eventoId', '==', eventoId)
        .get();

      const estadisticas = {
        total: 0,
        porTipo: {},
        porEstado: {},
        estudiantesConGracia: new Set()
      };

      snapshot.forEach(doc => {
        const data = doc.data();
        estadisticas.total++;
        
        // Contar por tipo
        estadisticas.porTipo[data.tipo] = (estadisticas.porTipo[data.tipo] || 0) + 1;
        
        // Contar por estado
        estadisticas.porEstado[data.estado] = (estadisticas.porEstado[data.estado] || 0) + 1;
        
        // Estudiantes únicos
        estadisticas.estudiantesConGracia.add(data.estudianteId);
      });

      estadisticas.estudiantesConGracia = estadisticas.estudiantesConGracia.size;

      return estadisticas;

    } catch (error) {
      logger.error('❌ Error obteniendo estadísticas de tiempo de gracia:', error);
      throw error;
    }
  }

  /**
   * Limpiar timers expirados (para cron jobs)
   */
  async limpiarTimersExpirados() {
    try {
      const ahora = new Date();
      let limpiezasRealizadas = 0;

      // Obtener todos los tiempos de gracia expirados
      const snapshot = await this._getDb().collection('tiemposGracia')
        .where('estado', '==', 'activo')
        .where('fechaFin', '<=', ahora)
        .get();

      for (const doc of snapshot.docs) {
        try {
          const data = doc.data();
          
          // Validar datos necesarios
          if (!data.estudianteId || !data.eventoId || !data.fecha || data.sesionIndex === undefined || !data.tipo) {
            logger.warn(`⚠️ Documento con datos incompletos: ${doc.id}`, data);
            continue;
          }

          const graciaId = `${data.estudianteId}_${data.eventoId}_${data.fecha}_${data.sesionIndex}_${data.tipo}`;
          
          // Procesar expiración si aún está en memoria
          if (this.timersActivos.has(graciaId)) {
            await this._procesarTiempoGraciaExpirado(graciaId, doc.id, data.tipo);
            limpiezasRealizadas++;
          } else {
            // Solo marcar como expirado si no está en memoria
            const observacionesActuales = data.observaciones || '';
            await doc.ref.update({
              estado: 'expirado',
              fechaExpiracion: ahora,
              observaciones: `${observacionesActuales} - EXPIRADO POR LIMPIEZA`
            });
            limpiezasRealizadas++;
          }
        } catch (docError) {
          logger.error(`❌ Error procesando documento ${doc.id}:`, docError);
          // Continúar con el siguiente documento
          continue;
        }
      }

      if (limpiezasRealizadas > 0) {
        logger.info(`🧹 Limpieza completada: ${limpiezasRealizadas} tiempos de gracia expirados procesados`);
      }

      return { limpiezasRealizadas };

    } catch (error) {
      logger.error('❌ Error en limpieza de timers:', error);
      return { limpiezasRealizadas: 0, error: error.message };
    }
  }
}

// Singleton instance
const tiempoGraciaService = new TiempoGraciaService();

module.exports = tiempoGraciaService;