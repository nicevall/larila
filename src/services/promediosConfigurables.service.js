// src/services/promediosConfigurables.service.js
// Sistema de cálculo de promedios configurables para eventos multi-día

const { getFirestore } = require('../config/firestore');
const logger = require('../config/logger');

class PromediosConfigurablesService {
  constructor() {
    this.db = null;
    this.configuracionesPromedio = new Map();
  }

  _getDb() {
    if (!this.db) {
      this.db = getFirestore();
    }
    return this.db;
  }

  /**
   * Configurar sistema de evaluación de promedios para un evento
   */
  async configurarEvaluacionEvento(eventoId, configuracion) {
    try {
      const configDefault = {
        modoEvaluacion: 'detallado', // 'detallado' o 'promedio'
        porcentajeAprobacion: 70, // Porcentaje mínimo para aprobar
        criteriosDetallados: {
          presente: { puntos: 100, peso: 1.0 },
          presente_temprano: { puntos: 100, peso: 1.0 },
          tardanza: { puntos: 80, peso: 0.8 },
          presente_salida_temprana: { puntos: 70, peso: 0.7 },
          fuera_del_area: { puntos: 50, peso: 0.5 },
          pendiente: { puntos: 30, peso: 0.3 },
          ausente: { puntos: 0, peso: 0.0 }
        },
        criteriosPromedio: {
          minimaSesionesRequeridas: 0.7, // 70% de sesiones mínimo
          pesosPorTipoSesion: {
            conferencia: 1.0,
            clase: 1.0,
            taller: 1.2,
            evaluacion: 2.0,
            break: 0.0 // Los breaks no cuentan
          },
          bonificacionPuntualidad: {
            habilitado: true,
            puntosExtra: 5, // Puntos extra por llegar temprano
            minimaSesionesTempranas: 5
          }
        },
        configuracionAdicional: {
          permiteJustificaciones: true,
          puntosPorJustificacion: 85,
          maximasJustificaciones: 3,
          redondearResultado: true,
          notaMinima: 0,
          notaMaxima: 100
        }
      };

      // Combinar configuración por defecto con la proporcionada
      const configFinal = this._combinarConfiguracion(configDefault, configuracion);

      // Validar configuración
      const validacion = this._validarConfiguracion(configFinal);
      if (!validacion.valida) {
        return {
          ok: false,
          mensaje: 'Configuración inválida',
          errores: validacion.errores
        };
      }

      // Guardar configuración
      this.configuracionesPromedio.set(eventoId, configFinal);

      await this._getDb().collection('configPromedios').doc(eventoId).set({
        configuracion: configFinal,
        fechaCreacion: new Date(),
        fechaActualizacion: new Date()
      });

      logger.info(`📊 Configuración de promedios guardada para evento: ${eventoId} (modo: ${configFinal.modoEvaluacion})`);

      return {
        ok: true,
        mensaje: 'Configuración de promedios actualizada',
        configuracion: configFinal
      };

    } catch (error) {
      logger.error('❌ Error configurando evaluación de evento:', error);
      throw error;
    }
  }

  /**
   * Calcular promedio de asistencia para un estudiante en un evento
   */
  async calcularPromedioEstudiante(estudianteId, eventoId) {
    try {
      const config = await this._obtenerConfiguracion(eventoId);
      
      // Obtener asistencias del estudiante
      const asistencias = await this._obtenerAsistenciasEstudiante(estudianteId, eventoId);
      
      // Obtener justificaciones si están habilitadas
      let justificaciones = [];
      if (config.configuracionAdicional.permiteJustificaciones) {
        justificaciones = await this._obtenerJustificacionesEstudiante(estudianteId, eventoId);
      }

      let resultado;
      
      if (config.modoEvaluacion === 'detallado') {
        resultado = await this._calcularModoDetallado(asistencias, justificaciones, config, eventoId);
      } else {
        resultado = await this._calcularModoPromedio(asistencias, justificaciones, config, eventoId);
      }

      // Aplicar configuración adicional
      resultado = this._aplicarConfiguracionAdicional(resultado, config);

      // Determinar si aprueba
      resultado.aprobado = resultado.promedioFinal >= config.porcentajeAprobacion;
      resultado.estado = resultado.aprobado ? 'aprobado' : 'reprobado';

      // Guardar resultado calculado
      await this._guardarResultadoCalculado(estudianteId, eventoId, resultado);

      return {
        ok: true,
        estudianteId,
        eventoId,
        modoEvaluacion: config.modoEvaluacion,
        ...resultado
      };

    } catch (error) {
      logger.error('❌ Error calculando promedio de estudiante:', error);
      throw error;
    }
  }

