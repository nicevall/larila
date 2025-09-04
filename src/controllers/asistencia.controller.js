// src/controllers/asistencia.controller.js
// Controlador de asistencias híbrido con Firestore

const { getFirestore } = require('../config/firestore');
const logger = require('../config/logger');

exports.registrarAsistencia = async (req, res) => {
  const { eventoId, latitud, longitud, fecha, sesionIndex } = req.body;
  const estudianteId = req.user.id;

  try {
    // ✅ VALIDAR eventoId antes de usar con Firestore
    if (!eventoId || eventoId.trim() === '') {
      logger.error('❌ eventoId es vacío o inválido');
      return res.status(400).json({ 
        ok: false,
        mensaje: 'ID de evento requerido' 
      });
    }

    const db = getFirestore();
    
    // 🔄 HÍBRIDO: Buscar en eventos simples y multi-día
    let eventoDoc = await db.collection('eventos').doc(eventoId).get();
    let esEventoMultiDia = false;
    
    if (!eventoDoc.exists) {
      // Si no está en eventos simples, buscar en eventos multi-día
      eventoDoc = await db.collection('eventosMultiDia').doc(eventoId).get();
      esEventoMultiDia = true;
    }
    
    if (!eventoDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    const evento = eventoDoc.data();
    
    // 🎯 LÓGICA ESPECÍFICA PARA EVENTOS MULTI-DÍA
    if (esEventoMultiDia) {
      return await registrarAsistenciaMultiDia(req, res, db, evento, eventoId, estudianteId, latitud, longitud, fecha, sesionIndex);
    }
    
    // 📝 LÓGICA PARA EVENTOS SIMPLES (como antes)
    // ✅ PERMITIR REGISTRO EN EVENTOS ACTIVOS (NO INICIADOS) Y EN PROCESO
    // Los estudiantes pueden registrarse como "registrado" en eventos activos
    // aunque no hayan iniciado aún
    if (!['activo', 'En proceso'].includes(evento.estado)) {
      return res.status(400).json({ 
        ok: false,
        mensaje: 'El evento no permite registrar asistencia en su estado actual' 
      });
    }

    // Verificar si ya registró asistencia
    const asistenciasSnapshot = await db.collection('asistencias')
      .where('estudianteId', '==', estudianteId)
      .where('eventoId', '==', eventoId)
      .get();

    if (!asistenciasSnapshot.empty) {
      return res.status(400).json({
        ok: false,
        mensaje: 'El estudiante ya registró asistencia para este evento'
      });
    }

    // Calcular distancia
    const distancia = calcularDistancia(
      evento.coordenadas.latitud,
      evento.coordenadas.longitud,
      latitud,
      longitud
    );
    const dentroDelRango = distancia <= evento.coordenadas.radio;

    // Lógica de estado según hora y rango
    const ahora = Date.now();
    let inicioEvento = evento.fechaInicio ? new Date(evento.fechaInicio.toDate ? evento.fechaInicio.toDate() : evento.fechaInicio) : new Date();
    if (evento.horaInicio) {
      const [h, m = 0] = evento.horaInicio.split(":" ).map(Number);
      inicioEvento.setHours(h, m, 0, 0);
    }
    inicioEvento = inicioEvento.getTime();

    let estado = 'Ausente';
    
    // ✅ NUEVA LÓGICA: Permitir estado "Registrado" para eventos no iniciados
    const eventoYaInicio = ahora >= inicioEvento;
    
    if (!eventoYaInicio) {
      // Evento no ha iniciado: permitir registro como "Registrado" si está en rango
      estado = dentroDelRango ? 'Registrado' : 'Registrado'; // Siempre "Registrado" para eventos no iniciados
      logger.info(`✅ Evento no iniciado - Estado asignado: ${estado}`);
    } else {
      // Evento ya inició: usar lógica original
      if (dentroDelRango) {
        estado = 'Presente';
      } else {
        const diferencia = ahora - inicioEvento;
        if (diferencia >= 0 && diferencia <= 10 * 60 * 1000) {
          estado = 'Pendiente';
        } else {
          estado = 'Tardanza';
        }
      }
      logger.info(`✅ Evento ya iniciado - Estado asignado: ${estado}`);
    }

    // Crear objeto de asistencia
    const nuevaAsistencia = {
      estudianteId,
      eventoId,
      coordenadas: { 
        latitud: parseFloat(latitud), 
        longitud: parseFloat(longitud) 
      },
      distancia: Math.round(distancia),
      dentroDelRango,
      estado,
      fechaRegistro: new Date(),
      fechaCreacion: new Date()
    };

    // Guardar asistencia en Firestore
    const asistenciaRef = await db.collection('asistencias').add(nuevaAsistencia);
    const asistenciaId = asistenciaRef.id;

    // Actualizar evento con participante registrado
    try {
      await eventoDoc.ref.update({
        participantesRegistrados: db.FieldValue.arrayUnion(asistenciaId),
        fechaActualizacion: new Date()
      });
    } catch (eventoUpdateError) {
      logger.warn('Error actualizando participantes del evento:', eventoUpdateError);
    }

    // Incrementar métricas
    try {
      // Métrica general de asistencias
      const metricsRef = db.collection('metrics').doc('asistencias');
      await metricsRef.set({
        count: db.FieldValue.increment(1),
        lastUpdated: new Date()
      }, { merge: true });

      // Métrica específica del evento
      const eventMetricRef = db.collection('eventMetrics').doc(eventoId);
      const metricField = dentroDelRango ? 'dentroDelRango' : 'fueraDelRango';
      await eventMetricRef.set({
        [metricField]: db.FieldValue.increment(1),
        totalAsistencias: db.FieldValue.increment(1),
        lastUpdated: new Date()
      }, { merge: true });
    } catch (metricError) {
      logger.warn('Error actualizando métricas:', metricError);
    }

    logger.info(`✅ Asistencia registrada: ${estado} - Usuario ${estudianteId} en evento ${eventoId}`);

    // Responder
    res.status(201).json({
      ok: true,
      mensaje: estado === 'Presente'
        ? 'Asistencia registrada correctamente'
        : estado === 'Pendiente'
        ? 'Estás fuera del área, tienes 10 minutos para ingresar y registrar tu asistencia'
        : 'Estás fuera del rango y fuera de tiempo, asistencia marcada como Ausente',
      asistencia: {
        id: asistenciaId,
        ...nuevaAsistencia,
        distancia: `${Math.round(distancia)}m`
      }
    });

  } catch (err) {
    logger.error('❌ Error registrando asistencia:', err);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al registrar asistencia', 
      error: err.message 
    });
  }
};

