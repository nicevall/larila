// src/controllers/evento.controller.js
// Controlador de eventos híbrido con Firestore

const { getFirestore } = require('../config/firestore');
const { generateEventPDFBase64 } = require('../utils/pdf.util');
const { crearGraficoBarras, generarPDFEvento } = require('../utils/eventReport.util');
const { pushService } = require('../services/push.service');
const { validarFechasEvento, generarMensajeError } = require('../utils/dateValidation.util');
const logger = require('../config/logger');

// Crear un nuevo evento (solo profesors) con Firestore
exports.crearEvento = async (req, res) => {
  try {
    const {
      nombre,
      tipo,
      fechaInicio,
      fechaFin,
      duracionDias,
      horaInicio,
      horaFin,
      duracionHoras,
      lugar,
      descripcion,
      capacidadMaxima,
      coordenadas,
      politicasAsistencia
    } = req.body;

    // Validación básica
    if (
      !nombre ||
      !tipo ||
      !lugar ||
      !coordenadas?.latitud ||
      !coordenadas?.longitud
    ) {
      return res.status(400).json({ 
        ok: false,
        mensaje: 'Faltan campos obligatorios del evento' 
      });
    }

    // 📅 Validación de fechas (restricción de fechas pasadas)
    const validacionFechas = validarFechasEvento({ fechaInicio, fechaFin });
    if (!validacionFechas.valido) {
      logger.warn(`📅 Evento rechazado por fechas inválidas: ${validacionFechas.errores.join(', ')}`);
      return res.status(400).json({
        ok: false,
        mensaje: 'Fechas del evento no válidas',
        errores: validacionFechas.errores,
        detalle: generarMensajeError(validacionFechas.errores)
      });
    }

    // Log de advertencias si las hay (ej: modo testing)
    if (validacionFechas.advertencias.length > 0) {
      logger.info(`📅 Evento creado con advertencias: ${validacionFechas.advertencias.join(', ')}`);
    }

    const db = getFirestore();
    const eventosRef = db.collection('eventos');

    // Crear objeto del evento
    const nuevoEvento = {
      nombre,
      tipo,
      descripcion: descripcion || '',
      lugar,
      capacidadMaxima: capacidadMaxima || null,
      creadorId: req.user.id,
      coordenadas: {
        latitud: parseFloat(coordenadas.latitud),
        longitud: parseFloat(coordenadas.longitud),
        radio: coordenadas.radio || 100
      },
      politicasAsistencia: politicasAsistencia || {},
      estado: 'activo',
      participantesRegistrados: [],
      fechaCreacion: new Date(),
      fechaActualizacion: new Date()
    };

    // Manejar fechas y horas
    if (fechaInicio) nuevoEvento.fechaInicio = new Date(fechaInicio);
    if (fechaFin) nuevoEvento.fechaFin = new Date(fechaFin);
    if (duracionDias !== undefined) nuevoEvento.duracionDias = duracionDias;
    if (horaInicio !== undefined) nuevoEvento.horaInicio = horaInicio;
    if (horaFin !== undefined) nuevoEvento.horaFin = horaFin;
    if (duracionHoras !== undefined) nuevoEvento.duracionHoras = duracionHoras;

    // Calcular fecha fin si no está especificada
    if (!fechaFin && fechaInicio && duracionDias) {
      const fin = new Date(fechaInicio);
      fin.setDate(fin.getDate() + parseInt(duracionDias) - 1);
      nuevoEvento.fechaFin = fin;
    }

    // Calcular hora fin si no está especificada
    if (!horaFin && horaInicio && duracionHoras) {
      const [h, m = 0] = horaInicio.split(":" ).map(Number);
      const total = h * 60 + m + parseFloat(duracionHoras) * 60;
      const hf = Math.floor(total / 60) % 24;
      const mf = Math.round(total % 60);
      nuevoEvento.horaFin = `${String(hf).padStart(2, "0")}:${String(mf).padStart(2, "0")}`;
    }

    // Guardar en Firestore
    const docRef = await eventosRef.add(nuevoEvento);
    const eventoId = docRef.id;

    // Incrementar métrica de eventos
    try {
      const metricsRef = db.collection('metrics').doc('eventos');
      await metricsRef.set({
        count: db.FieldValue.increment(1),
        lastUpdated: new Date()
      }, { merge: true });
    } catch (metricError) {
      logger.warn('Error actualizando métrica de eventos:', metricError);
    }

    logger.info(`✅ Evento creado: ${nombre} por usuario ${req.user.id}`);

    // Enviar notificación push a estudiantes (asíncrono, no bloquear respuesta)
    setImmediate(async () => {
      try {
        await pushService.notifyNewEvent({
          id: eventoId,
          titulo: nombre,
          descripcion: descripcion || 'Nuevo evento disponible'
        });
        logger.info(`📱 Notificación de nuevo evento enviada para: ${nombre}`);
      } catch (pushError) {
        logger.warn('Error enviando notificación de nuevo evento:', pushError);
      }
    });

    res.status(201).json({
      ok: true,
      mensaje: 'Evento creado exitosamente',
      evento: {
        id: eventoId,
        ...nuevoEvento
      }
    });
  } catch (err) {
    logger.error('❌ Error creando evento:', err);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al crear evento',
      error: err.message
    });
  }
};


