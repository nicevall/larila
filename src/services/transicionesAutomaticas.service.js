// src/services/transicionesAutomaticas.service.js
// Sistema de transiciones automáticas para eventos multi-día

const { getFirestore } = require('../config/firestore');
const logger = require('../config/logger');
const cronJobsAvanzados = require('../cron/cronJobsAvanzados');

class TransicionesAutomaticasService {
  constructor() {
    this.db = null;
    this.eventosEnTransicion = new Map();
  }

  _getDb() {
    if (!this.db) {
      this.db = getFirestore();
    }
    return this.db;
  }

  /**
   * Inicializar sistema de transiciones automáticas
   */
  async inicializar() {
    try {
      // Inicializar cron jobs
      cronJobsAvanzados.init();

      // Inicializar verificación de eventos finalizados cada 15 minutos
      this._inicializarVerificacionEventosFinalizados();

      // Restaurar eventos en transición desde la base de datos
      await this._restaurarEventosEnTransicion();

      logger.info('✅ Sistema de transiciones automáticas inicializado');

    } catch (error) {
      logger.error('❌ Error inicializando transiciones automáticas:', error);
      throw error;
    }
  }

  /**
   * Inicializar verificación periódica de eventos que deben finalizar
   * @private
   */
  _inicializarVerificacionEventosFinalizados() {
    const { verificarEventosFinalizados } = require('../controllers/evento.controller');
    
    // Ejecutar cada 15 minutos
    setInterval(async () => {
      try {
        await verificarEventosFinalizados();
      } catch (error) {
        logger.error('❌ Error en verificación periódica de eventos finalizados:', error);
      }
    }, 15 * 60 * 1000); // 15 minutos en milisegundos

    logger.info('🕐 Verificación automática de eventos finalizados configurada (cada 15 minutos)');
  }

  /**
   * Configurar transiciones automáticas para un evento multi-día
   */
  async configurarTransicionesEvento(eventoId, configuracion = {}) {
    try {
      const configDefault = {
        transicionesHabilitadas: true,
        pausaAutomaticaEntreSessiones: {
          habilitado: true,
          duracionMinutos: 15
        },
        pausaAutomaticaEntreDias: {
          habilitado: true,
          horaReactivacion: '08:00'
        },
        notificacionesTransicion: {
          habilitado: true,
          anticipacionMinutos: 5
        },
        cambioEstadoAutomatico: {
          habilitado: true,
          finalizarEventoAlCompletar: true
        }
      };

      const configFinal = { ...configDefault, ...configuracion };

      // Guardar configuración
      await this._getDb().collection('configTransiciones').doc(eventoId).set({
        configuracion: configFinal,
        fechaCreacion: new Date(),
        fechaActualizacion: new Date()
      });

      this.eventosEnTransicion.set(eventoId, {
        configuracion: configFinal,
        estadoActual: 'inactivo',
        ultimaTransicion: null
      });

      logger.info(`🔄 Transiciones configuradas para evento: ${eventoId}`);

      return {
        ok: true,
        mensaje: 'Transiciones configuradas exitosamente',
        configuracion: configFinal
      };

    } catch (error) {
      logger.error('❌ Error configurando transiciones:', error);
      throw error;
    }
  }

  /**
   * Ejecutar transición automática de estado
   */
  async ejecutarTransicionEstado(eventoId, nuevoEstado, contexto = {}) {
    try {
      const eventoInfo = this.eventosEnTransicion.get(eventoId);
      
      if (!eventoInfo || !eventoInfo.configuracion.transicionesHabilitadas) {
        logger.warn(`⚠️ Transiciones no habilitadas para evento: ${eventoId}`);
        return { ok: false, mensaje: 'Transiciones no habilitadas' };
      }

      const estadoAnterior = eventoInfo.estadoActual;

      // Validar transición permitida
      if (!this._esTransicionValida(estadoAnterior, nuevoEstado)) {
        return {
          ok: false,
          mensaje: `Transición no válida: ${estadoAnterior} → ${nuevoEstado}`
        };
      }

      // Ejecutar lógica específica de la transición
      const resultado = await this._procesarTransicion(eventoId, estadoAnterior, nuevoEstado, contexto);

      if (resultado.ok) {
        // Actualizar estado en memoria y base de datos
        eventoInfo.estadoActual = nuevoEstado;
        eventoInfo.ultimaTransicion = {
          desde: estadoAnterior,
          hacia: nuevoEstado,
          fecha: new Date(),
          contexto
        };

        await this._actualizarEstadoEvento(eventoId, nuevoEstado, contexto);

        logger.info(`🔄 Transición ejecutada: ${eventoId} (${estadoAnterior} → ${nuevoEstado})`);
      }

      return resultado;

    } catch (error) {
      logger.error('❌ Error ejecutando transición:', error);
      throw error;
    }
  }

