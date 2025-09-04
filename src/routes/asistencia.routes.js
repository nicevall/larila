const express = require('express');
const router = express.Router();
const { 
  registrarAsistencia, 
  obtenerAsistenciasEvento, 
  obtenerAsistenciasEstudiante,
  heartbeat
} = require('../controllers/asistencia.controller');
const authMiddleware = require('../middlewares/auth');

// Solo estudiantes
router.post('/registrar', authMiddleware(['estudiante']), registrarAsistencia);
router.post('/heartbeat', authMiddleware(['estudiante']), heartbeat);
router.get('/mis-asistencias', authMiddleware(['estudiante']), obtenerAsistenciasEstudiante);
router.get('/student/:studentId', authMiddleware(['estudiante']), obtenerAsistenciasEstudiante);

// Para profesores y administradores
router.get('/event/:eventId', authMiddleware(['profesor', 'admin']), obtenerAsistenciasEvento);

module.exports = router;