  /**
   * Calcular promedios para todos los estudiantes de un evento
   */
  async calcularPromediosEvento(eventoId) {
    try {
      const config = await this._obtenerConfiguracion(eventoId);
      
      // Obtener lista de estudiantes que han registrado asistencia
      const estudiantes = await this._obtenerEstudiantesEvento(eventoId);
      
      const resultados = [];
      let procesados = 0;
      let aprobados = 0;

      for (const estudianteId of estudiantes) {
        try {
          const resultado = await this.calcularPromedioEstudiante(estudianteId, eventoId);
          resultados.push(resultado);
          procesados++;
          
          if (resultado.aprobado) {
            aprobados++;
          }

        } catch (error) {
          logger.warn(`⚠️ Error calculando promedio para estudiante ${estudianteId}:`, error.message);
          resultados.push({
            ok: false,
            estudianteId,
            error: error.message
          });
        }
      }

      const estadisticasGenerales = {
        totalEstudiantes: estudiantes.length,
        procesadosExitosamente: procesados,
        aprobados,
        reprobados: procesados - aprobados,
        porcentajeAprobacion: procesados > 0 ? Math.round((aprobados / procesados) * 100) : 0
      };

      logger.info(`📊 Promedios calculados para evento ${eventoId}: ${aprobados}/${procesados} aprobados (${estadisticasGenerales.porcentajeAprobacion}%)`);

      return {
        ok: true,
        eventoId,
        modoEvaluacion: config.modoEvaluacion,
        estadisticas: estadisticasGenerales,
        resultados: resultados.filter(r => r.ok),
        errores: resultados.filter(r => !r.ok)
      };

    } catch (error) {
      logger.error('❌ Error calculando promedios del evento:', error);
      throw error;
    }
  }

