// src/controllers/justificacion.controller.js
// Controlador de justificaciones híbrido con Firestore

const { getFirestore } = require('../config/firestore');
const { pushService } = require('../services/push.service');
const logger = require('../config/logger');

// Función para validar links de Word Online
const validarDocumentosWordOnline = (documentos) => {
  if (!documentos || documentos.length === 0) {
    return { valido: true, mensaje: '' };
  }

  const wordOnlinePatterns = [
    /^https:\/\/.*\.office\.com\/.*$/i,
    /^https:\/\/onedrive\.live\.com\/.*$/i,
    /^https:\/\/.*\.sharepoint\.com\/.*$/i,
    /^https:\/\/.*-my\.sharepoint\.com\/.*$/i
  ];

  for (const doc of documentos) {
    if (typeof doc === 'string') {
      // Si es string, asumimos que es la URL directamente
      const esValido = wordOnlinePatterns.some(pattern => pattern.test(doc));
      if (!esValido) {
        return { 
          valido: false, 
          mensaje: 'Solo se permiten links de documentos de Word Online (Office.com, OneDrive, SharePoint)' 
        };
      }
    } else if (doc && doc.url) {
      // Si es objeto con url
      const esValido = wordOnlinePatterns.some(pattern => pattern.test(doc.url));
      if (!esValido) {
        return { 
          valido: false, 
          mensaje: 'Solo se permiten links de documentos de Word Online (Office.com, OneDrive, SharePoint)' 
        };
      }
    } else {
      return { 
        valido: false, 
        mensaje: 'Formato de documento inválido. Proporcione URLs válidas.' 
      };
    }
  }

  return { valido: true, mensaje: '' };
};

exports.crearJustificacion = async (req, res) => {
  try {
    const { eventoId, motivo, descripcion, documentos } = req.body;
    const estudianteId = req.user.id;

    if (!eventoId || !motivo || !descripcion) {
      return res.status(400).json({ 
        ok: false,
        mensaje: 'Faltan campos obligatorios' 
      });
    }

    // Validar documentos de Word Online
    const validacionDocs = validarDocumentosWordOnline(documentos);
    if (!validacionDocs.valido) {
      return res.status(400).json({
        ok: false,
        mensaje: validacionDocs.mensaje
      });
    }

    const db = getFirestore();
    
    // Verificar que el evento existe
    const eventoDoc = await db.collection('eventos').doc(eventoId).get();
    if (!eventoDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Evento no encontrado' 
      });
    }

    const nuevaJustificacion = {
      estudianteId,
      eventoId,
      motivo,
      descripcion,
      documentos: documentos || [],
      estado: 'pendiente',
      fechaSolicitud: new Date(),
      fechaCreacion: new Date()
    };

    const justificacionRef = await db.collection('justificaciones').add(nuevaJustificacion);
    
    logger.info(`✅ Justificación creada: ${justificacionRef.id} por estudiante ${estudianteId}`);
    
    res.status(201).json({ 
      ok: true,
      mensaje: 'Justificación creada exitosamente', 
      justificacion: {
        id: justificacionRef.id,
        ...nuevaJustificacion
      }
    });
  } catch (error) {
    logger.error('❌ Error creando justificación:', error);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al crear justificación', 
      error: error.message 
    });
  }
};

