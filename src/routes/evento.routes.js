// routes/evento.routes.js
// Rutas para manejo de eventos
const express = require('express');
const router = express.Router();

const {
  crearEvento,
  obtenerEventos,
  obtenerEventoPorId,
  actualizarEvento,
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
  obtenerEventosDisponiblesEstudiante,
  verificarEventosFinalizados
} = require('../controllers/evento.controller');

const authMiddleware = require('../middlewares/auth');

// Rutas públicas (sin autenticación)
router.get('/verificar-finalizados', verificarEventosFinalizados);

// Rutas básicas para eventos - requieren autenticación
router.post('/', authMiddleware(['profesor', 'admin']), crearEvento);
router.get('/', authMiddleware(['profesor', 'admin', 'estudiante']), obtenerEventos);
router.get('/:id', authMiddleware(['profesor', 'admin', 'estudiante']), obtenerEventoPorId);
router.put('/:id', authMiddleware(['profesor', 'admin']), actualizarEvento);
router.delete('/:id', authMiddleware(['profesor', 'admin']), eliminarEvento);

// Rutas específicas para profesores/administradores
router.get('/mis-eventos', authMiddleware(['profesor', 'admin']), obtenerMisEventos);
router.post('/:id/finalizar', authMiddleware(['profesor', 'admin']), finalizarEvento);
router.get('/:id/reporte', authMiddleware(['profesor', 'admin']), generarReporteEvento);

// Rutas de pre-registro para estudiantes
router.post('/:eventoId/pre-registrar', authMiddleware(['estudiante']), preRegistrarEstudiante);
router.delete('/:eventoId/pre-registrar', authMiddleware(['estudiante']), cancelarPreRegistro);
router.get('/estudiante/pre-registros', authMiddleware(['estudiante']), obtenerMisPreRegistros);

// Rutas para profesores ver pre-registrados
router.get('/:eventoId/pre-registrados', authMiddleware(['profesor', 'admin']), obtenerPreRegistrados);

// Rutas administrativas (solo admin)
router.get('/admin/todos', authMiddleware(['admin']), obtenerTodosLosEventos);
router.delete('/admin/:id', authMiddleware(['admin']), eliminarEventoAdmin);

// Rutas avanzadas para frontend móvil
router.get('/proximidad', authMiddleware(['estudiante']), obtenerEventosPorProximidad);
router.post('/buscar-avanzada', authMiddleware(['estudiante', 'profesor', 'admin']), buscarEventosAvanzada);
router.get('/:id/estadisticas', authMiddleware(['profesor', 'admin']), obtenerEstadisticasEvento);
router.put('/:id/estado', authMiddleware(['profesor', 'admin']), actualizarEstadoEvento);
router.get('/estudiante/disponibles', authMiddleware(['estudiante']), obtenerEventosDisponiblesEstudiante);

module.exports = router;