// Obtener todos los eventos con Firestore
exports.obtenerEventos = async (req, res) => {
  try {
    const db = getFirestore();
    const eventosSnapshot = await db.collection('eventos').get();
    
    const eventos = [];
    eventosSnapshot.forEach(doc => {
      const data = doc.data();
      
      // Convertir Timestamps a fechas si existen
      const fechaInicio = data.fechaInicio?.toDate ? data.fechaInicio.toDate() : data.fechaInicio;
      const fechaFin = data.fechaFin?.toDate ? data.fechaFin.toDate() : data.fechaFin;
      
      // ✅ Extraer horas de las fechas para compatibilidad con frontend
      const horaInicio = fechaInicio ? 
        `${fechaInicio.getHours().toString().padStart(2, '0')}:${fechaInicio.getMinutes().toString().padStart(2, '0')}` : 
        undefined;
      const horaFin = fechaFin ? 
        `${fechaFin.getHours().toString().padStart(2, '0')}:${fechaFin.getMinutes().toString().padStart(2, '0')}` : 
        undefined;
      
      eventos.push({
        id: doc.id,
        ...data,
        // Fechas convertidas
        fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion,
        fechaActualizacion: data.fechaActualizacion?.toDate ? data.fechaActualizacion.toDate() : data.fechaActualizacion,
        fechaInicio,
        fechaFin,
        // ✅ Horas extraídas para compatibilidad con frontend
        horaInicio,
        horaFin
      });
    });

    // Enriquecer con datos del creador si es necesario
    for (const evento of eventos) {
      if (evento.creadorId) {
        try {
          const usuarioDoc = await db.collection('usuarios').doc(evento.creadorId).get();
          if (usuarioDoc.exists) {
            const userData = usuarioDoc.data();
            evento.creador = {
              id: evento.creadorId,
              nombre: userData.nombre,
              correo: userData.correo,
              rol: userData.rol
            };
          }
        } catch (userError) {
          logger.warn(`Error obteniendo datos del creador ${evento.creadorId}:`, userError);
        }
      }
    }

    res.status(200).json({
      ok: true,
      eventos
    });
  } catch (err) {
    logger.error('❌ Error obteniendo eventos:', err);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener eventos',
      error: err.message
    });
  }
};
// Obtener evento por ID con Firestore
exports.obtenerEventoPorId = async (req, res) => {
  try {
    const db = getFirestore();
    const eventoDoc = await db.collection('eventos').doc(req.params.id).get();
    
    if (!eventoDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    const eventoData = eventoDoc.data();
    const evento = {
      id: eventoDoc.id,
      ...eventoData,
      // Convertir Timestamps a fechas
      fechaCreacion: eventoData.fechaCreacion?.toDate ? eventoData.fechaCreacion.toDate() : eventoData.fechaCreacion,
      fechaActualizacion: eventoData.fechaActualizacion?.toDate ? eventoData.fechaActualizacion.toDate() : eventoData.fechaActualizacion,
      fechaInicio: eventoData.fechaInicio?.toDate ? eventoData.fechaInicio.toDate() : eventoData.fechaInicio,
      fechaFin: eventoData.fechaFin?.toDate ? eventoData.fechaFin.toDate() : eventoData.fechaFin
    };

    // Obtener datos del creador
    if (evento.creadorId) {
      try {
        const usuarioDoc = await db.collection('usuarios').doc(evento.creadorId).get();
        if (usuarioDoc.exists) {
          const userData = usuarioDoc.data();
          evento.creador = {
            id: evento.creadorId,
            nombre: userData.nombre,
            correo: userData.correo,
            rol: userData.rol
          };
        }
      } catch (userError) {
        logger.warn(`Error obteniendo datos del creador:`, userError);
      }
    }

    res.status(200).json({
      ok: true,
      evento
    });
  } catch (err) {
    logger.error('❌ Error obteniendo evento por ID:', err);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al obtener el evento', 
      error: err.message 
    });
  }
};

// Actualizar un evento (solo profesor creador) con Firestore
exports.actualizarEvento = async (req, res) => {
  try {
    const db = getFirestore();
    const eventoDoc = await db.collection('eventos').doc(req.params.id).get();
    
    if (!eventoDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    const evento = eventoDoc.data();
    
    if (evento.estado === 'cancelado') {
      return res.status(400).json({ 
        ok: false,
        mensaje: 'No se puede actualizar un evento cancelado' 
      });
    }

    // Verificar permisos - solo el creador o admin puede modificar
    if (evento.creadorId !== req.user.id && req.user.rol !== 'admin') {
      return res.status(403).json({ 
        ok: false,
        mensaje: 'Solo puedes modificar tus propios eventos' 
      });
    }

    const {
      nombre,
      tipo,
      fechaInicio,
      fechaFin,
      duracionDias,
      horaInicio,
      horaFin,
      duracionHoras,
      lugar,
      descripcion,
      capacidadMaxima,
      coordenadas,
      politicasAsistencia,
      estado
    } = req.body;

    // Preparar objeto de actualización
    const updateData = {
      fechaActualizacion: new Date()
    };

    // Actualizar solo campos válidos
    if (nombre !== undefined) updateData.nombre = nombre;
    if (tipo !== undefined) updateData.tipo = tipo;
    if (lugar !== undefined) updateData.lugar = lugar;
    if (descripcion !== undefined) updateData.descripcion = descripcion;
    if (capacidadMaxima !== undefined) updateData.capacidadMaxima = capacidadMaxima;
    if (fechaInicio !== undefined) updateData.fechaInicio = new Date(fechaInicio);
    if (fechaFin !== undefined) updateData.fechaFin = new Date(fechaFin);
    if (duracionDias !== undefined) updateData.duracionDias = duracionDias;
    if (horaInicio !== undefined) updateData.horaInicio = horaInicio;
    if (horaFin !== undefined) updateData.horaFin = horaFin;
    if (duracionHoras !== undefined) updateData.duracionHoras = duracionHoras;
    if (estado !== undefined) updateData.estado = estado;

    // Manejar coordenadas
    if (coordenadas) {
      const newCoordenadas = { ...evento.coordenadas };
      if (coordenadas.latitud !== undefined) newCoordenadas.latitud = parseFloat(coordenadas.latitud);
      if (coordenadas.longitud !== undefined) newCoordenadas.longitud = parseFloat(coordenadas.longitud);
      if (coordenadas.radio !== undefined) newCoordenadas.radio = parseFloat(coordenadas.radio);
      updateData.coordenadas = newCoordenadas;
    }

    // Manejar políticas de asistencia
    if (politicasAsistencia) {
      updateData.politicasAsistencia = { 
        ...evento.politicasAsistencia, 
        ...politicasAsistencia 
      };
    }

    // Calcular fecha fin automáticamente si es necesario
    const newFechaInicio = updateData.fechaInicio || evento.fechaInicio;
    const newDuracionDias = updateData.duracionDias || evento.duracionDias;
    if (!updateData.fechaFin && newFechaInicio && newDuracionDias) {
      const fin = new Date(newFechaInicio);
      fin.setDate(fin.getDate() + parseInt(newDuracionDias) - 1);
      updateData.fechaFin = fin;
    }

    // Calcular hora fin automáticamente si es necesario
    const newHoraInicio = updateData.horaInicio || evento.horaInicio;
    const newDuracionHoras = updateData.duracionHoras || evento.duracionHoras;
    if (!updateData.horaFin && newHoraInicio && newDuracionHoras) {
      const [h, m = 0] = newHoraInicio.split(":").map(Number);
      const total = h * 60 + m + parseFloat(newDuracionHoras) * 60;
      const hf = Math.floor(total / 60) % 24;
      const mf = Math.round(total % 60);
      updateData.horaFin = `${String(hf).padStart(2, "0")}:${String(mf).padStart(2, "0")}`;
    }

    // Actualizar en Firestore
    await eventoDoc.ref.update(updateData);

    // Obtener evento actualizado
    const eventoActualizado = await eventoDoc.ref.get();
    const eventoData = eventoActualizado.data();

    logger.info(`✅ Evento actualizado: ${eventoData.nombre}`);

    res.status(200).json({ 
      ok: true,
      mensaje: 'Evento actualizado', 
      evento: {
        id: req.params.id,
        ...eventoData,
        // Convertir Timestamps a fechas
        fechaCreacion: eventoData.fechaCreacion?.toDate ? eventoData.fechaCreacion.toDate() : eventoData.fechaCreacion,
        fechaActualizacion: eventoData.fechaActualizacion?.toDate ? eventoData.fechaActualizacion.toDate() : eventoData.fechaActualizacion,
        fechaInicio: eventoData.fechaInicio?.toDate ? eventoData.fechaInicio.toDate() : eventoData.fechaInicio,
        fechaFin: eventoData.fechaFin?.toDate ? eventoData.fechaFin.toDate() : eventoData.fechaFin
      }
    });
  } catch (err) {
    logger.error('❌ Error actualizando evento:', err);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al actualizar evento', 
      error: err.message 
    });
  }
};


