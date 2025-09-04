// src/controllers/eventosAvanzados.controller.js
// Controlador para eventos multi-día con horarios complejos

const { getFirestore } = require('../config/firestore');
const admin = require('firebase-admin');
const { validarFechasEvento, generarMensajeError } = require('../utils/dateValidation.util');
const logger = require('../config/logger');

// Función para validar estructura de horarios multi-día
const validarEstructuraHorarios = (horarios) => {
  if (!Array.isArray(horarios) || horarios.length === 0) {
    return { valido: false, mensaje: 'Debe proporcionar al menos un horario' };
  }

  for (let i = 0; i < horarios.length; i++) {
    const horario = horarios[i];
    
    if (!horario.fecha || !horario.sesiones || !Array.isArray(horario.sesiones)) {
      return { 
        valido: false, 
        mensaje: `Horario ${i + 1}: debe tener fecha y sesiones` 
      };
    }

    // Validar cada sesión
    for (let j = 0; j < horario.sesiones.length; j++) {
      const sesion = horario.sesiones[j];
      
      if (!sesion.horaInicio || !sesion.horaFin || !sesion.tipo) {
        return { 
          valido: false, 
          mensaje: `Horario ${i + 1}, sesión ${j + 1}: debe tener horaInicio, horaFin y tipo` 
        };
      }

      // Validar tipos de sesión
      const tiposValidos = ['clase', 'conferencia', 'taller', 'break', 'almuerzo', 'evaluacion'];
      if (!tiposValidos.includes(sesion.tipo)) {
        return { 
          valido: false, 
          mensaje: `Horario ${i + 1}, sesión ${j + 1}: tipo debe ser uno de: ${tiposValidos.join(', ')}` 
        };
      }
    }
  }

  return { valido: true, mensaje: '' };
};

// Función para generar breaks automáticos
const generarBreaksAutomaticos = (sesiones, configuracionBreaks) => {
  if (!configuracionBreaks || !configuracionBreaks.habilitado) {
    return sesiones;
  }

  const sesionesConBreaks = [];
  const { duracionBreak, intervaloMinutos, tiposExcluidos } = configuracionBreaks;

  for (let i = 0; i < sesiones.length; i++) {
    const sesion = sesiones[i];
    sesionesConBreaks.push(sesion);

    // No agregar break después de la última sesión o si es un tipo excluido
    if (i === sesiones.length - 1 || tiposExcluidos?.includes(sesion.tipo)) {
      continue;
    }

    const siguienteSesion = sesiones[i + 1];
    const finActual = new Date(`2000-01-01T${sesion.horaFin}:00`);
    const inicioSiguiente = new Date(`2000-01-01T${siguienteSesion.horaInicio}:00`);
    const diferencia = (inicioSiguiente - finActual) / (1000 * 60); // minutos

    // Si hay tiempo suficiente, agregar break automático
    if (diferencia >= intervaloMinutos) {
      const inicioBreak = new Date(finActual);
      const finBreak = new Date(inicioBreak.getTime() + duracionBreak * 60000);

      sesionesConBreaks.push({
        nombre: 'Break Automático',
        descripcion: 'Descanso programado automáticamente',
        horaInicio: inicioBreak.toTimeString().slice(0, 5),
        horaFin: finBreak.toTimeString().slice(0, 5),
        tipo: 'break',
        automatico: true,
        configuracion: {
          permiteIdasBano: configuracionBreaks.permiteIdasBano || true,
          limiteIdasBano: configuracionBreaks.limiteIdasBano || 2
        }
      });
    }
  }

  return sesionesConBreaks;
};