// Obtener asistencias de un evento
exports.obtenerAsistenciasEvento = async (req, res) => {
  try {
    const { eventId: eventoId } = req.params;
    
    // ✅ DEBUG: Log del eventoId recibido
    logger.info(`🔍 DEBUG - obtenerAsistenciasEvento:`);
    logger.info(`🔍   - eventoId: '${eventoId}' (tipo: ${typeof eventoId})`);
    logger.info(`🔍   - eventoId length: ${eventoId ? eventoId.length : 'undefined'}`);
    logger.info(`🔍   - req.params:`, req.params);
    
    // ✅ VALIDAR eventoId antes de usar con Firestore
    if (!eventoId || eventoId.trim() === '') {
      logger.error('❌ eventoId es vacío o inválido');
      return res.status(400).json({ 
        ok: false,
        mensaje: 'ID de evento requerido' 
      });
    }

    const db = getFirestore();

    // Verificar que el evento existe
    const eventoDoc = await db.collection('eventos').doc(eventoId.trim()).get();
    if (!eventoDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    // Obtener asistencias del evento
    const asistenciasSnapshot = await db.collection('asistencias')
      .where('eventoId', '==', eventoId)
      .get();

    const asistencias = [];
    for (const doc of asistenciasSnapshot.docs) {
      const data = doc.data();
      
      // Enriquecer con datos del estudiante
      let estudiante = null;
      try {
        const estudianteDoc = await db.collection('usuarios').doc(data.estudianteId).get();
        if (estudianteDoc.exists) {
          const estudianteData = estudianteDoc.data();
          estudiante = {
            id: data.estudianteId,
            nombre: estudianteData.nombre,
            correo: estudianteData.correo
          };
        }
      } catch (estudianteError) {
        logger.warn(`Error obteniendo datos del estudiante ${data.estudianteId}:`, estudianteError);
      }

      asistencias.push({
        id: doc.id,
        ...data,
        estudiante,
        fechaRegistro: data.fechaRegistro?.toDate ? data.fechaRegistro.toDate() : data.fechaRegistro,
        fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion
      });
    }

    res.status(200).json({
      ok: true,
      asistencias,
      total: asistencias.length
    });
  } catch (err) {
    logger.error('❌ Error obteniendo asistencias del evento:', err);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al obtener asistencias', 
      error: err.message 
    });
  }
};