// Eliminar un evento (solo profesor creador o admin)
exports.eliminarEvento = async (req, res) => {
  try {
    const db = getFirestore();
    logger.info(`🗑️ DELETE: Intentando eliminar evento ID: ${req.params.id}`);
    logger.info(`👤 Usuario solicitando: ${req.user.id} (${req.user.rol})`);
    
    const eventoDoc = await db.collection('eventos').doc(req.params.id).get();
    
    if (!eventoDoc.exists) {
      logger.warn(`📋 Evento no encontrado: ${req.params.id}`);
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    const evento = eventoDoc.data();
    logger.info(`📋 Evento encontrado: ${evento.nombre} (estado: ${evento.estado})`);
    
    // Verificar permisos - solo el creador o admin puede eliminar
    if (evento.creadorId !== req.user.id && req.user.rol !== 'admin') {
      return res.status(403).json({ 
        ok: false,
        mensaje: 'Solo puedes eliminar tus propios eventos' 
      });
    }

    // ✅ NUEVA RESTRICCIÓN: No permitir eliminar eventos activos
    if (evento.estado === 'En proceso') {
      return res.status(400).json({ 
        ok: false,
        mensaje: 'No se puede eliminar un evento en proceso. Los estudiantes están registrando asistencia.' 
      });
    }

    if (evento.estado === 'En espera') {
      return res.status(400).json({ 
        ok: false,
        mensaje: 'No se puede eliminar un evento en espera. El evento continuará mañana.' 
      });
    }

    // Eliminación real (no soft delete)
    await eventoDoc.ref.delete();

    // Decrementar métrica de eventos
    try {
      const metricsRef = db.collection('metrics').doc('eventos');
      await metricsRef.set({
        count: db.FieldValue.increment(-1),
        lastUpdated: new Date()
      }, { merge: true });
    } catch (metricError) {
      logger.warn('Error actualizando métrica de eventos:', metricError);
    }

    logger.info(`✅ Evento eliminado permanentemente: ${evento.nombre}`);
    
    res.status(200).json({ 
      ok: true,
      mensaje: 'Evento eliminado permanentemente' 
    });
  } catch (err) {
    res.status(500).json({ mensaje: 'Error al eliminar evento', error: err.message });
  }
};

// Finalizar un evento y generar reporte PDF
exports.finalizarEvento = async (req, res) => {
  try {
    const db = getFirestore();
    const eventoDoc = await db.collection('eventos').doc(req.params.id).get();
    
    if (!eventoDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    const evento = eventoDoc.data();
    
    if (evento.estado !== 'activo') {
      return res.status(400).json({ 
        ok: false,
        mensaje: 'Solo se pueden finalizar eventos activos' 
      });
    }

    // Verificar permisos - solo el creador o admin puede finalizar
    if (evento.creadorId !== req.user.id && req.user.rol !== 'admin') {
      return res.status(403).json({ 
        ok: false,
        mensaje: 'Solo puedes finalizar tus propios eventos' 
      });
    }

    // Obtener métricas desde Firestore
    let metrics = [];
    try {
      const metricsSnapshot = await db.collection('metrics').get();
      metricsSnapshot.forEach(doc => {
        metrics.push({ id: doc.id, ...doc.data() });
      });
    } catch (metricsError) {
      logger.warn('Error obteniendo métricas:', metricsError);
    }

    const pdfBase64 = await generateEventPDFBase64({ id: req.params.id, ...evento }, metrics);

    if (!pdfBase64) {
      return res.status(500).json({ 
        ok: false,
        mensaje: 'No se pudo generar el PDF del evento' 
      });
    }

    // Actualizar evento como finalizado
    await eventoDoc.ref.update({
      estado: 'finalizado',
      reportePDF: pdfBase64,
      fechaActualizacion: new Date()
    });

    logger.info(`✅ Evento finalizado: ${evento.nombre}`);

    res.status(200).json({ 
      ok: true,
      mensaje: 'Evento finalizado', 
      pdfBase64 
    });
  } catch (err) {
    res.status(500).json({ mensaje: 'Error al finalizar evento', error: err.message });
  }
};

// Obtener eventos creados por el profesor/admin con Firestore
exports.obtenerMisEventos = async (req, res) => {
  try {
    const { estado } = req.query;
    const db = getFirestore();
    
    let query = db.collection('eventos').where('creadorId', '==', req.user.id);
    
    if (estado) {
      query = query.where('estado', '==', estado);
    }

    const eventosSnapshot = await query.get();
    const eventos = [];
    
    eventosSnapshot.forEach(doc => {
      const data = doc.data();
      
      // Convertir Timestamps a fechas
      const fechaInicio = data.fechaInicio?.toDate ? data.fechaInicio.toDate() : data.fechaInicio;
      const fechaFin = data.fechaFin?.toDate ? data.fechaFin.toDate() : data.fechaFin;
      
      // ✅ Extraer horas de las fechas para compatibilidad con frontend
      const horaInicio = fechaInicio ? 
        `${fechaInicio.getHours().toString().padStart(2, '0')}:${fechaInicio.getMinutes().toString().padStart(2, '0')}` : 
        undefined;
      const horaFin = fechaFin ? 
        `${fechaFin.getHours().toString().padStart(2, '0')}:${fechaFin.getMinutes().toString().padStart(2, '0')}` : 
        undefined;
      
      eventos.push({
        id: doc.id,
        ...data,
        // Fechas convertidas
        fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion,
        fechaActualizacion: data.fechaActualizacion?.toDate ? data.fechaActualizacion.toDate() : data.fechaActualizacion,
        fechaInicio,
        fechaFin,
        // ✅ Horas extraídas para compatibilidad con frontend
        horaInicio,
        horaFin
      });
    });

    // ✅ DEBUG: Log detallado de eventos para investigar problema de frontend
    if (eventos.length > 0) {
      logger.info(`🔍 DEBUG - Evento ejemplo enviado al frontend:`);
      const eventoEjemplo = eventos[0];
      logger.info(`🔍   - Título: ${eventoEjemplo.titulo || eventoEjemplo.nombre}`);
      logger.info(`🔍   - Lugar: ${eventoEjemplo.lugar}`);
      logger.info(`🔍   - fechaInicio: ${eventoEjemplo.fechaInicio} (tipo: ${typeof eventoEjemplo.fechaInicio})`);
      logger.info(`🔍   - fechaFin: ${eventoEjemplo.fechaFin} (tipo: ${typeof eventoEjemplo.fechaFin})`);
      logger.info(`🔍   - horaInicio: ${eventoEjemplo.horaInicio}`);
      logger.info(`🔍   - horaFin: ${eventoEjemplo.horaFin}`);
      logger.info(`🔍   - coordenadas: ${JSON.stringify(eventoEjemplo.coordenadas)}`);
      logger.info(`🔍   - latitud: ${eventoEjemplo.latitud}`);
      logger.info(`🔍   - longitud: ${eventoEjemplo.longitud}`);
      logger.info(`🔍   - radio: ${eventoEjemplo.radio}`);
    }
    
    logger.info(`✅ Obtenidos ${eventos.length} eventos del profesor ${req.user.id}`);

    res.status(200).json({
      ok: true,
      eventos
    });
  } catch (err) {
    logger.error('❌ Error obteniendo mis eventos:', err);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al obtener mis eventos', 
      error: err.message 
    });
  }
};

