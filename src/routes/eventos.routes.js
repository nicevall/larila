const express = require('express');
const router = express.Router();
// Las fechas y horas son opcionales; se puede indicar la duracion en dias u horas del evento
const {
  crearEvento,
  actualizarEvento,
  obtenerEventos,
  obtenerEventoPorId,
  eliminarEvento,
  finalizarEvento,
  obtenerMisEventos,
  generarReporteEvento,
  preRegistrarEstudiante,
  cancelarPreRegistro,
  obtenerMisPreRegistros,
  obtenerPreRegistrados,
  obtenerTodosLosEventos,
  eliminarEventoAdmin,
  obtenerEventosPorProximidad,
  buscarEventosAvanzada,
  obtenerEstadisticasEvento,
  actualizarEstadoEvento,
  obtenerEventosDisponiblesEstudiante
} = require('../controllers/evento.controller');
const authMiddleware = require('../middlewares/auth');

router.get('/mis', authMiddleware(['profesor', 'admin']), obtenerMisEventos);

router.post('/crear', authMiddleware(['profesor', 'admin']), crearEvento);

router.get('/', obtenerEventos);

router.get('/:id', obtenerEventoPorId);

router.put('/:id', authMiddleware(['profesor', 'admin']), actualizarEvento);

router.post('/:id/finalizar', authMiddleware(['profesor', 'admin']), finalizarEvento);

router.get('/:id/generarPDF', authMiddleware(['profesor', 'admin']), generarReporteEvento);

router.delete('/:id', authMiddleware(['profesor', 'admin']), eliminarEvento);

// ==========================================
// 🎯 RUTAS DE PRE-REGISTRO DE ESTUDIANTES
// ==========================================

// Pre-registrarse en un evento
router.post('/:id/pre-registro', authMiddleware(['estudiante']), preRegistrarEstudiante);

// Cancelar pre-registro
router.delete('/:id/pre-registro', authMiddleware(['estudiante']), cancelarPreRegistro);

// Obtener mis pre-registros (para estudiantes)
router.get('/pre-registro/mis', authMiddleware(['estudiante']), obtenerMisPreRegistros);

// Obtener pre-registrados en un evento (para profesores)
router.get('/:id/pre-registrados', authMiddleware(['profesor', 'admin']), obtenerPreRegistrados);

// ==========================================
// 🔧 RUTAS DE ADMINISTRACIÓN (SOLO ADMIN)
// ==========================================

// Obtener todos los eventos con información del creador (solo admin)
router.get('/admin/todos', authMiddleware(['admin']), obtenerTodosLosEventos);

// Eliminar cualquier evento de forma forzada (solo admin)
router.delete('/admin/:id/forzar', authMiddleware(['admin']), eliminarEventoAdmin);

// ==========================================
// 🌍 NUEVOS ENDPOINTS PARA GEOLOCALIZACIÓN Y BÚSQUEDA AVANZADA
// ==========================================

// Buscar eventos por proximidad geográfica
router.get('/proximity', obtenerEventosPorProximidad);

// Búsqueda avanzada de eventos con filtros
router.post('/search', buscarEventosAvanzada);

// Obtener estadísticas de un evento
router.get('/:id/statistics', authMiddleware(['profesor', 'admin']), obtenerEstadisticasEvento);

// Actualizar estado de un evento
router.put('/:id/status', authMiddleware(['profesor', 'admin']), actualizarEstadoEvento);

// Obtener eventos disponibles para un estudiante
router.get('/student/available', authMiddleware(['estudiante']), obtenerEventosDisponiblesEstudiante);

module.exports = router;