  /**
   * Calcular promedio en modo detallado (sesión por sesión)
   * @private
   */
  async _calcularModoDetallado(asistencias, justificaciones, config, eventoId) {
    const criterios = config.criteriosDetallados;
    let puntosTotal = 0;
    let pesoTotal = 0;
    let sesionesEvaluadas = 0;
    const detallesPorSesion = [];

    // Obtener información del evento para saber total de sesiones
    const evento = await this._obtenerEventoInfo(eventoId);
    const totalSesiones = this._contarSesionesEvaluables(evento);

    // Procesar asistencias
    for (const asistencia of asistencias) {
      const criterio = criterios[asistencia.estado] || criterios.ausente;
      const puntos = criterio.puntos;
      const peso = criterio.peso;

      puntosTotal += puntos * peso;
      pesoTotal += peso;
      sesionesEvaluadas++;

      detallesPorSesion.push({
        fecha: asistencia.fecha,
        sesionIndex: asistencia.sesionIndex,
        sesionNombre: asistencia.sesionNombre,
        estado: asistencia.estado,
        puntos,
        peso,
        puntosConPeso: puntos * peso
      });
    }

    // Procesar justificaciones
    const justificacionesAplicadas = justificaciones
      .filter(j => j.estado === 'aprobada')
      .slice(0, config.configuracionAdicional.maximasJustificaciones);

    for (const justificacion of justificacionesAplicadas) {
      const puntos = config.configuracionAdicional.puntosPorJustificacion;
      const peso = 1.0;

      puntosTotal += puntos * peso;
      pesoTotal += peso;
      sesionesEvaluadas++;

      detallesPorSesion.push({
        fecha: justificacion.fecha,
        sesionIndex: justificacion.sesionIndex || 0,
        sesionNombre: 'Justificación aprobada',
        estado: 'justificada',
        puntos,
        peso,
        puntosConPeso: puntos * peso,
        esJustificacion: true
      });
    }

    // Marcar sesiones ausentes sin justificación
    const sesionesAusentes = totalSesiones - sesionesEvaluadas;
    for (let i = 0; i < sesionesAusentes; i++) {
      const criterio = criterios.ausente;
      puntosTotal += criterio.puntos * criterio.peso;
      pesoTotal += criterio.peso;
      
      detallesPorSesion.push({
        fecha: 'N/A',
        sesionIndex: -1,
        sesionNombre: 'Sin registrar',
        estado: 'ausente',
        puntos: criterio.puntos,
        peso: criterio.peso,
        puntosConPeso: criterio.puntos * criterio.peso
      });
    }

    const promedioFinal = pesoTotal > 0 ? (puntosTotal / pesoTotal) : 0;

    return {
      modoCalculado: 'detallado',
      totalSesiones,
      sesionesEvaluadas: sesionesEvaluadas + sesionesAusentes,
      puntosTotal,
      pesoTotal,
      promedioFinal: Math.round(promedioFinal * 100) / 100,
      detallesPorSesion,
      justificacionesAplicadas: justificacionesAplicadas.length
    };
  }

  /**
   * Calcular promedio en modo promedio general
   * @private
   */
  async _calcularModoPromedio(asistencias, justificaciones, config, eventoId) {
    const criterios = config.criteriosPromedio;
    const evento = await this._obtenerEventoInfo(eventoId);
    
    let puntosTotal = 0;
    let pesoTotal = 0;
    let sesionesTempranas = 0;
    const resumenPorTipo = {};

    // Procesar asistencias por tipo de sesión
    for (const asistencia of asistencias) {
      const tipoSesion = asistencia.sesionTipo || 'clase';
      const pesoTipo = criterios.pesosPorTipoSesion[tipoSesion] || 1.0;
      
      let puntos = 0;
      switch (asistencia.estado) {
        case 'presente':
        case 'presente_temprano':
          puntos = 100;
          if (asistencia.estado === 'presente_temprano') {
            sesionesTempranas++;
          }
          break;
        case 'tardanza':
          puntos = 80;
          break;
        case 'fuera_del_area':
          puntos = 50;
          break;
        case 'pendiente':
          puntos = 30;
          break;
        default:
          puntos = 0;
      }

      puntosTotal += puntos * pesoTipo;
      pesoTotal += pesoTipo;

      // Agregar a resumen por tipo
      if (!resumenPorTipo[tipoSesion]) {
        resumenPorTipo[tipoSesion] = { sesiones: 0, puntosAcumulados: 0, peso: pesoTipo };
      }
      resumenPorTipo[tipoSesion].sesiones++;
      resumenPorTipo[tipoSesion].puntosAcumulados += puntos;
    }

    // Procesar justificaciones
    const justificacionesAplicadas = justificaciones
      .filter(j => j.estado === 'aprobada')
      .slice(0, config.configuracionAdicional.maximasJustificaciones);

    for (const justificacion of justificacionesAplicadas) {
      const puntos = config.configuracionAdicional.puntosPorJustificacion;
      puntosTotal += puntos;
      pesoTotal += 1.0;
    }

    // Calcular promedio base
    let promedioFinal = pesoTotal > 0 ? (puntosTotal / pesoTotal) : 0;

    // Aplicar bonificación por puntualidad
    let bonificacionPuntualidad = 0;
    if (criterios.bonificacionPuntualidad.habilitado && 
        sesionesTempranas >= criterios.bonificacionPuntualidad.minimaSesionesTempranas) {
      bonificacionPuntualidad = criterios.bonificacionPuntualidad.puntosExtra;
      promedioFinal += bonificacionPuntualidad;
    }

    // Verificar sesiones mínimas requeridas
    const totalSesiones = this._contarSesionesEvaluables(evento);
    const sesionesMinimas = Math.ceil(totalSesiones * criterios.minimaSesionesRequeridas);
    const cumpleMinimoSesiones = asistencias.length >= sesionesMinimas;

    return {
      modoCalculado: 'promedio',
      totalSesiones,
      sesionesRegistradas: asistencias.length,
      sesionesMinimas,
      cumpleMinimoSesiones,
      sesionesTempranas,
      puntosTotal,
      pesoTotal,
      promedioBase: Math.round((puntosTotal / pesoTotal) * 100) / 100,
      bonificacionPuntualidad,
      promedioFinal: Math.round(promedioFinal * 100) / 100,
      resumenPorTipo,
      justificacionesAplicadas: justificacionesAplicadas.length
    };
  }