// Generar PDF del evento con métricas y gráficos
exports.generarReporteEvento = async (req, res) => {
  try {
    const db = getFirestore();
    const eventoDoc = await db.collection('eventos').doc(req.params.id).get();
    
    if (!eventoDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    const evento = { id: eventoDoc.id, ...eventoDoc.data() };

    // Contar asistencias desde Firestore
    let totalAsistentes = 0;
    try {
      const asistenciasSnapshot = await db.collection('asistencias')
        .where('eventoId', '==', req.params.id)
        .get();
      totalAsistentes = asistenciasSnapshot.size;
    } catch (asistenciaError) {
      logger.warn('Error contando asistencias:', asistenciaError);
    }

    const promedioAsistencia = evento.duracionDias
      ? totalAsistentes / evento.duracionDias
      : totalAsistentes;

    const grafico = await crearGraficoBarras({
      labels: ['Asistentes', 'Promedio'],
      values: [totalAsistentes, promedioAsistencia],
      label: 'Asistencia'
    });

    const pdfBuffer = await generarPDFEvento({
      evento,
      totalAsistentes,
      promedioAsistencia,
      grafico
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename=evento-reporte.pdf');
    res.send(pdfBuffer);
  } catch (err) {
    res.status(500).json({ mensaje: 'Error al generar el reporte', error: err.message });
  }
};

// ==========================================
// 🎯 SISTEMA DE PRE-REGISTRO DE ESTUDIANTES
// ==========================================

// Pre-registrar estudiante en evento
exports.preRegistrarEstudiante = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const estudianteId = req.user.id;
    const db = getFirestore();
    
    // Verificar que el evento existe
    const eventoDoc = await db.collection('eventos').doc(eventoId).get();
    if (!eventoDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    const evento = eventoDoc.data();
    
    // Verificar que el evento permite pre-registro
    if (!['programado', 'activo'].includes(evento.estado)) {
      return res.status(400).json({ 
        ok: false,
        mensaje: 'No puedes pre-registrarte en este evento' 
      });
    }

    // Verificar si ya está pre-registrado
    const preRegistrosSnapshot = await db.collection('preRegistros')
      .where('eventoId', '==', eventoId)
      .where('estudianteId', '==', estudianteId)
      .where('estado', '==', 'activo')
      .get();

    if (!preRegistrosSnapshot.empty) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Ya estás pre-registrado en este evento'
      });
    }

    // Crear pre-registro
    const nuevoPreRegistro = {
      eventoId,
      estudianteId,
      fechaPreRegistro: new Date(),
      estado: 'activo', // activo, cancelado
      notificacionEnviada: false,
      fechaCreacion: new Date()
    };

    const preRegistroRef = await db.collection('preRegistros').add(nuevoPreRegistro);
    
    // Actualizar contador en evento
    try {
      await eventoDoc.ref.update({
        preRegistrados: db.FieldValue.increment(1),
        fechaActualizacion: new Date()
      });
    } catch (updateError) {
      logger.warn('Error actualizando contador de pre-registrados:', updateError);
    }

    logger.info(`✅ Pre-registro creado: Estudiante ${estudianteId} en evento ${eventoId}`);

    res.status(201).json({
      ok: true,
      mensaje: 'Pre-registro exitoso. Recibirás una notificación 5 minutos antes del evento',
      preRegistro: {
        id: preRegistroRef.id,
        ...nuevoPreRegistro
      }
    });

  } catch (error) {
    logger.error('❌ Error en pre-registro:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al realizar pre-registro',
      error: error.message
    });
  }
};