// Obtener asistencias de un estudiante
exports.obtenerAsistenciasEstudiante = async (req, res) => {
  try {
    const estudianteId = req.user.id;
    const db = getFirestore();

    const asistenciasSnapshot = await db.collection('asistencias')
      .where('estudianteId', '==', estudianteId)
      .get();

    const asistencias = [];
    for (const doc of asistenciasSnapshot.docs) {
      const data = doc.data();
      
      // Enriquecer con datos del evento
      let evento = null;
      try {
        const eventoDoc = await db.collection('eventos').doc(data.eventoId).get();
        if (eventoDoc.exists) {
          const eventoData = eventoDoc.data();
          evento = {
            id: data.eventoId,
            nombre: eventoData.nombre,
            tipo: eventoData.tipo,
            lugar: eventoData.lugar
          };
        }
      } catch (eventoError) {
        logger.warn(`Error obteniendo datos del evento ${data.eventoId}:`, eventoError);
      }

      asistencias.push({
        id: doc.id,
        ...data,
        evento,
        fechaRegistro: data.fechaRegistro?.toDate ? data.fechaRegistro.toDate() : data.fechaRegistro,
        fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion
      });
    }

    res.status(200).json({
      ok: true,
      asistencias,
      total: asistencias.length
    });
  } catch (err) {
    logger.error('❌ Error obteniendo asistencias del estudiante:', err);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al obtener asistencias', 
      error: err.message 
    });
  }
};