// Crear evento multi-día avanzado
exports.crearEventoMultiDia = async (req, res) => {
  try {
    const {
      nombre,
      descripcion,
      lugar,
      coordenadas,
      horarios, // Array de días con sesiones múltiples
      configuracionBreaks, // Configuración para breaks automáticos
      configuracionPermisos, // Configuración de permisos por sesión
      capacidadMaxima,
      politicasAsistencia
    } = req.body;

    // Validaciones básicas
    if (!nombre || !lugar || !coordenadas?.latitud || !coordenadas?.longitud) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Faltan campos obligatorios: nombre, lugar, coordenadas'
      });
    }

    // Validar estructura de horarios
    const validacionHorarios = validarEstructuraHorarios(horarios);
    if (!validacionHorarios.valido) {
      return res.status(400).json({
        ok: false,
        mensaje: validacionHorarios.mensaje
      });
    }

    const db = getFirestore();

    // Procesar horarios con breaks automáticos
    const horariosConBreaks = horarios.map(dia => ({
      ...dia,
      sesiones: generarBreaksAutomaticos(dia.sesiones, configuracionBreaks)
    }));

    // Calcular fechas de inicio y fin del evento completo
    const fechas = horarios.map(h => new Date(h.fecha)).sort((a, b) => a - b);
    const fechaInicio = fechas[0];
    const fechaFin = fechas[fechas.length - 1];

    // 📅 Validación de fechas (restricción de fechas pasadas)
    const validacionFechas = validarFechasEvento({ fechaInicio, fechaFin });
    if (!validacionFechas.valido) {
      logger.warn(`📅 Evento multi-día rechazado por fechas inválidas: ${validacionFechas.errores.join(', ')}`);
      return res.status(400).json({
        ok: false,
        mensaje: 'Fechas del evento multi-día no válidas',
        errores: validacionFechas.errores,
        detalle: generarMensajeError(validacionFechas.errores)
      });
    }

    // Log de advertencias si las hay (ej: modo testing)
    if (validacionFechas.advertencias.length > 0) {
      logger.info(`📅 Evento multi-día creado con advertencias: ${validacionFechas.advertencias.join(', ')}`);
    }

    // Crear evento multi-día
    const eventoMultiDia = {
      nombre,
      descripcion: descripcion || '',
      lugar,
      tipo: 'multi-dia',
      creadorId: req.user.id,
      coordenadas: {
        latitud: parseFloat(coordenadas.latitud),
        longitud: parseFloat(coordenadas.longitud),
        radio: coordenadas.radio || 100
      },
      fechaInicio,
      fechaFin,
      totalDias: horarios.length,
      horarios: horariosConBreaks,
      configuracionBreaks: configuracionBreaks || {},
      configuracionPermisos: configuracionPermisos || {
        idasBanoPorSesion: 2,
        requiereAprobacionDocente: false,
        tiempoMaximoPorIda: 10 // minutos
      },
      capacidadMaxima: capacidadMaxima || null,
      politicasAsistencia: politicasAsistencia || {},
      estado: 'activo',
      participantesRegistrados: [],
      estadisticasPorDia: {},
      fechaCreacion: new Date(),
      fechaActualizacion: new Date()
    };

    // Guardar en Firestore
    const docRef = await db.collection('eventosMultiDia').add(eventoMultiDia);
    const eventoId = docRef.id;

    logger.info(`✅ Evento multi-día creado: ${nombre} (${horarios.length} días) por ${req.user.id}`);

    // Crear registro inicial de estadísticas por día
    for (const dia of horarios) {
      eventoMultiDia.estadisticasPorDia[dia.fecha] = {
        asistencias: [],
        idasBano: [],
        breaksUtilizados: [],
        sesionesCompletadas: 0,
        totalSesiones: dia.sesiones.length
      };
    }

    await docRef.update({
      estadisticasPorDia: eventoMultiDia.estadisticasPorDia
    });

    res.status(201).json({
      ok: true,
      mensaje: 'Evento multi-día creado exitosamente',
      evento: {
        id: eventoId,
        ...eventoMultiDia
      }
    });

  } catch (error) {
    logger.error('❌ Error creando evento multi-día:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al crear evento multi-día',
      error: error.message
    });
  }
};

// Configurar permisos de idas al baño por sesión
exports.configurarPermisosIdasBano = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const { 
      idasBanoPorSesion,
      requiereAprobacionDocente,
      tiempoMaximoPorIda,
      restriccionesPorTipoSesion 
    } = req.body;

    const db = getFirestore();
    const eventoRef = db.collection('eventosMultiDia').doc(eventoId);
    const eventoDoc = await eventoRef.get();

    if (!eventoDoc.exists) {
      return res.status(404).json({
        ok: false,
        mensaje: 'Evento no encontrado'
      });
    }

    const evento = eventoDoc.data();

    // Verificar permisos
    if (evento.creadorId !== req.user.id && req.user.rol !== 'admin') {
      return res.status(403).json({
        ok: false,
        mensaje: 'No tienes permisos para modificar este evento'
      });
    }

    const nuevaConfiguracion = {
      idasBanoPorSesion: idasBanoPorSesion || 2,
      requiereAprobacionDocente: requiereAprobacionDocente || false,
      tiempoMaximoPorIda: tiempoMaximoPorIda || 10,
      restriccionesPorTipoSesion: restriccionesPorTipoSesion || {
        'break': { limite: 5, requiereAprobacion: false },
        'clase': { limite: 2, requiereAprobacion: true },
        'evaluacion': { limite: 1, requiereAprobacion: true }
      },
      fechaActualizacion: new Date()
    };

    await eventoRef.update({
      configuracionPermisos: nuevaConfiguracion,
      fechaActualizacion: new Date()
    });

    logger.info(`✅ Configuración de permisos actualizada para evento ${eventoId}`);

    res.json({
      ok: true,
      mensaje: 'Configuración de permisos actualizada exitosamente',
      configuracion: nuevaConfiguracion
    });

  } catch (error) {
    logger.error('❌ Error configurando permisos:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al configurar permisos',
      error: error.message
    });
  }
};