// Cancelar pre-registro
exports.cancelarPreRegistro = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const estudianteId = req.user.id;
    const db = getFirestore();
    
    // Buscar pre-registro activo
    const preRegistrosSnapshot = await db.collection('preRegistros')
      .where('eventoId', '==', eventoId)
      .where('estudianteId', '==', estudianteId)
      .where('estado', '==', 'activo')
      .get();

    if (preRegistrosSnapshot.empty) {
      return res.status(404).json({
        ok: false,
        mensaje: 'No tienes un pre-registro activo en este evento'
      });
    }

    // Cancelar pre-registro
    const preRegistroDoc = preRegistrosSnapshot.docs[0];
    await preRegistroDoc.ref.update({
      estado: 'cancelado',
      fechaCancelacion: new Date(),
      fechaActualizacion: new Date()
    });

    // Actualizar contador en evento
    try {
      const eventoDoc = await db.collection('eventos').doc(eventoId).get();
      if (eventoDoc.exists) {
        await eventoDoc.ref.update({
          preRegistrados: db.FieldValue.increment(-1),
          fechaActualizacion: new Date()
        });
      }
    } catch (updateError) {
      logger.warn('Error actualizando contador de pre-registrados:', updateError);
    }

    logger.info(`❌ Pre-registro cancelado: Estudiante ${estudianteId} en evento ${eventoId}`);

    res.json({
      ok: true,
      mensaje: 'Pre-registro cancelado exitosamente'
    });

  } catch (error) {
    logger.error('❌ Error cancelando pre-registro:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al cancelar pre-registro',
      error: error.message
    });
  }
};

// Obtener pre-registros del estudiante
exports.obtenerMisPreRegistros = async (req, res) => {
  try {
    const estudianteId = req.user.id;
    const db = getFirestore();
    
    // Obtener pre-registros activos del estudiante
    const preRegistrosSnapshot = await db.collection('preRegistros')
      .where('estudianteId', '==', estudianteId)
      .where('estado', '==', 'activo')
      .get();

    const preRegistros = [];
    
    for (const doc of preRegistrosSnapshot.docs) {
      const preRegistroData = doc.data();
      
      // Obtener datos del evento
      try {
        const eventoDoc = await db.collection('eventos').doc(preRegistroData.eventoId).get();
        if (eventoDoc.exists) {
          const eventoData = eventoDoc.data();
          
          preRegistros.push({
            id: doc.id,
            ...preRegistroData,
            evento: {
              id: preRegistroData.eventoId,
              nombre: eventoData.nombre,
              fechaInicio: eventoData.fechaInicio,
              horaInicio: eventoData.horaInicio,
              ubicacion: eventoData.ubicacion,
              estado: eventoData.estado
            },
            fechaPreRegistro: preRegistroData.fechaPreRegistro?.toDate ? 
              preRegistroData.fechaPreRegistro.toDate() : preRegistroData.fechaPreRegistro
          });
        }
      } catch (eventoError) {
        logger.warn(`Error obteniendo evento ${preRegistroData.eventoId}:`, eventoError);
      }
    }

    res.json({
      ok: true,
      preRegistros,
      total: preRegistros.length
    });

  } catch (error) {
    logger.error('❌ Error obteniendo pre-registros:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener pre-registros',
      error: error.message
    });
  }
};

// Obtener estudiantes pre-registrados en un evento (para profesors)
exports.obtenerPreRegistrados = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const db = getFirestore();
    
    // Verificar que el evento existe
    const eventoDoc = await db.collection('eventos').doc(eventoId).get();
    if (!eventoDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    // Obtener pre-registros del evento
    const preRegistrosSnapshot = await db.collection('preRegistros')
      .where('eventoId', '==', eventoId)
      .where('estado', '==', 'activo')
      .get();

    const preRegistrados = [];
    
    for (const doc of preRegistrosSnapshot.docs) {
      const preRegistroData = doc.data();
      
      // Obtener datos del estudiante
      try {
        const estudianteDoc = await db.collection('usuarios').doc(preRegistroData.estudianteId).get();
        if (estudianteDoc.exists) {
          const estudianteData = estudianteDoc.data();
          
          preRegistrados.push({
            id: doc.id,
            estudianteId: preRegistroData.estudianteId,
            estudiante: {
              nombre: estudianteData.nombre,
              correo: estudianteData.correo
            },
            fechaPreRegistro: preRegistroData.fechaPreRegistro?.toDate ? 
              preRegistroData.fechaPreRegistro.toDate() : preRegistroData.fechaPreRegistro,
            notificacionEnviada: preRegistroData.notificacionEnviada
          });
        }
      } catch (estudianteError) {
        logger.warn(`Error obteniendo estudiante ${preRegistroData.estudianteId}:`, estudianteError);
      }
    }

    res.json({
      ok: true,
      evento: {
        id: eventoId,
        nombre: eventoDoc.data().nombre
      },
      preRegistrados,
      total: preRegistrados.length
    });

  } catch (error) {
    logger.error('❌ Error obteniendo pre-registrados:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener pre-registrados',
      error: error.message
    });
  }
};

// ===== FUNCIONES ADMIN =====

// Obtener todos los eventos con información del creador (solo admin)
exports.obtenerTodosLosEventos = async (req, res) => {
  try {
    if (req.user.rol !== 'admin') {
      return res.status(403).json({
        ok: false,
        mensaje: 'Solo los administradores pueden ver todos los eventos'
      });
    }

    const { estado, fechaDesde, fechaHasta, creador, tipo } = req.query;
    const db = getFirestore();

    let query = db.collection('eventos');

    // Aplicar filtros si no hay limitaciones de Firestore
    if (estado) {
      query = query.where('estado', '==', estado);
    }

    const snapshot = await query.orderBy('fechaCreacion', 'desc').get();
    let eventos = [];

    for (const doc of snapshot.docs) {
      const data = doc.data();
      
      // Aplicar filtros manuales para evitar limitaciones de índices
      if (fechaDesde && data.fechaInicio && new Date(data.fechaInicio) < new Date(fechaDesde)) continue;
      if (fechaHasta && data.fechaFin && new Date(data.fechaFin) > new Date(fechaHasta)) continue;
      if (creador && data.creadorId !== creador) continue;
      if (tipo && data.tipo !== tipo) continue;
      
      // Obtener información del creador
      let creadorInfo = null;
      try {
        const creadorDoc = await db.collection('usuarios').doc(data.creadorId).get();
        if (creadorDoc.exists) {
          const creadorData = creadorDoc.data();
          creadorInfo = {
            id: data.creadorId,
            nombre: creadorData.nombre,
            correo: creadorData.correo,
            rol: creadorData.rol
          };
        }
      } catch (creadorError) {
        logger.warn(`Error obteniendo creador ${data.creadorId}:`, creadorError);
      }

      eventos.push({
        id: doc.id,
        nombre: data.nombre,
        tipo: data.tipo,
        lugar: data.lugar,
        descripcion: data.descripcion,
        estado: data.estado,
        fechaInicio: data.fechaInicio?.toDate ? data.fechaInicio.toDate() : data.fechaInicio,
        fechaFin: data.fechaFin?.toDate ? data.fechaFin.toDate() : data.fechaFin,
        fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion,
        creador: creadorInfo,
        participantesRegistrados: data.participantesRegistrados?.length || 0,
        coordenadas: data.coordenadas
      });
    }

    res.json({
      ok: true,
      eventos,
      total: eventos.length,
      filtros: { estado, fechaDesde, fechaHasta, creador, tipo }
    });

  } catch (error) {
    logger.error('❌ Error obteniendo todos los eventos:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener eventos',
      error: error.message
    });
  }
};