  /**
   * Procesar pausa automática entre sesiones
   */
  async procesarPausaEntreSesiones(eventoId, sesionActual, proximaSesion) {
    try {
      const eventoInfo = this.eventosEnTransicion.get(eventoId);
      const config = eventoInfo?.configuracion?.pausaAutomaticaEntreSessiones;

      if (!config?.habilitado) {
        return { ok: false, mensaje: 'Pausa automática no habilitada' };
      }

      const contexto = {
        sesionFinalizada: sesionActual,
        proximaSesion,
        duracionPausa: config.duracionMinutos
      };

      // Ejecutar transición a pausa
      const resultado = await this.ejecutarTransicionEstado(eventoId, 'pausa_intersesion', contexto);

      if (resultado.ok && proximaSesion) {
        // Programar reactivación automática
        const tiempoReactivacion = this._calcularTiempoReactivacion(proximaSesion);
        await this._programarReactivacionAutomatica(eventoId, tiempoReactivacion, 'activo_sesion');
      }

      return resultado;

    } catch (error) {
      logger.error('❌ Error procesando pausa entre sesiones:', error);
      throw error;
    }
  }

  /**
   * Procesar pausa automática entre días
   */
  async procesarPausaEntreDias(eventoId, diaFinalizado, proximoDia) {
    try {
      const eventoInfo = this.eventosEnTransicion.get(eventoId);
      const config = eventoInfo?.configuracion?.pausaAutomaticaEntreDias;

      if (!config?.habilitado) {
        return { ok: false, mensaje: 'Pausa entre días no habilitada' };
      }

      const contexto = {
        diaFinalizado,
        proximoDia,
        horaReactivacion: config.horaReactivacion
      };

      // Ejecutar transición a pausa inter-día
      const resultado = await this.ejecutarTransicionEstado(eventoId, 'pausa_interdia', contexto);

      if (resultado.ok && proximoDia) {
        // Programar reactivación para el próximo día
        const tiempoReactivacion = this._calcularTiempoReactivacionProximoDia(proximoDia.fecha, config.horaReactivacion);
        await this._programarReactivacionAutomatica(eventoId, tiempoReactivacion, 'activo_sesion');
      }

      return resultado;

    } catch (error) {
      logger.error('❌ Error procesando pausa entre días:', error);
      throw error;
    }
  }

  /**
   * Procesar transición específica
   * @private
   */
  async _procesarTransicion(eventoId, estadoAnterior, nuevoEstado, contexto) {
    try {
      switch (nuevoEstado) {
        case 'activo_sesion':
          return await this._procesarInicioSesion(eventoId, contexto);
        
        case 'pausa_intersesion':
          return await this._procesarPausaIntersesion(eventoId, contexto);
        
        case 'pausa_interdia':
          return await this._procesarPausaInterdia(eventoId, contexto);
        
        case 'finalizado_dia':
          return await this._procesarFinalizacionDia(eventoId, contexto);
        
        case 'finalizado_completo':
          return await this._procesarFinalizacionCompleta(eventoId, contexto);
        
        default:
          return {
            ok: true,
            mensaje: `Estado actualizado a: ${nuevoEstado}`
          };
      }

    } catch (error) {
      logger.error('❌ Error procesando transición específica:', error);
      return {
        ok: false,
        mensaje: 'Error procesando transición',
        error: error.message
      };
    }
  }

  /**
   * Procesar inicio de sesión
   * @private
   */
  async _procesarInicioSesion(eventoId, contexto) {
    // Lógica específica para inicio de sesión
    logger.info(`🚀 Iniciando sesión: ${contexto.sesion?.nombre || 'Sin nombre'}`);

    return {
      ok: true,
      mensaje: 'Sesión iniciada exitosamente',
      accion: 'inicio_sesion'
    };
  }