  /**
   * Obtener configuración de promedios para un evento (método público)
   */
  async obtenerConfiguracionEvento(eventoId) {
    return await this._obtenerConfiguracion(eventoId);
  }

  /**
   * Obtener configuración de promedios para un evento
   * @private
   */
  async _obtenerConfiguracion(eventoId) {
    if (this.configuracionesPromedio.has(eventoId)) {
      return this.configuracionesPromedio.get(eventoId);
    }

    try {
      const configDoc = await this._getDb().collection('configPromedios').doc(eventoId).get();
      
      if (configDoc.exists) {
        const config = configDoc.data().configuracion;
        this.configuracionesPromedio.set(eventoId, config);
        return config;
      }

      // Crear configuración por defecto
      const configDefault = {
        modoEvaluacion: 'detallado',
        porcentajeAprobacion: 70,
        criteriosDetallados: {
          presente: { puntos: 100, peso: 1.0 },
          presente_temprano: { puntos: 100, peso: 1.0 },
          tardanza: { puntos: 80, peso: 0.8 },
          ausente: { puntos: 0, peso: 0.0 }
        }
      };

      await this.configurarEvaluacionEvento(eventoId, configDefault);
      return configDefault;

    } catch (error) {
      logger.error('❌ Error obteniendo configuración de promedios:', error);
      throw error;
    }
  }

  /**
   * Obtener asistencias de un estudiante para un evento
   * @private
   */
  async _obtenerAsistenciasEstudiante(estudianteId, eventoId) {
    const asistenciasSnapshot = await this._getDb().collection('asistenciasMultiDia')
      .where('estudianteId', '==', estudianteId)
      .where('eventoId', '==', eventoId)
      .get();

    return asistenciasSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  }

  /**
   * Obtener justificaciones de un estudiante para un evento
   * @private
   */
  async _obtenerJustificacionesEstudiante(estudianteId, eventoId) {
    try {
      const justificacionesSnapshot = await this._getDb().collection('justificaciones')
        .where('estudianteId', '==', estudianteId)
        .where('eventoId', '==', eventoId)
        .get();

      return justificacionesSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
    } catch (error) {
      logger.warn('⚠️ Error obteniendo justificaciones:', error);
      return [];
    }
  }