// Eliminar cualquier evento (solo admin) - Forzado
exports.eliminarEventoAdmin = async (req, res) => {
  try {
    if (req.user.rol !== 'admin') {
      return res.status(403).json({
        ok: false,
        mensaje: 'Solo los administradores pueden forzar la eliminación de eventos'
      });
    }

    const { id } = req.params;
    const { forzar } = req.body;

    const db = getFirestore();
    const eventoDoc = await db.collection('eventos').doc(id).get();
    
    if (!eventoDoc.exists) {
      return res.status(404).json({
        ok: false,
        mensaje: 'Evento no encontrado'
      });
    }

    const evento = eventoDoc.data();

    // Admin puede eliminar cualquier evento, incluso activos si usa forzar=true
    if (evento.estado === 'En proceso' && !forzar) {
      return res.status(400).json({
        ok: false,
        mensaje: 'El evento está en proceso. Use forzar=true para eliminarlo de todas formas'
      });
    }

    // Eliminación real
    await eventoDoc.ref.delete();

    logger.info(`✅ Admin ${req.user.id} eliminó evento ${evento.nombre} (ID: ${id})`);
    
    res.json({
      ok: true,
      mensaje: `Evento "${evento.nombre}" eliminado permanentemente por administrador`
    });

  } catch (error) {
    logger.error('❌ Error en eliminación admin:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al eliminar evento',
      error: error.message
    });
  }
};

// ==========================================
// 🌍 NUEVOS ENDPOINTS PARA FRONTEND FLUTTER
// ==========================================

// Obtener eventos por proximidad geográfica
exports.obtenerEventosPorProximidad = async (req, res) => {
  try {
    const { lat, lng, radius } = req.query;

    if (!lat || !lng || !radius) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Parámetros requeridos: lat, lng, radius'
      });
    }

    const latitud = parseFloat(lat);
    const longitud = parseFloat(lng);
    const radiusKm = parseFloat(radius);

    const db = getFirestore();
    const eventosSnapshot = await db.collection('eventos')
      .where('estado', 'in', ['Programado', 'En proceso'])
      .get();

    const eventosProximos = [];

    eventosSnapshot.forEach(doc => {
      const evento = doc.data();
      const eventoLat = evento.coordenadas?.latitud;
      const eventoLng = evento.coordenadas?.longitud;

      if (eventoLat && eventoLng) {
        const distancia = calcularDistanciaHaversine(latitud, longitud, eventoLat, eventoLng);
        
        if (distancia <= radiusKm) {
          eventosProximos.push({
            id: doc.id,
            ...evento,
            distanciaKm: Math.round(distancia * 100) / 100
          });
        }
      }
    });

    // Ordenar por proximidad
    eventosProximos.sort((a, b) => a.distanciaKm - b.distanciaKm);

    logger.info(`📍 Encontrados ${eventosProximos.length} eventos cerca de [${latitud}, ${longitud}] en radio ${radiusKm}km`);

    res.json({
      ok: true,
      eventos: eventosProximos,
      coordenadasBusqueda: { latitud, longitud },
      radioBusquedaKm: radiusKm
    });

  } catch (error) {
    logger.error('❌ Error buscando eventos por proximidad:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al buscar eventos por proximidad',
      error: error.message
    });
  }
};

// Búsqueda avanzada de eventos con filtros
exports.buscarEventosAvanzada = async (req, res) => {
  try {
    const { 
      titleKeywords,
      descriptionKeywords,
      locationKeywords,
      filters,
      nearLocation,
      proximityRadiusKm 
    } = req.body;

    const db = getFirestore();
    let query = db.collection('eventos');

    // Aplicar filtros básicos
    if (filters?.statusFilter) {
      query = query.where('estado', '==', filters.statusFilter);
    }

    if (filters?.typeFilter) {
      query = query.where('tipo', '==', filters.typeFilter);
    }

    if (filters?.startDateFilter) {
      query = query.where('fechaInicio', '>=', new Date(filters.startDateFilter));
    }

    if (filters?.endDateFilter) {
      query = query.where('fechaInicio', '<=', new Date(filters.endDateFilter));
    }

    const eventosSnapshot = await query.get();
    let eventosEncontrados = [];

    eventosSnapshot.forEach(doc => {
      const evento = doc.data();
      let matchScore = 0;

      // Búsqueda por palabras clave en título
      if (titleKeywords && evento.nombre) {
        const titleMatch = evento.nombre.toLowerCase().includes(titleKeywords.toLowerCase());
        if (titleMatch) matchScore += 3;
      }

      // Búsqueda por palabras clave en descripción
      if (descriptionKeywords && evento.descripcion) {
        const descMatch = evento.descripcion.toLowerCase().includes(descriptionKeywords.toLowerCase());
        if (descMatch) matchScore += 2;
      }

      // Búsqueda por palabras clave en ubicación
      if (locationKeywords && evento.lugar) {
        const locationMatch = evento.lugar.toLowerCase().includes(locationKeywords.toLowerCase());
        if (locationMatch) matchScore += 2;
      }

      // Filtro por proximidad geográfica
      if (nearLocation && proximityRadiusKm && evento.coordenadas) {
        const distancia = calcularDistanciaHaversine(
          nearLocation.latitude,
          nearLocation.longitude,
          evento.coordenadas.latitud,
          evento.coordenadas.longitud
        );
        
        if (distancia <= proximityRadiusKm) {
          matchScore += 1;
          evento.distanciaKm = Math.round(distancia * 100) / 100;
        } else if (nearLocation) {
          return; // Excluir eventos fuera del radio
        }
      }

      // Solo incluir eventos con algún match
      if (matchScore > 0 || (!titleKeywords && !descriptionKeywords && !locationKeywords && !nearLocation)) {
        eventosEncontrados.push({
          id: doc.id,
          ...evento,
          matchScore
        });
      }
    });

    // Ordenar por relevancia y proximidad
    eventosEncontrados.sort((a, b) => {
      if (a.matchScore !== b.matchScore) {
        return b.matchScore - a.matchScore; // Mayor relevancia primero
      }
      if (a.distanciaKm !== undefined && b.distanciaKm !== undefined) {
        return a.distanciaKm - b.distanciaKm; // Menor distancia primero
      }
      return 0;
    });

    // Limitar resultados si se especifica
    if (filters?.maxResults) {
      eventosEncontrados = eventosEncontrados.slice(0, filters.maxResults);
    }

    logger.info(`🔍 Búsqueda avanzada: ${eventosEncontrados.length} eventos encontrados`);

    res.json({
      ok: true,
      matchingEvents: eventosEncontrados,
      totalResultsCount: eventosEncontrados.length,
      hasMoreResults: filters?.maxResults ? eventosEncontrados.length >= filters.maxResults : false,
      searchQueryHash: require('crypto').createHash('md5').update(JSON.stringify(req.body)).digest('hex')
    });

  } catch (error) {
    logger.error('❌ Error en búsqueda avanzada:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error en búsqueda avanzada',
      error: error.message
    });
  }
};