// Obtener eventos multi-día
exports.obtenerEventosMultiDia = async (req, res) => {
  try {
    const { estado, fechaDesde, fechaHasta } = req.query;
    const db = getFirestore();
    
    let query = db.collection('eventosMultiDia');

    // Filtrar por estado si se especifica
    if (estado) {
      query = query.where('estado', '==', estado);
    }

    // Filtrar por rango de fechas si se especifica
    if (fechaDesde) {
      query = query.where('fechaInicio', '>=', new Date(fechaDesde));
    }
    
    if (fechaHasta) {
      query = query.where('fechaFin', '<=', new Date(fechaHasta));
    }

    const snapshot = await query.get();
    const eventos = [];

    snapshot.forEach(doc => {
      const data = doc.data();
      eventos.push({
        id: doc.id,
        ...data,
        fechaInicio: data.fechaInicio?.toDate ? data.fechaInicio.toDate() : data.fechaInicio,
        fechaFin: data.fechaFin?.toDate ? data.fechaFin.toDate() : data.fechaFin,
        fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion
      });
    });

    res.json({
      ok: true,
      eventos,
      total: eventos.length
    });

  } catch (error) {
    logger.error('❌ Error obteniendo eventos multi-día:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener eventos',
      error: error.message
    });
  }
};

// Solicitar ida al baño durante una sesión
exports.solicitarIdaBano = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const { fecha, sesionIndex, motivo } = req.body;
    const estudianteId = req.user.id;

    const db = getFirestore();
    const eventoRef = db.collection('eventosMultiDia').doc(eventoId);
    const eventoDoc = await eventoRef.get();

    if (!eventoDoc.exists) {
      return res.status(404).json({
        ok: false,
        mensaje: 'Evento no encontrado'
      });
    }

    const evento = eventoDoc.data();
    const configuracion = evento.configuracionPermisos || {};
    const horarioDia = evento.horarios.find(h => h.fecha === fecha);
    
    if (!horarioDia || !horarioDia.sesiones[sesionIndex]) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Sesión no encontrada'
      });
    }

    const sesion = horarioDia.sesiones[sesionIndex];
    const tipoSesion = sesion.tipo;

    // Verificar límites por tipo de sesión
    const restriccion = configuracion.restriccionesPorTipoSesion?.[tipoSesion] || {
      limite: configuracion.idasBanoPorSesion || 2,
      requiereAprobacion: configuracion.requiereAprobacionDocente || false
    };

    // Contar idas al baño ya realizadas por el estudiante en esta sesión
    const estadisticasKey = `estadisticasPorDia.${fecha}.idasBano`;
    const idasExistentes = evento.estadisticasPorDia?.[fecha]?.idasBano?.filter(
      ida => ida.estudianteId === estudianteId && ida.sesionIndex === sesionIndex
    ) || [];

    if (idasExistentes.length >= restriccion.limite) {
      return res.status(429).json({
        ok: false,
        mensaje: `Has alcanzado el límite de ${restriccion.limite} idas al baño para esta sesión`
      });
    }

    // Crear solicitud de ida al baño
    const solicitudIdaBano = {
      id: `${estudianteId}_${Date.now()}`,
      estudianteId,
      eventoId,
      fecha,
      sesionIndex,
      sesionNombre: sesion.nombre || `Sesión ${sesionIndex + 1}`,
      motivo: motivo || 'No especificado',
      estado: restriccion.requiereAprobacion ? 'pendiente' : 'aprobada',
      fechaSolicitud: new Date(),
      tiempoMaximo: configuracion.tiempoMaximoPorIda || 10,
      profesorAprobacion: null,
      fechaAprobacion: null,
      horaInicio: null,
      horaFin: null
    };

    // Si no requiere aprobación, marcar como iniciada automáticamente
    if (!restriccion.requiereAprobacion) {
      solicitudIdaBano.estado = 'en_curso';
      solicitudIdaBano.horaInicio = new Date();
      solicitudIdaBano.fechaAprobacion = new Date();
    }

    // Agregar a las estadísticas del día
    const updateData = {};
    updateData[`estadisticasPorDia.${fecha}.idasBano`] = db.FieldValue.arrayUnion(solicitudIdaBano);
    
    await eventoRef.update(updateData);

    logger.info(`✅ Solicitud ida al baño: Estudiante ${estudianteId} - Evento ${eventoId} - ${fecha}`);

    res.json({
      ok: true,
      mensaje: restriccion.requiereAprobacion 
        ? 'Solicitud enviada. Esperando aprobación del profesor'
        : 'Ida al baño aprobada automáticamente. Tienes ' + (configuracion.tiempoMaximoPorIda || 10) + ' minutos',
      solicitud: solicitudIdaBano
    });

  } catch (error) {
    logger.error('❌ Error en solicitud ida al baño:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al procesar solicitud',
      error: error.message
    });
  }
};

module.exports = {
  crearEventoMultiDia: exports.crearEventoMultiDia,
  configurarPermisosIdasBano: exports.configurarPermisosIdasBano,
  obtenerEventosMultiDia: exports.obtenerEventosMultiDia,
  solicitarIdaBano: exports.solicitarIdaBano
};