  /**
   * Obtener lista de estudiantes que han participado en un evento
   * @private
   */
  async _obtenerEstudiantesEvento(eventoId) {
    const estudiantes = new Set();

    // Buscar en asistencias multi-día
    const asistenciasSnapshot = await this._getDb().collection('asistenciasMultiDia')
      .where('eventoId', '==', eventoId)
      .get();

    asistenciasSnapshot.docs.forEach(doc => {
      estudiantes.add(doc.data().estudianteId);
    });

    // Buscar en asistencias regulares por si acaso
    const asistenciasRegularesSnapshot = await this._getDb().collection('asistencias')
      .where('eventoId', '==', eventoId)
      .get();

    asistenciasRegularesSnapshot.docs.forEach(doc => {
      estudiantes.add(doc.data().estudianteId);
    });

    return Array.from(estudiantes);
  }

  /**
   * Aplicar configuración adicional al resultado
   * @private
   */
  _aplicarConfiguracionAdicional(resultado, config) {
    const configAdicional = config.configuracionAdicional;
    
    // Redondear resultado si está habilitado
    if (configAdicional.redondearResultado) {
      resultado.promedioFinal = Math.round(resultado.promedioFinal);
    }

    // Aplicar límites de nota
    resultado.promedioFinal = Math.max(
      configAdicional.notaMinima,
      Math.min(configAdicional.notaMaxima, resultado.promedioFinal)
    );

    return resultado;
  }

  /**
   * Validar configuración de promedios
   * @private
   */
  _validarConfiguracion(config) {
    const errores = [];

    if (!['detallado', 'promedio'].includes(config.modoEvaluacion)) {
      errores.push('modoEvaluacion debe ser "detallado" o "promedio"');
    }

    if (config.porcentajeAprobacion < 0 || config.porcentajeAprobacion > 100) {
      errores.push('porcentajeAprobacion debe estar entre 0 y 100');
    }

    return {
      valida: errores.length === 0,
      errores
    };
  }

  /**
   * Combinar configuración por defecto con la proporcionada
   * @private
   */
  _combinarConfiguracion(configDefault, configuracion) {
    return {
      ...configDefault,
      ...configuracion,
      criteriosDetallados: {
        ...configDefault.criteriosDetallados,
        ...(configuracion.criteriosDetallados || {})
      },
      criteriosPromedio: {
        ...configDefault.criteriosPromedio,
        ...(configuracion.criteriosPromedio || {})
      },
      configuracionAdicional: {
        ...configDefault.configuracionAdicional,
        ...(configuracion.configuracionAdicional || {})
      }
    };
  }

  /**
   * Obtener información básica del evento
   * @private
   */
  async _obtenerEventoInfo(eventoId) {
    try {
      const eventoDoc = await this._getDb().collection('eventosMultiDia').doc(eventoId).get();
      
      if (eventoDoc.exists) {
        return eventoDoc.data();
      }

      // Si no es multi-día, buscar en eventos regulares
      const eventoRegularDoc = await this._getDb().collection('eventos').doc(eventoId).get();
      return eventoRegularDoc.exists ? eventoRegularDoc.data() : null;

    } catch (error) {
      logger.error('❌ Error obteniendo info del evento:', error);
      return null;
    }
  }

  /**
   * Contar sesiones evaluables (excluyendo breaks)
   * @private
   */
  _contarSesionesEvaluables(evento) {
    if (!evento || !evento.horarios) return 1; // Evento simple

    let total = 0;
    for (const horario of evento.horarios) {
      if (horario.sesiones) {
        total += horario.sesiones.filter(s => s.tipo !== 'break').length;
      }
    }
    return total;
  }

  /**
   * Guardar resultado calculado en Firestore
   * @private
   */
  async _guardarResultadoCalculado(estudianteId, eventoId, resultado) {
    try {
      await this._getDb().collection('promediosCalculados').doc(`${estudianteId}_${eventoId}`).set({
        estudianteId,
        eventoId,
        ...resultado,
        fechaCalculo: new Date()
      });
    } catch (error) {
      logger.error('❌ Error guardando resultado calculado:', error);
    }
  }
}

// Singleton instance
const promediosConfigurablesService = new PromediosConfigurablesService();

module.exports = promediosConfigurablesService;