// Obtener estadísticas de un evento
exports.obtenerEstadisticasEvento = async (req, res) => {
  try {
    const { id } = req.params;
    const db = getFirestore();

    // Verificar que el evento existe
    const eventoDoc = await db.collection('eventos').doc(id).get();
    if (!eventoDoc.exists) {
      return res.status(404).json({
        ok: false,
        mensaje: 'Evento no encontrado'
      });
    }

    const evento = eventoDoc.data();

    // Verificar permisos (solo creador o admin)
    if (req.user.rol !== 'admin' && evento.creadorId !== req.user.id) {
      return res.status(403).json({
        ok: false,
        mensaje: 'Sin permisos para ver estadísticas de este evento'
      });
    }

    // Obtener pre-registros
    const preRegistrosSnapshot = await db.collection('preRegistros')
      .where('eventoId', '==', id)
      .get();

    // Obtener asistencias
    const asistenciasSnapshot = await db.collection('asistencias')
      .where('eventoId', '==', id)
      .get();

    let totalRegistrations = 0;
    let actualAttendees = 0;
    const attendanceByTimeSlot = {};
    const topParticipants = [];

    // Contar registros y participantes
    const participantesMap = new Map();

    preRegistrosSnapshot.forEach(doc => {
      const preRegistro = doc.data();
      if (preRegistro.estado === 'activo') {
        totalRegistrations++;
        
        if (!participantesMap.has(preRegistro.estudianteId)) {
          participantesMap.set(preRegistro.estudianteId, {
            participantUserId: preRegistro.estudianteId,
            participantName: preRegistro.nombreEstudiante || 'N/A',
            participantEmail: preRegistro.correoEstudiante || 'N/A',
            registrationDate: preRegistro.fechaCreacion?.toDate() || new Date(),
            participantStatus: 'registered'
          });
        }
      }
    });

    asistenciasSnapshot.forEach(doc => {
      const asistencia = doc.data();
      if (asistencia.estado === 'presente') {
        actualAttendees++;
        
        // Actualizar estado del participante
        if (participantesMap.has(asistencia.estudianteId)) {
          participantesMap.get(asistencia.estudianteId).participantStatus = 'attended';
        }

        // Agrupar por franja horaria
        const hora = new Date(asistencia.fechaRegistro?.toDate()).getHours();
        const franjaHoraria = `${hora}:00-${hora + 1}:00`;
        attendanceByTimeSlot[franjaHoraria] = (attendanceByTimeSlot[franjaHoraria] || 0) + 1;
      }
    });

    const attendanceRate = totalRegistrations > 0 ? 
      Math.round((actualAttendees / totalRegistrations) * 100 * 100) / 100 : 0;

    const participantsList = Array.from(participantesMap.values());

    logger.info(`📊 Estadísticas evento ${evento.nombre}: ${actualAttendees}/${totalRegistrations} (${attendanceRate}%)`);

    res.json({
      ok: true,
      estadisticas: {
        totalRegistrations,
        actualAttendees,
        attendanceRate,
        attendanceByTimeSlot,
        topParticipants: participantsList
      }
    });

  } catch (error) {
    logger.error('❌ Error obteniendo estadísticas:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener estadísticas del evento',
      error: error.message
    });
  }
};

// Actualizar estado de un evento
exports.actualizarEstadoEvento = async (req, res) => {
  try {
    const { id } = req.params;
    const { newStatus } = req.body;

    if (!newStatus) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Estado requerido: newStatus'
      });
    }

    const estadosValidos = ['Programado', 'En proceso', 'Finalizado', 'Cancelado'];
    if (!estadosValidos.includes(newStatus)) {
      return res.status(400).json({
        ok: false,
        mensaje: `Estado inválido. Estados válidos: ${estadosValidos.join(', ')}`
      });
    }

    const db = getFirestore();
    const eventoDoc = await db.collection('eventos').doc(id).get();
    
    if (!eventoDoc.exists) {
      return res.status(404).json({
        ok: false,
        mensaje: 'Evento no encontrado'
      });
    }

    const evento = eventoDoc.data();

    // Verificar permisos
    if (req.user.rol !== 'admin' && evento.creadorId !== req.user.id) {
      return res.status(403).json({
        ok: false,
        mensaje: 'Sin permisos para modificar este evento'
      });
    }

    // Validar transiciones de estado
    const estadoActual = evento.estado;
    const transicionesValidas = {
      'Programado': ['En proceso', 'Cancelado'],
      'En proceso': ['Finalizado', 'Cancelado'],
      'Finalizado': [], // No se puede cambiar desde finalizado
      'Cancelado': ['Programado'] // Solo se puede reactivar
    };

    if (!transicionesValidas[estadoActual]?.includes(newStatus)) {
      return res.status(400).json({
        ok: false,
        mensaje: `Transición inválida de "${estadoActual}" a "${newStatus}"`
      });
    }

    // Actualizar estado
    await eventoDoc.ref.update({
      estado: newStatus,
      fechaActualizacion: new Date()
    });

    logger.info(`🔄 Estado evento ${evento.nombre} cambiado de "${estadoActual}" a "${newStatus}" por ${req.user.correo}`);

    res.json({
      ok: true,
      mensaje: `Estado del evento actualizado a "${newStatus}"`,
      newStatus,
      eventoId: id
    });

  } catch (error) {
    logger.error('❌ Error actualizando estado:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al actualizar estado del evento',
      error: error.message
    });
  }
};

