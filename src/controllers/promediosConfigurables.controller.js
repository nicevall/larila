// src/controllers/promediosConfigurables.controller.js
// Controlador para sistema de cálculo de promedios configurables

const promediosService = require('../services/promediosConfigurables.service');
const logger = require('../config/logger');

/**
 * Configurar evaluación de promedios para un evento
 */
exports.configurarEvaluacionEvento = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const configuracion = req.body;

    if (!eventoId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId es requerido'
      });
    }

    const resultado = await promediosService.configurarEvaluacionEvento(eventoId, configuracion);

    const statusCode = resultado.ok ? 200 : 400;
    res.status(statusCode).json(resultado);

  } catch (error) {
    logger.error('❌ Error configurando evaluación:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al configurar evaluación',
      error: error.message
    });
  }
};

/**
 * Calcular promedio de un estudiante específico
 */
exports.calcularPromedioEstudiante = async (req, res) => {
  try {
    const { eventoId, estudianteId } = req.params;

    if (!eventoId || !estudianteId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId y estudianteId son requeridos'
      });
    }

    const resultado = await promediosService.calcularPromedioEstudiante(estudianteId, eventoId);

    res.json(resultado);

  } catch (error) {
    logger.error('❌ Error calculando promedio de estudiante:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al calcular promedio de estudiante',
      error: error.message
    });
  }
};

/**
 * Calcular mi promedio (estudiante autenticado)
 */
exports.calcularMiPromedio = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const estudianteId = req.user.id;

    if (!eventoId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId es requerido'
      });
    }

    const resultado = await promediosService.calcularPromedioEstudiante(estudianteId, eventoId);

    res.json(resultado);

  } catch (error) {
    logger.error('❌ Error calculando mi promedio:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al calcular tu promedio',
      error: error.message
    });
  }
};

/**
 * Calcular promedios de todos los estudiantes de un evento
 */
exports.calcularPromediosEvento = async (req, res) => {
  try {
    const { eventoId } = req.params;

    if (!eventoId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId es requerido'
      });
    }

    const resultado = await promediosService.calcularPromediosEvento(eventoId);

    res.json(resultado);

  } catch (error) {
    logger.error('❌ Error calculando promedios del evento:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al calcular promedios del evento',
      error: error.message
    });
  }
};

/**
 * Obtener configuración actual de evaluación
 */
exports.obtenerConfiguracionEvaluacion = async (req, res) => {
  try {
    const { eventoId } = req.params;

    if (!eventoId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId es requerido'
      });
    }

    const configuracion = await promediosService.obtenerConfiguracionEvento(eventoId);

    res.json({
      ok: true,
      eventoId,
      configuracion
    });

  } catch (error) {
    logger.error('❌ Error obteniendo configuración de evaluación:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener configuración',
      error: error.message
    });
  }
};

/**
 * Generar reporte detallado de promedios
 */
exports.generarReportePromedios = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const { formato } = req.query; // 'json', 'csv', 'excel'

    if (!eventoId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId es requerido'
      });
    }

    const resultados = await promediosService.calcularPromediosEvento(eventoId);

    if (!resultados.ok) {
      return res.status(500).json(resultados);
    }

    // Por ahora solo formato JSON, se puede extender para CSV/Excel
    if (formato === 'csv') {
      return res.status(501).json({
        ok: false,
        mensaje: 'Formato CSV no implementado aún'
      });
    }

    // Generar reporte detallado
    const reporte = {
      ...resultados,
      metadata: {
        fechaGeneracion: new Date(),
        generadoPor: req.user.id,
        version: '1.0'
      },
      resumenGeneral: {
        promedioGeneral: resultados.resultados.reduce((sum, r) => sum + r.promedioFinal, 0) / resultados.resultados.length,
        mejorEstudiante: resultados.resultados.reduce((best, current) => 
          current.promedioFinal > best.promedioFinal ? current : best
        ),
        distribucionNotas: this._calcularDistribucionNotas(resultados.resultados)
      }
    };

    res.json(reporte);

  } catch (error) {
    logger.error('❌ Error generando reporte de promedios:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al generar reporte',
      error: error.message
    });
  }
};

/**
 * Obtener estadísticas de evaluación por evento
 */
exports.obtenerEstadisticasEvaluacion = async (req, res) => {
  try {
    const { eventoId } = req.params;

    if (!eventoId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId es requerido'
      });
    }

    const resultados = await promediosService.calcularPromediosEvento(eventoId);

    if (!resultados.ok) {
      return res.status(500).json(resultados);
    }

    const estadisticas = {
      ...resultados.estadisticas,
      promedioGeneral: resultados.resultados.length > 0 
        ? Math.round(resultados.resultados.reduce((sum, r) => sum + r.promedioFinal, 0) / resultados.resultados.length)
        : 0,
      distribucionNotas: this._calcularDistribucionNotas(resultados.resultados),
      tendencias: this._calcularTendencias(resultados.resultados)
    };

    res.json({
      ok: true,
      eventoId,
      estadisticas,
      fechaCalculo: new Date()
    });

  } catch (error) {
    logger.error('❌ Error obteniendo estadísticas de evaluación:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener estadísticas',
      error: error.message
    });
  }
};

/**
 * Calcular distribución de notas
 * @private
 */
exports._calcularDistribucionNotas = function(resultados) {
  const rangos = {
    'excelente': { min: 90, max: 100, count: 0 },
    'sobresaliente': { min: 80, max: 89, count: 0 },
    'aceptable': { min: 70, max: 79, count: 0 },
    'insuficiente': { min: 60, max: 69, count: 0 },
    'deficiente': { min: 0, max: 59, count: 0 }
  };

  resultados.forEach(resultado => {
    const nota = resultado.promedioFinal;
    
    for (const [categoria, rango] of Object.entries(rangos)) {
      if (nota >= rango.min && nota <= rango.max) {
        rango.count++;
        break;
      }
    }
  });

  return rangos;
};

/**
 * Calcular tendencias de asistencia
 * @private
 */
exports._calcularTendencias = function(resultados) {
  if (resultados.length === 0) return {};

  const totalEstudiantes = resultados.length;
  const estudiantesConBonificacion = resultados.filter(r => 
    r.bonificacionPuntualidad && r.bonificacionPuntualidad > 0
  ).length;

  return {
    estudiantesConBonificacion,
    porcentajeConBonificacion: Math.round((estudiantesConBonificacion / totalEstudiantes) * 100),
    promedioJustificaciones: resultados.reduce((sum, r) => sum + (r.justificacionesAplicadas || 0), 0) / totalEstudiantes
  };
};