exports.obtenerPendientes = async (req, res) => {
  try {
    const { profesorId } = req.params;
    const db = getFirestore();
    
    // Obtener justificaciones pendientes
    const justificacionesSnapshot = await db.collection('justificaciones')
      .where('estado', '==', 'pendiente')
      .get();

    const justificaciones = [];
    
    for (const doc of justificacionesSnapshot.docs) {
      const data = doc.data();
      
      // Obtener datos del evento
      let evento = null;
      try {
        const eventoDoc = await db.collection('eventos').doc(data.eventoId).get();
        if (eventoDoc.exists) {
          const eventoData = eventoDoc.data();
          // Solo incluir si el profesor es el creador del evento
          if (eventoData.creadorId === profesorId) {
            evento = {
              id: data.eventoId,
              nombre: eventoData.nombre,
              fechaInicio: eventoData.fechaInicio?.toDate ? eventoData.fechaInicio.toDate() : eventoData.fechaInicio,
              creadorId: eventoData.creadorId
            };
          } else {
            continue; // Saltar esta justificación si no es del profesor
          }
        }
      } catch (eventoError) {
        logger.warn(`Error obteniendo evento ${data.eventoId}:`, eventoError);
        continue;
      }
      
      // Obtener datos del estudiante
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
        logger.warn(`Error obteniendo estudiante ${data.estudianteId}:`, estudianteError);
      }
      
      if (evento) {
        justificaciones.push({
          id: doc.id,
          ...data,
          estudiante,
          evento,
          fechaSolicitud: data.fechaSolicitud?.toDate ? data.fechaSolicitud.toDate() : data.fechaSolicitud,
          fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion
        });
      }
    }
    
    res.status(200).json({
      ok: true,
      justificaciones,
      total: justificaciones.length
    });
  } catch (error) {
    logger.error('❌ Error obteniendo justificaciones pendientes:', error);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al obtener justificaciones', 
      error: error.message 
    });
  }
};

exports.aprobarJustificacion = async (req, res) => {
  try {
    const { id } = req.params;
    const db = getFirestore();
    
    const justificacionDoc = await db.collection('justificaciones').doc(id).get();
    if (!justificacionDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Justificación no encontrada' 
      });
    }

    const updateData = {
      estado: 'aprobada',
      fechaRespuesta: new Date(),
      profesorId: req.user.id,
      comentarioDocente: req.body.comentario || '',
      fechaActualizacion: new Date()
    };

    await justificacionDoc.ref.update(updateData);
    
    const justificacionData = justificacionDoc.data();
    
    logger.info(`✅ Justificación aprobada: ${id} por profesor ${req.user.id}`);

    // Enviar notificación push al estudiante (asíncrono)
    setImmediate(async () => {
      try {
        await pushService.notifyJustificationStatus(justificacionData.estudianteId, {
          id,
          estado: 'aprobada'
        });
        logger.info(`📱 Notificación de justificación aprobada enviada a estudiante ${justificacionData.estudianteId}`);
      } catch (pushError) {
        logger.warn('Error enviando notificación de justificación:', pushError);
      }
    });

    res.json({ 
      ok: true,
      mensaje: 'Justificación aprobada exitosamente', 
      justificacion: {
        id,
        ...justificacionData,
        ...updateData
      }
    });
  } catch (error) {
    logger.error('❌ Error aprobando justificación:', error);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al aprobar justificación', 
      error: error.message 
    });
  }
};

exports.rechazarJustificacion = async (req, res) => {
  try {
    const { id } = req.params;
    const db = getFirestore();
    
    const justificacionDoc = await db.collection('justificaciones').doc(id).get();
    if (!justificacionDoc.exists) {
      return res.status(404).json({ 
        ok: false,
        mensaje: 'Justificación no encontrada' 
      });
    }

    const updateData = {
      estado: 'rechazada',
      fechaRespuesta: new Date(),
      profesorId: req.user.id,
      comentarioDocente: req.body.comentario || '',
      fechaActualizacion: new Date()
    };

    await justificacionDoc.ref.update(updateData);
    
    const justificacionData = justificacionDoc.data();
    
    logger.info(`❌ Justificación rechazada: ${id} por profesor ${req.user.id}`);

    // Enviar notificación push al estudiante (asíncrono)
    setImmediate(async () => {
      try {
        await pushService.notifyJustificationStatus(justificacionData.estudianteId, {
          id,
          estado: 'rechazada'
        });
        logger.info(`📱 Notificación de justificación rechazada enviada a estudiante ${justificacionData.estudianteId}`);
      } catch (pushError) {
        logger.warn('Error enviando notificación de justificación:', pushError);
      }
    });

    res.json({ 
      ok: true,
      mensaje: 'Justificación rechazada', 
      justificacion: {
        id,
        ...justificacionData,
        ...updateData
      }
    });
  } catch (error) {
    logger.error('❌ Error rechazando justificación:', error);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al rechazar justificación', 
      error: error.message 
    });
  }
};

