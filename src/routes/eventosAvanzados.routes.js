// src/routes/eventosAvanzados.routes.js
// Rutas para eventos multi-día con funcionalidades avanzadas

const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const {
  crearEventoMultiDia,
  configurarPermisosIdasBano,
  obtenerEventosMultiDia,
  solicitarIdaBano
} = require('../controllers/eventosAvanzados.controller');

/**
 * @swagger
 * /api/eventos-avanzados/multi-dia:
 *   post:
 *     summary: Crear evento multi-día con horarios complejos
 *     tags: [Eventos Avanzados]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - nombre
 *               - lugar
 *               - coordenadas
 *               - horarios
 *             properties:
 *               nombre:
 *                 type: string
 *                 description: Nombre del evento
 *               descripcion:
 *                 type: string
 *                 description: Descripción del evento
 *               lugar:
 *                 type: string
 *                 description: Ubicación del evento
 *               coordenadas:
 *                 type: object
 *                 properties:
 *                   latitud:
 *                     type: number
 *                   longitud:
 *                     type: number
 *                   radio:
 *                     type: number
 *                     default: 100
 *               horarios:
 *                 type: array
 *                 description: Horarios por día
 *                 items:
 *                   type: object
 *                   properties:
 *                     fecha:
 *                       type: string
 *                       format: date
 *                     sesiones:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           nombre:
 *                             type: string
 *                           descripcion:
 *                             type: string
 *                           horaInicio:
 *                             type: string
 *                             format: time
 *                           horaFin:
 *                             type: string
 *                             format: time
 *                           tipo:
 *                             type: string
 *                             enum: [clase, conferencia, taller, break, almuerzo, evaluacion]
 *               configuracionBreaks:
 *                 type: object
 *                 properties:
 *                   habilitado:
 *                     type: boolean
 *                   duracionBreak:
 *                     type: number
 *                     description: Duración en minutos
 *                   intervaloMinutos:
 *                     type: number
 *                     description: Tiempo mínimo entre sesiones para insertar break
 *                   permiteIdasBano:
 *                     type: boolean
 *                   limiteIdasBano:
 *                     type: number
 *               configuracionPermisos:
 *                 type: object
 *                 properties:
 *                   idasBanoPorSesion:
 *                     type: number
 *                     default: 2
 *                   requiereAprobacionDocente:
 *                     type: boolean
 *                     default: false
 *                   tiempoMaximoPorIda:
 *                     type: number
 *                     default: 10
 *     responses:
 *       201:
 *         description: Evento creado exitosamente
 *       400:
 *         description: Datos inválidos
 *       403:
 *         description: Sin permisos (solo profesors y admin)
 */
router.post('/multi-dia', auth(['profesor', 'admin']), crearEventoMultiDia);

/**
 * @swagger
 * /api/eventos-avanzados/{eventoId}/permisos-bano:
 *   put:
 *     summary: Configurar permisos de idas al baño por sesión
 *     tags: [Eventos Avanzados]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *         description: ID del evento
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               idasBanoPorSesion:
 *                 type: number
 *                 default: 2
 *               requiereAprobacionDocente:
 *                 type: boolean
 *                 default: false
 *               tiempoMaximoPorIda:
 *                 type: number
 *                 default: 10
 *               restriccionesPorTipoSesion:
 *                 type: object
 *                 properties:
 *                   break:
 *                     type: object
 *                     properties:
 *                       limite:
 *                         type: number
 *                       requiereAprobacion:
 *                         type: boolean
 *                   clase:
 *                     type: object
 *                     properties:
 *                       limite:
 *                         type: number
 *                       requiereAprobacion:
 *                         type: boolean
 *                   evaluacion:
 *                     type: object
 *                     properties:
 *                       limite:
 *                         type: number
 *                       requiereAprobacion:
 *                         type: boolean
 *     responses:
 *       200:
 *         description: Configuración actualizada
 *       403:
 *         description: Sin permisos
 *       404:
 *         description: Evento no encontrado
 */
router.put('/:eventoId/permisos-bano', auth(['profesor', 'admin']), configurarPermisosIdasBano);

/**
 * @swagger
 * /api/eventos-avanzados/multi-dia:
 *   get:
 *     summary: Obtener eventos multi-día
 *     tags: [Eventos Avanzados]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: estado
 *         schema:
 *           type: string
 *           enum: [activo, finalizado, cancelado]
 *         description: Filtrar por estado
 *       - in: query
 *         name: fechaDesde
 *         schema:
 *           type: string
 *           format: date
 *         description: Fecha desde
 *       - in: query
 *         name: fechaHasta
 *         schema:
 *           type: string
 *           format: date
 *         description: Fecha hasta
 *     responses:
 *       200:
 *         description: Lista de eventos multi-día
 */
router.get('/multi-dia', auth(['estudiante', 'profesor', 'admin']), obtenerEventosMultiDia);

/**
 * @swagger
 * /api/eventos-avanzados/{eventoId}/solicitar-bano:
 *   post:
 *     summary: Solicitar ida al baño durante una sesión
 *     tags: [Eventos Avanzados]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: eventoId
 *         required: true
 *         schema:
 *           type: string
 *         description: ID del evento
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - fecha
 *               - sesionIndex
 *             properties:
 *               fecha:
 *                 type: string
 *                 format: date
 *                 description: Fecha de la sesión
 *               sesionIndex:
 *                 type: number
 *                 description: Índice de la sesión en el día
 *               motivo:
 *                 type: string
 *                 description: Motivo de la solicitud (opcional)
 *     responses:
 *       200:
 *         description: Solicitud procesada
 *       400:
 *         description: Sesión no encontrada
 *       404:
 *         description: Evento no encontrado
 *       429:
 *         description: Límite de idas alcanzado
 */
router.post('/:eventoId/solicitar-bano', auth(['estudiante']), solicitarIdaBano);

module.exports = router;