  /**
   * Procesar pausa entre sesiones
   * @private
   */
  async _procesarPausaIntersesion(eventoId, contexto) {
    logger.info(`⏸️ Pausa entre sesiones: ${contexto.duracionPausa} minutos`);

    return {
      ok: true,
      mensaje: `Pausa iniciada por ${contexto.duracionPausa} minutos`,
      accion: 'pausa_intersesion',
      duracion: contexto.duracionPausa
    };
  }

  /**
   * Procesar pausa entre días
   * @private
   */
  async _procesarPausaInterdia(eventoId, contexto) {
    logger.info(`🌙 Pausa entre días hasta: ${contexto.horaReactivacion}`);

    return {
      ok: true,
      mensaje: `Evento pausado hasta mañana a las ${contexto.horaReactivacion}`,
      accion: 'pausa_interdia',
      reactivacionProgramada: contexto.horaReactivacion
    };
  }

  /**
   * Procesar finalización de día
   * @private
   */
  async _procesarFinalizacionDia(eventoId, contexto) {
    logger.info(`📅 Día finalizado: ${contexto.fecha}`);

    // Generar resumen del día
    const resumenDia = await this._generarResumenDia(eventoId, contexto.fecha);

    return {
      ok: true,
      mensaje: 'Día finalizado exitosamente',
      accion: 'finalizacion_dia',
      resumen: resumenDia
    };
  }

  /**
   * Procesar finalización completa del evento
   * @private
   */
  async _procesarFinalizacionCompleta(eventoId, contexto) {
    logger.info(`🏁 Evento completado: ${eventoId}`);

    // Generar reporte final
    const reporteFinal = await this._generarReporteFinal(eventoId);

    // Limpiar recursos
    this.eventosEnTransicion.delete(eventoId);

    return {
      ok: true,
      mensaje: 'Evento finalizado completamente',
      accion: 'finalizacion_completa',
      reporteFinal
    };
  }

  /**
   * Validar si una transición es permitida
   * @private
   */
  _esTransicionValida(estadoActual, nuevoEstado) {
    const transicionesPermitidas = {
      'inactivo': ['activo_sesion', 'programado'],
      'programado': ['activo_sesion', 'cancelado'],
      'activo_sesion': ['pausa_intersesion', 'finalizado_dia', 'finalizado_completo'],
      'pausa_intersesion': ['activo_sesion', 'pausa_interdia'],
      'pausa_interdia': ['activo_sesion', 'finalizado_completo'],
      'finalizado_dia': ['activo_sesion', 'pausa_interdia', 'finalizado_completo'],
      'finalizado_completo': [], // Estado final
      'cancelado': [] // Estado final
    };

    const permitidas = transicionesPermitidas[estadoActual] || [];
    return permitidas.includes(nuevoEstado);
  }

  /**
   * Calcular tiempo para reactivación de sesión
   * @private
   */
  _calcularTiempoReactivacion(proximaSesion) {
    const ahora = new Date();
    const [hora, minuto] = proximaSesion.horaInicio.split(':').map(Number);
    
    const tiempoReactivacion = new Date();
    tiempoReactivacion.setHours(hora, minuto, 0, 0);

    return tiempoReactivacion;
  }

  /**
   * Calcular tiempo para reactivación del próximo día
   * @private
   */
  _calcularTiempoReactivacionProximoDia(fecha, horaReactivacion) {
    const [hora, minuto] = horaReactivacion.split(':').map(Number);
    const tiempoReactivacion = new Date(fecha);
    tiempoReactivacion.setHours(hora, minuto, 0, 0);

    return tiempoReactivacion;
  }

  /**
   * Programar reactivación automática
   * @private
   */
  async _programarReactivacionAutomatica(eventoId, tiempoReactivacion, estadoDestino) {
    const ahora = new Date();
    const delay = tiempoReactivacion.getTime() - ahora.getTime();

    if (delay > 0) {
      setTimeout(async () => {
        await this.ejecutarTransicionEstado(eventoId, estadoDestino, {
          reactivacionAutomatica: true,
          horaReactivacion: tiempoReactivacion
        });
      }, delay);

      logger.info(`⏰ Reactivación programada para: ${tiempoReactivacion.toISOString()}`);
    }
  }