exports.obtenerPorEstudiante = async (req, res) => {
  try {
    const { id } = req.params;
    const db = getFirestore();
    
    const justificacionesSnapshot = await db.collection('justificaciones')
      .where('estudianteId', '==', id)
      .orderBy('fechaSolicitud', 'desc')
      .get();

    const justificaciones = [];
    
    for (const doc of justificacionesSnapshot.docs) {
      const data = doc.data();
      
      // Obtener datos del evento
      let evento = null;
      try {
        const eventoDoc = await db.collection('eventos').doc(data.eventoId).get();
        if (eventoDoc.exists) {
          const eventoData = eventoDoc.data();
          evento = {
            id: data.eventoId,
            nombre: eventoData.nombre,
            fechaInicio: eventoData.fechaInicio?.toDate ? eventoData.fechaInicio.toDate() : eventoData.fechaInicio
          };
        }
      } catch (eventoError) {
        logger.warn(`Error obteniendo evento ${data.eventoId}:`, eventoError);
      }
      
      justificaciones.push({
        id: doc.id,
        ...data,
        evento,
        fechaSolicitud: data.fechaSolicitud?.toDate ? data.fechaSolicitud.toDate() : data.fechaSolicitud,
        fechaRespuesta: data.fechaRespuesta?.toDate ? data.fechaRespuesta.toDate() : data.fechaRespuesta,
        fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion
      });
    }
    
    res.status(200).json({
      ok: true,
      justificaciones,
      total: justificaciones.length
    });
  } catch (error) {
    logger.error('❌ Error obteniendo justificaciones del estudiante:', error);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al obtener justificaciones', 
      error: error.message 
    });
  }
};

exports.subirDocumento = (req, res) => {
  if (!req.file) {
    return res.status(400).json({ 
      ok: false,
      mensaje: 'No se proporcionó archivo' 
    });
  }
  
  const url = `/uploads/${req.file.filename}`;
  
  logger.info(`📄 Documento subido: ${req.file.filename}`);
  
  res.status(200).json({ 
    ok: true,
    url,
    filename: req.file.filename
  });
};

exports.historialEvento = async (req, res) => {
  try {
    const { eventoId } = req.params;
    const db = getFirestore();
    
    const justificacionesSnapshot = await db.collection('justificaciones')
      .where('eventoId', '==', eventoId)
      .orderBy('fechaSolicitud', 'desc')
      .get();

    const justificaciones = [];
    
    for (const doc of justificacionesSnapshot.docs) {
      const data = doc.data();
      
      // Obtener datos del estudiante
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
        logger.warn(`Error obteniendo estudiante ${data.estudianteId}:`, estudianteError);
      }
      
      justificaciones.push({
        id: doc.id,
        ...data,
        estudiante,
        fechaSolicitud: data.fechaSolicitud?.toDate ? data.fechaSolicitud.toDate() : data.fechaSolicitud,
        fechaRespuesta: data.fechaRespuesta?.toDate ? data.fechaRespuesta.toDate() : data.fechaRespuesta,
        fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion
      });
    }
    
    res.status(200).json({
      ok: true,
      justificaciones,
      total: justificaciones.length
    });
  } catch (error) {
    logger.error('❌ Error obteniendo historial de justificaciones del evento:', error);
    res.status(500).json({ 
      ok: false,
      mensaje: 'Error al obtener historial', 
      error: error.message 
    });
  }
};