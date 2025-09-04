// src/controllers/tiempoGracia.controller.js
// Controlador para sistema de tiempo de gracia

const tiempoGraciaService = require('../services/tiempoGracia.service');
const logger = require('../config/logger');

/**
 * Solicitar tiempo de gracia por desconexión
 */
exports.solicitarGraciaDesconexion = async (req, res) => {
  try {
    const { eventoId, fecha, sesionIndex, tiempoGracia } = req.body;
    const estudianteId = req.user.id;

    if (!eventoId || !fecha || sesionIndex === undefined) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos requeridos: eventoId, fecha, sesionIndex'
      });
    }

    const resultado = await tiempoGraciaService.iniciarTiempoGraciaDesconexion(
      estudianteId,
      eventoId,
      fecha,
      sesionIndex,
      tiempoGracia || 5
    );

    const statusCode = resultado.ok ? 200 : 400;
    res.status(statusCode).json(resultado);

  } catch (error) {
    logger.error('❌ Error solicitando tiempo de gracia (desconexión):', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al procesar solicitud de tiempo de gracia',
      error: error.message
    });
  }
};

/**
 * Solicitar tiempo de gracia por salida de geofence
 */
exports.solicitarGraciaGeofence = async (req, res) => {
  try {
    const { eventoId, fecha, sesionIndex, tiempoGracia } = req.body;
    const estudianteId = req.user.id;

    if (!eventoId || !fecha || sesionIndex === undefined) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos requeridos: eventoId, fecha, sesionIndex'
      });
    }

    const resultado = await tiempoGraciaService.iniciarTiempoGraciaGeofence(
      estudianteId,
      eventoId,
      fecha,
      sesionIndex,
      tiempoGracia || 3
    );

    const statusCode = resultado.ok ? 200 : 400;
    res.status(statusCode).json(resultado);

  } catch (error) {
    logger.error('❌ Error solicitando tiempo de gracia (geofence):', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al procesar solicitud de tiempo de gracia',
      error: error.message
    });
  }
};

/**
 * Solicitar tiempo de gracia por cierre de app
 */
exports.solicitarGraciaApp = async (req, res) => {
  try {
    const { eventoId, fecha, sesionIndex, tiempoGracia } = req.body;
    const estudianteId = req.user.id;

    if (!eventoId || !fecha || sesionIndex === undefined) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos requeridos: eventoId, fecha, sesionIndex'
      });
    }

    const resultado = await tiempoGraciaService.iniciarTiempoGraciaApp(
      estudianteId,
      eventoId,
      fecha,
      sesionIndex,
      tiempoGracia || 2
    );

    const statusCode = resultado.ok ? 200 : 400;
    res.status(statusCode).json(resultado);

  } catch (error) {
    logger.error('❌ Error solicitando tiempo de gracia (app):', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al procesar solicitud de tiempo de gracia',
      error: error.message
    });
  }
};

/**
 * Cancelar tiempo de gracia cuando el estudiante regresa
 */
exports.cancelarTiempoGracia = async (req, res) => {
  try {
    const { eventoId, fecha, sesionIndex, tipo } = req.body;
    const estudianteId = req.user.id;

    if (!eventoId || !fecha || sesionIndex === undefined || !tipo) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos requeridos: eventoId, fecha, sesionIndex, tipo'
      });
    }

    const resultado = await tiempoGraciaService.cancelarTiempoGracia(
      estudianteId,
      eventoId,
      fecha,
      sesionIndex,
      tipo
    );

    const statusCode = resultado.ok ? 200 : 400;
    res.status(statusCode).json(resultado);

  } catch (error) {
    logger.error('❌ Error cancelando tiempo de gracia:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al cancelar tiempo de gracia',
      error: error.message
    });
  }
};

/**
 * Verificar si tiene tiempo de gracia activo
 */
exports.verificarGraciaActiva = async (req, res) => {
  try {
    const { eventoId, fecha, sesionIndex } = req.params;
    const estudianteId = req.user.id;

    if (!eventoId || !fecha || sesionIndex === undefined) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan parámetros requeridos: eventoId, fecha, sesionIndex'
      });
    }

    const resultado = await tiempoGraciaService.verificarTiempoGraciaActivo(
      estudianteId,
      eventoId,
      fecha,
      parseInt(sesionIndex)
    );

    res.json({
      ok: true,
      ...resultado
    });

  } catch (error) {
    logger.error('❌ Error verificando tiempo de gracia activo:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al verificar tiempo de gracia',
      error: error.message
    });
  }
};

/**
 * Obtener estadísticas de tiempo de gracia para un evento (solo profesors/admin)
 */
exports.obtenerEstadisticasGracia = async (req, res) => {
  try {
    const { eventoId } = req.params;

    if (!eventoId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId es requerido'
      });
    }

    const estadisticas = await tiempoGraciaService.obtenerEstadisticasTiempoGracia(eventoId);

    res.json({
      ok: true,
      eventoId,
      estadisticas
    });

  } catch (error) {
    logger.error('❌ Error obteniendo estadísticas de tiempo de gracia:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener estadísticas',
      error: error.message
    });
  }
};

/**
 * Endpoint para limpiar timers expirados (uso interno/cron)
 */
exports.limpiarTimersExpirados = async (req, res) => {
  try {
    const resultado = await tiempoGraciaService.limpiarTimersExpirados();

    res.json({
      ok: true,
      mensaje: 'Limpieza de timers completada',
      resultado
    });

  } catch (error) {
    logger.error('❌ Error en limpieza de timers:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error en limpieza de timers',
      error: error.message
    });
  }
};