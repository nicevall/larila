// src/controllers/notificacionesInteligentes.controller.js
// Controlador para sistema de notificaciones push inteligentes

const notificacionesService = require('../services/notificacionesInteligentes.service');
const logger = require('../config/logger');

/**
 * Configurar notificaciones para un evento
 */
exports.configurarNotificacionesEvento = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const configuracion = req.body;

    if (!eventoId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId es requerido'
      });
    }

    const resultado = await notificacionesService.configurarNotificacionesEvento(eventoId, configuracion);

    res.json(resultado);

  } catch (error) {
    logger.error('❌ Error configurando notificaciones:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al configurar notificaciones',
      error: error.message
    });
  }
};

/**
 * Programar notificación de sesión iniciando
 */
exports.programarNotificacionSesion = async (req, res) => {
  try {
    const { eventoId, fecha, sesionIndex, participantes } = req.body;

    if (!eventoId || !fecha || sesionIndex === undefined) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos requeridos: eventoId, fecha, sesionIndex'
      });
    }

    // TODO: Obtener datos de la sesión desde el evento
    // Por ahora simularemos la sesión
    const sesionSimulada = {
      nombre: 'Sesión de ejemplo',
      horaInicio: '09:00',
      horaFin: '11:00'
    };

    const resultado = await notificacionesService.programarNotificacionSesionIniciando(
      eventoId,
      fecha,
      sesionSimulada,
      sesionIndex,
      participantes || []
    );

    const statusCode = resultado.ok ? 200 : 400;
    res.status(statusCode).json(resultado);

  } catch (error) {
    logger.error('❌ Error programando notificación de sesión:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al programar notificación de sesión',
      error: error.message
    });
  }
};

/**
 * Iniciar notificaciones de tiempo de gracia
 */
exports.iniciarNotificacionesTiempoGracia = async (req, res) => {
  try {
    const { eventoId, fecha, sesionIndex, tipo, tiempoGraciaMinutos } = req.body;
    const estudianteId = req.user.id;

    if (!eventoId || !fecha || sesionIndex === undefined || !tipo) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos requeridos: eventoId, fecha, sesionIndex, tipo'
      });
    }

    const tiposValidos = ['desconexion', 'geofence', 'app'];
    if (!tiposValidos.includes(tipo)) {
      return res.status(400).json({
        ok: false,
        mensaje: `Tipo inválido. Debe ser uno de: ${tiposValidos.join(', ')}`
      });
    }

    const resultado = await notificacionesService.iniciarNotificacionesTiempoGracia(
      estudianteId,
      eventoId,
      fecha,
      sesionIndex,
      tipo,
      tiempoGraciaMinutos || 5
    );

    const statusCode = resultado.ok ? 200 : 400;
    res.status(statusCode).json(resultado);

  } catch (error) {
    logger.error('❌ Error iniciando notificaciones de tiempo de gracia:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al iniciar notificaciones de tiempo de gracia',
      error: error.message
    });
  }
};

/**
 * Cancelar notificaciones de tiempo de gracia
 */
exports.cancelarNotificacionesTiempoGracia = async (req, res) => {
  try {
    const { eventoId, fecha, sesionIndex, tipo } = req.body;
    const estudianteId = req.user.id;

    if (!eventoId || !fecha || sesionIndex === undefined || !tipo) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos requeridos: eventoId, fecha, sesionIndex, tipo'
      });
    }

    const notificacionId = `tiempo_gracia_${tipo}_${estudianteId}_${eventoId}_${fecha}_${sesionIndex}`;
    const resultado = notificacionesService.cancelarNotificacionesTiempoGracia(notificacionId);

    const statusCode = resultado.ok ? 200 : 400;
    res.status(statusCode).json(resultado);

  } catch (error) {
    logger.error('❌ Error cancelando notificaciones de tiempo de gracia:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al cancelar notificaciones de tiempo de gracia',
      error: error.message
    });
  }
};

/**
 * Notificar finalización de sesión
 */
exports.notificarFinalizacionSesion = async (req, res) => {
  try {
    const { eventoId, fecha, sesionActual, proximaSesion, participantes } = req.body;

    if (!eventoId || !fecha || !sesionActual) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos requeridos: eventoId, fecha, sesionActual'
      });
    }

    const resultado = await notificacionesService.notificarFinalizacionSesion(
      eventoId,
      fecha,
      sesionActual,
      proximaSesion,
      participantes || []
    );

    const statusCode = resultado.ok ? 200 : 400;
    res.status(statusCode).json(resultado);

  } catch (error) {
    logger.error('❌ Error notificando finalización de sesión:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al notificar finalización de sesión',
      error: error.message
    });
  }
};

/**
 * Obtener estadísticas de notificaciones
 */
exports.obtenerEstadisticasNotificaciones = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const { desde, hasta } = req.query;

    const estadisticas = await notificacionesService.obtenerEstadisticasNotificaciones(
      eventoId,
      desde,
      hasta
    );

    res.json({
      ok: true,
      eventoId,
      periodo: {
        desde: desde || null,
        hasta: hasta || null
      },
      estadisticas
    });

  } catch (error) {
    logger.error('❌ Error obteniendo estadísticas de notificaciones:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener estadísticas',
      error: error.message
    });
  }
};

/**
 * Limpiar notificaciones expiradas (uso interno/cron)
 */
exports.limpiarNotificacionesExpiradas = async (req, res) => {
  try {
    const resultado = await notificacionesService.limpiarNotificacionesExpiradas();

    res.json({
      ok: true,
      mensaje: 'Limpieza de notificaciones completada',
      resultado
    });

  } catch (error) {
    logger.error('❌ Error en limpieza de notificaciones:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error en limpieza de notificaciones',
      error: error.message
    });
  }
};

/**
 * Obtener configuración actual de notificaciones para un evento
 */
exports.obtenerConfiguracionNotificaciones = async (req, res) => {
  try {
    const { eventoId } = req.params;

    if (!eventoId) {
      return res.status(400).json({
        ok: false,
        mensaje: 'EventoId es requerido'
      });
    }

    const configuracion = await notificacionesService._obtenerConfiguracion(eventoId);

    res.json({
      ok: true,
      eventoId,
      configuracion
    });

  } catch (error) {
    logger.error('❌ Error obteniendo configuración de notificaciones:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener configuración',
      error: error.message
    });
  }
};

/**
 * Enviar notificación de prueba
 */
exports.enviarNotificacionPrueba = async (req, res) => {
  try {
    const { titulo, mensaje, destinatarios } = req.body;

    if (!titulo || !mensaje || !destinatarios || !Array.isArray(destinatarios)) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos requeridos: titulo, mensaje, destinatarios (array)'
      });
    }

    // Enviar notificación de prueba usando el método privado
    await notificacionesService._enviarNotificacionGrupo(destinatarios, {
      titulo,
      mensaje,
      datos: {
        tipo: 'prueba',
        fechaEnvio: new Date()
      }
    });

    res.json({
      ok: true,
      mensaje: 'Notificación de prueba enviada',
      destinatarios: destinatarios.length
    });

  } catch (error) {
    logger.error('❌ Error enviando notificación de prueba:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al enviar notificación de prueba',
      error: error.message
    });
  }
};