  /**
   * Actualizar estado del evento en la base de datos
   * @private
   */
  async _actualizarEstadoEvento(eventoId, nuevoEstado, contexto) {
    const updateData = {
      estado: nuevoEstado,
      fechaActualizacion: new Date(),
      ultimaTransicion: {
        estado: nuevoEstado,
        fecha: new Date(),
        contexto
      }
    };

    await this._getDb().collection('eventosMultiDia').doc(eventoId).update(updateData);
  }

  /**
   * Restaurar eventos en transición desde la base de datos
   * @private
   */
  async _restaurarEventosEnTransicion() {
    try {
      const configSnapshot = await this._getDb().collection('configTransiciones').get();

      configSnapshot.docs.forEach(doc => {
        const eventoId = doc.id;
        const configuracion = doc.data().configuracion;

        this.eventosEnTransicion.set(eventoId, {
          configuracion,
          estadoActual: 'inactivo', // Se actualizará con el estado real del evento
          ultimaTransicion: null
        });
      });

      logger.info(`🔄 ${configSnapshot.docs.length} eventos restaurados para transiciones`);

    } catch (error) {
      logger.error('❌ Error restaurando eventos en transición:', error);
    }
  }

  /**
   * Generar resumen del día
   * @private
   */
  async _generarResumenDia(eventoId, fecha) {
    try {
      const asistenciasSnapshot = await this._getDb().collection('asistenciasMultiDia')
        .where('eventoId', '==', eventoId)
        .where('fecha', '==', fecha)
        .get();

      const resumen = {
        fecha,
        totalRegistros: asistenciasSnapshot.docs.length,
        porEstado: {}
      };

      asistenciasSnapshot.docs.forEach(doc => {
        const estado = doc.data().estado;
        resumen.porEstado[estado] = (resumen.porEstado[estado] || 0) + 1;
      });

      return resumen;

    } catch (error) {
      logger.error('❌ Error generando resumen del día:', error);
      return { error: error.message };
    }
  }

  /**
   * Generar reporte final del evento
   * @private
   */
  async _generarReporteFinal(eventoId) {
    try {
      const evento = await this._getDb().collection('eventosMultiDia').doc(eventoId).get();
      const asistenciasSnapshot = await this._getDb().collection('asistenciasMultiDia')
        .where('eventoId', '==', eventoId)
        .get();

      const reporteFinal = {
        eventoId,
        fechaFinalizacion: new Date(),
        totalSesiones: this._contarTotalSesiones(evento.data()),
        totalAsistencias: asistenciasSnapshot.docs.length,
        estudiantesParticipantes: new Set(asistenciasSnapshot.docs.map(doc => doc.data().estudianteId)).size
      };

      // Guardar reporte final
      await this._getDb().collection('reportesFinales').doc(eventoId).set(reporteFinal);

      return reporteFinal;

    } catch (error) {
      logger.error('❌ Error generando reporte final:', error);
      return { error: error.message };
    }
  }

  /**
   * Contar total de sesiones del evento
   * @private
   */
  _contarTotalSesiones(eventoData) {
    if (!eventoData.horarios) return 0;

    return eventoData.horarios.reduce((total, horario) => {
      return total + horario.sesiones.filter(s => s.tipo !== 'break').length;
    }, 0);
  }

  /**
   * Obtener estado de las transiciones
   */
  obtenerEstadoTransiciones() {
    const estado = {};

    this.eventosEnTransicion.forEach((info, eventoId) => {
      estado[eventoId] = {
        estadoActual: info.estadoActual,
        ultimaTransicion: info.ultimaTransicion,
        transicionesHabilitadas: info.configuracion.transicionesHabilitadas
      };
    });

    return {
      totalEventosEnTransicion: this.eventosEnTransicion.size,
      cronJobsEstado: cronJobsAvanzados.getEstado(),
      eventos: estado
    };
  }
}

// Singleton instance
const transicionesAutomaticasService = new TransicionesAutomaticasService();

module.exports = transicionesAutomaticasService;