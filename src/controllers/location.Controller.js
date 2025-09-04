// src/controllers/location.Controller.js
// Controlador de ubicaciones híbrido con Firestore

const { getFirestore } = require('../config/firestore');
const logger = require('../config/logger');

// Coordenadas del punto central de geocerca
const referenceLat = -0.1807;
const referenceLon = -78.4678;
const GEOFENCE_RADIUS = 100; // en metros

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // distancia en metros
}

exports.updateUserLocation = async (req, res) => {
  try {
    const { userId, latitude, longitude, previousState, eventoId } = req.body;

    logger.info(`🗺️ UBICACIÓN RECIBIDA en backend:`);
    logger.info(`   - Usuario: ${userId}`);
    logger.info(`   - Lat: ${latitude}`);
    logger.info(`   - Lng: ${longitude}`);
    logger.info(`   - Evento: ${eventoId}`);
    logger.info(`   - Estado previo: ${previousState}`);

    if (!userId || latitude == null || longitude == null) {
      return res.status(400).json({ 
        ok: false,
        error: 'Faltan datos obligatorios.' 
      });
    }

    const db = getFirestore();
    let lat = referenceLat;
    let lon = referenceLon;
    let rango = GEOFENCE_RADIUS;

    // Obtener coordenadas del evento si se especifica
    if (eventoId) {
      try {
        const eventoDoc = await db.collection('eventos').doc(eventoId).get();
        if (eventoDoc.exists) {
          const evento = eventoDoc.data();
          if (evento.estado === 'activo' && evento.coordenadas) {
            lat = evento.coordenadas.latitud;
            lon = evento.coordenadas.longitud;
            rango = evento.coordenadas.radio || GEOFENCE_RADIUS;
          }
        }
      } catch (eventoError) {
        logger.warn(`Error obteniendo evento ${eventoId}:`, eventoError);
      }
    }

    const distance = calculateDistance(latitude, longitude, lat, lon);
    const insideGeofence = distance <= rango;

    // Solo guarda si hay cambio (entró o salió)
    if (insideGeofence !== previousState) {
      try {
        // Guardar ubicación en Firestore
        const locationData = {
          userId,
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          insideGeofence,
          distance: Math.round(distance),
          eventoId: eventoId || null,
          timestamp: new Date(),
          fechaCreacion: new Date()
        };

        await db.collection('userLocations').add(locationData);

        // Incrementar métrica de ubicaciones
        try {
          const metricsRef = db.collection('metrics').doc('locations');
          await metricsRef.set({
            count: db.FieldValue.increment(1),
            lastUpdated: new Date()
          }, { merge: true });
        } catch (metricError) {
          logger.warn('Error actualizando métrica de ubicaciones:', metricError);
        }

        // Actualizar métricas del evento si existe
        if (eventoId) {
          try {
            const eventMetricRef = db.collection('eventMetrics').doc(eventoId);
            const updates = {
              lastUpdated: new Date()
            };

            if (previousState === undefined) {
              // Primera vez que se registra
              updates[insideGeofence ? 'dentroDelRango' : 'fueraDelRango'] = db.FieldValue.increment(1);
            } else {
              // Cambio de estado
              updates[insideGeofence ? 'dentroDelRango' : 'fueraDelRango'] = db.FieldValue.increment(1);
              updates[insideGeofence ? 'fueraDelRango' : 'dentroDelRango'] = db.FieldValue.increment(-1);
            }

            await eventMetricRef.set(updates, { merge: true });
          } catch (eventMetricError) {
            logger.warn('Error actualizando métrica del evento:', eventMetricError);
          }
        }

        logger.info(`📍 Ubicación actualizada: Usuario ${userId} ${insideGeofence ? 'dentro' : 'fuera'} del rango (${Math.round(distance)}m)`);
      } catch (saveError) {
        logger.error('Error guardando ubicación:', saveError);
      }
    }

    // Verificar si hay asistencia registrada para este evento
    if (eventoId) {
      try {
        const asistenciasSnapshot = await db.collection('asistencias')
          .where('estudianteId', '==', userId)
          .where('eventoId', '==', eventoId)
          .get();

        if (!asistenciasSnapshot.empty) {
          const asistenciaDoc = asistenciasSnapshot.docs[0];
          const asistencia = asistenciaDoc.data();
          
          // Actualizar estado de asistencia si es necesario
          if (!insideGeofence && asistencia.estado === 'Pendiente') {
            await asistenciaDoc.ref.update({
              estado: 'Ausente',
              fechaActualizacion: new Date()
            });
            logger.info(`📝 Asistencia actualizada a 'Ausente' para usuario ${userId}`);
          }
        }
      } catch (asistenciaError) {
        logger.warn('Error verificando asistencia:', asistenciaError);
      }
    }

    return res.json({ 
      ok: true,
      insideGeofence, 
      distance: Math.round(distance),
      range: rango,
      coords: { lat, lon }
    });

  } catch (error) {
    logger.error('❌ Error actualizando ubicación:', error);
    return res.status(500).json({ 
      ok: false,
      error: 'Error del servidor' 
    });
  }
};

// Obtener ubicaciones de un usuario
exports.getUserLocations = async (req, res) => {
  try {
    const { userId } = req.params;
    const { limit = 50 } = req.query;
    
    const db = getFirestore();
    
    const locationsSnapshot = await db.collection('userLocations')
      .where('userId', '==', userId)
      .orderBy('timestamp', 'desc')
      .limit(parseInt(limit))
      .get();
    
    const locations = [];
    locationsSnapshot.forEach(doc => {
      const data = doc.data();
      locations.push({
        id: doc.id,
        ...data,
        timestamp: data.timestamp?.toDate ? data.timestamp.toDate() : data.timestamp,
        fechaCreacion: data.fechaCreacion?.toDate ? data.fechaCreacion.toDate() : data.fechaCreacion
      });
    });
    
    res.json({
      ok: true,
      locations,
      total: locations.length
    });
  } catch (error) {
    logger.error('❌ Error obteniendo ubicaciones del usuario:', error);
    res.status(500).json({ 
      ok: false,
      error: 'Error obteniendo ubicaciones' 
    });
  }
};