// Obtener eventos disponibles para un estudiante
exports.obtenerEventosDisponiblesEstudiante = async (req, res) => {
  try {
    const { userId, lat, lng } = req.query;
    const estudianteId = userId || req.user.id;

    const db = getFirestore();
    
    // Obtener eventos activos
    const eventosSnapshot = await db.collection('eventos')
      .where('estado', 'in', ['Programado', 'En proceso'])
      .get();

    // Obtener pre-registros del estudiante
    const preRegistrosSnapshot = await db.collection('preRegistros')
      .where('estudianteId', '==', estudianteId)
      .where('estado', '==', 'activo')
      .get();

    const eventosRegistrados = new Set();
    preRegistrosSnapshot.forEach(doc => {
      eventosRegistrados.add(doc.data().eventoId);
    });

    const eventosDisponibles = [];
    const now = new Date();

    eventosSnapshot.forEach(doc => {
      const evento = doc.data();
      const eventoId = doc.id;
      
      // Verificar si el evento no ha empezado aún o está en proceso
      const fechaInicio = evento.fechaInicio?.toDate() || new Date(evento.fechaInicio);
      const fechaFin = evento.fechaFin?.toDate() || new Date(evento.fechaFin);
      
      // Evento disponible si:
      // 1. No está registrado
      // 2. Aún no ha terminado
      // 3. Tiene capacidad disponible (si aplica)
      if (!eventosRegistrados.has(eventoId) && fechaFin > now) {
        
        let eventoConDistancia = {
          id: eventoId,
          ...evento,
          yaRegistrado: false,
          capacidadDisponible: true
        };

        // Verificar capacidad
        if (evento.capacidadMaxima) {
          const registrosCount = evento.registrosCount || 0;
          eventoConDistancia.capacidadDisponible = registrosCount < evento.capacidadMaxima;
        }

        // Calcular distancia si se proporcionan coordenadas
        if (lat && lng && evento.coordenadas) {
          const distancia = calcularDistanciaHaversine(
            parseFloat(lat),
            parseFloat(lng),
            evento.coordenadas.latitud,
            evento.coordenadas.longitud
          );
          eventoConDistancia.distanciaKm = Math.round(distancia * 100) / 100;
        }

        eventosDisponibles.push(eventoConDistancia);
      }
    });

    // Ordenar por fecha de inicio más próxima, luego por distancia
    eventosDisponibles.sort((a, b) => {
      const fechaA = a.fechaInicio?.toDate() || new Date(a.fechaInicio);
      const fechaB = b.fechaInicio?.toDate() || new Date(b.fechaInicio);
      
      if (fechaA.getTime() !== fechaB.getTime()) {
        return fechaA - fechaB;
      }
      
      if (a.distanciaKm !== undefined && b.distanciaKm !== undefined) {
        return a.distanciaKm - b.distanciaKm;
      }
      
      return 0;
    });

    logger.info(`📱 Estudiante ${estudianteId}: ${eventosDisponibles.length} eventos disponibles`);

    res.json({
      ok: true,
      eventos: eventosDisponibles,
      totalEventos: eventosDisponibles.length,
      estudianteId
    });

  } catch (error) {
    logger.error('❌ Error obteniendo eventos disponibles:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al obtener eventos disponibles',
      error: error.message
    });
  }
};

// ==========================================
// 🧮 UTILIDADES DE CÁLCULO
// ==========================================

// Calcular distancia usando fórmula Haversine
function calcularDistanciaHaversine(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radio de la Tierra en kilómetros
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// ==========================================
// 🕐 FUNCIONES PARA TRANSICIÓN AUTOMÁTICA DE EVENTOS
// ==========================================

// Función para verificar automáticamente eventos que deben finalizar
exports.verificarEventosFinalizados = async () => {
  try {
    const ahora = new Date();
    const horaActual = ahora.toTimeString().substring(0, 5);
    const fechaHoy = ahora.toISOString().split("T")[0];
    
    logger.info(`🕐 Verificando eventos que deben finalizar (${fechaHoy} ${horaActual})`);

    const db = getFirestore();
    
    // Buscar eventos activos que ya deberían haber terminado
    const eventosSnapshot = await db.collection('eventos')
      .where('estado', '==', 'activo')
      .get();

    let eventosFinalizados = 0;

    for (const eventoDoc of eventosSnapshot.docs) {
      const evento = eventoDoc.data();
      
      // Verificar si el evento ya debería haber terminado
      const fechaEvento = evento.fechaFin?.toDate() || new Date(evento.fechaFin);
      const horaFin = evento.horaFin;
      
      // Si tiene fecha fin y ya pasó
      if (fechaEvento && fechaEvento < ahora) {
        await eventoDoc.ref.update({
          estado: 'finalizado',
          fechaActualizacion: ahora
        });
        
        eventosFinalizados++;
        logger.info(`📅 Evento finalizado automáticamente: ${evento.nombre} (${eventoDoc.id})`);
        continue;
      }

      // Si es evento del día de hoy y ya pasó la hora de fin
      if (evento.fechaInicio) {
        const fechaInicio = evento.fechaInicio?.toDate() || new Date(evento.fechaInicio);
        const fechaInicioStr = fechaInicio.toISOString().split("T")[0];
        
        if (fechaInicioStr === fechaHoy && horaFin && horaFin <= horaActual) {
          await eventoDoc.ref.update({
            estado: 'finalizado',
            fechaActualizacion: ahora
          });
          
          eventosFinalizados++;
          logger.info(`⏰ Evento finalizado por horario: ${evento.nombre} (${eventoDoc.id})`);
        }
      }
    }

    logger.info(`✅ Verificación completada: ${eventosFinalizados} eventos finalizados automáticamente`);
    return eventosFinalizados;

  } catch (error) {
    logger.error('❌ Error verificando eventos finalizados:', error);
    return 0;
  }
};