// 🎯 FUNCIÓN ESPECÍFICA PARA EVENTOS MULTI-DÍA
async function registrarAsistenciaMultiDia(req, res, db, evento, eventoId, estudianteId, latitud, longitud, fecha, sesionIndex) {
  try {
    // Validar que se proporcionen fecha y sesión para eventos multi-día
    if (!fecha || sesionIndex === undefined) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Para eventos multi-día se requiere especificar fecha y sesionIndex'
      });
    }

    // Encontrar el día y sesión específica
    const horarioDia = evento.horarios.find(h => h.fecha === fecha);
    if (!horarioDia || !horarioDia.sesiones[sesionIndex]) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Sesión no encontrada para la fecha y horario especificados'
      });
    }

    const sesion = horarioDia.sesiones[sesionIndex];
    
    // Verificar que la sesión no sea un break (no requiere asistencia)
    if (sesion.tipo === 'break') {
      return res.status(400).json({
        ok: false,
        mensaje: 'No se puede registrar asistencia en sesiones de break'
      });
    }

    // Verificar si ya registró asistencia para esta sesión específica
    const asistenciaExistente = await db.collection('asistenciasMultiDia')
      .where('estudianteId', '==', estudianteId)
      .where('eventoId', '==', eventoId)
      .where('fecha', '==', fecha)
      .where('sesionIndex', '==', sesionIndex)
      .get();

    if (!asistenciaExistente.empty) {
      return res.status(400).json({
        ok: false,
        mensaje: `Ya registraste asistencia para la sesión: ${sesion.nombre}`
      });
    }

    // Verificar estado temporal de la sesión
    const ahora = new Date();
    const fechaCompleta = new Date(fecha);
    const [horaInicio, minutoInicio] = sesion.horaInicio.split(':').map(Number);
    const [horaFin, minutoFin] = sesion.horaFin.split(':').map(Number);
    
    const inicioSesion = new Date(fechaCompleta);
    inicioSesion.setHours(horaInicio, minutoInicio, 0, 0);
    
    const finSesion = new Date(fechaCompleta);
    finSesion.setHours(horaFin, minutoFin, 0, 0);

    // Calcular distancia y estado
    const distancia = calcularDistancia(
      evento.coordenadas.latitud,
      evento.coordenadas.longitud,
      latitud,
      longitud
    );
    const dentroDelRango = distancia <= evento.coordenadas.radio;

    // 📊 LÓGICA DE ESTADO AVANZADA PARA SESIONES
    let estado = 'ausente';
    let observaciones = '';

    if (ahora < inicioSesion) {
      // Llegó antes del inicio
      if (dentroDelRango) {
        estado = 'presente_temprano';
        observaciones = 'Llegó antes del inicio de la sesión';
      } else {
        estado = 'pendiente';
        observaciones = 'Fuera del área, esperando inicio de sesión';
      }
    } else if (ahora <= finSesion) {
      // Durante la sesión
      if (dentroDelRango) {
        const minutosDeRetraso = Math.floor((ahora - inicioSesion) / (1000 * 60));
        if (minutosDeRetraso <= 10) {
          estado = 'presente';
          observaciones = minutosDeRetraso > 0 ? `Llegó ${minutosDeRetraso} minutos tarde` : 'A tiempo';
        } else {
          estado = 'tardanza';
          observaciones = `Llegó ${minutosDeRetraso} minutos tarde`;
        }
      } else {
        estado = 'fuera_del_area';
        observaciones = 'Registró desde fuera del área permitida';
      }
    } else {
      // Después del fin de la sesión
      estado = 'ausente';
      observaciones = 'Intentó registrarse después del fin de la sesión';
    }

    // Crear registro de asistencia para evento multi-día
    const nuevaAsistencia = {
      estudianteId,
      eventoId,
      fecha,
      sesionIndex,
      sesionNombre: sesion.nombre,
      sesionTipo: sesion.tipo,
      coordenadas: { 
        latitud: parseFloat(latitud), 
        longitud: parseFloat(longitud) 
      },
      distancia: Math.round(distancia),
      dentroDelRango,
      estado,
      observaciones,
      horaRegistro: ahora,
      inicioSesionProgramado: inicioSesion,
      finSesionProgramado: finSesion,
      fechaCreacion: ahora
    };

    // Guardar en colección específica para eventos multi-día
    const asistenciaRef = await db.collection('asistenciasMultiDia').add(nuevaAsistencia);
    const asistenciaId = asistenciaRef.id;

    // Actualizar estadísticas del evento multi-día
    const updatePath = `estadisticasPorDia.${fecha}.asistencias`;
    await db.collection('eventosMultiDia').doc(eventoId).update({
      [updatePath]: db.FieldValue.arrayUnion({
        asistenciaId,
        estudianteId,
        sesionIndex,
        estado,
        horaRegistro: ahora
      }),
      fechaActualizacion: ahora
    });

    logger.info(`✅ Asistencia multi-día registrada: ${estudianteId} - ${sesion.nombre} (${estado})`);

    res.json({
      ok: true,
      mensaje: `Asistencia registrada para: ${sesion.nombre}`,
      asistencia: {
        id: asistenciaId,
        ...nuevaAsistencia,
        sesionCompleta: {
          nombre: sesion.nombre,
          horaInicio: sesion.horaInicio,
          horaFin: sesion.horaFin,
          tipo: sesion.tipo
        }
      }
    });

  } catch (error) {
    logger.error('❌ Error registrando asistencia multi-día:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al registrar asistencia multi-día',
      error: error.message
    });
  }
}

// ✅ NUEVO ENDPOINT: Heartbeat para estudiantes
exports.heartbeat = async (req, res) => {
  try {
    const { eventoId, userId, appStatus, timestamp } = req.body;
    
    logger.info(`💓 Heartbeat recibido de usuario: ${userId} para evento: ${eventoId}`);
    
    // Responder con estado básico del evento
    const response = {
      ok: true,
      mensaje: 'Heartbeat recibido',
      eventoActivo: true,
      timestamp: new Date().toISOString()
    };

    res.status(200).json(response);
  } catch (error) {
    logger.error('❌ Error en heartbeat:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error interno del servidor'
    });
  }
};

// Fórmula Haversine para calcular distancia
function calcularDistancia(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Radio de la Tierra en metros
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(Δφ / 2) ** 2 +
            Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // Distancia en metros
}
