const functions = require("firebase-functions");
const {onRequest} = require("firebase-functions/v2/https");
const {initializeApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {getMessaging} = require("firebase-admin/messaging");
const geolib = require("geolib");

// Inicializar Firebase Admin
initializeApp();
const db = getFirestore();
const messaging = getMessaging();

// 🎯 ALGORITMOS DE GEOFENCING AVANZADOS

/**
 * Algoritmo Estricto: Requiere estar exactamente dentro del radio
 * @param {object} userLocation - Ubicación del usuario
 * @param {object} eventLocation - Ubicación del evento  
 * @param {number} radio - Radio del geofence
 * @return {object} Resultado de detección
 */
function algoritmoEstricto(userLocation, eventLocation, radio) {
  const distance = geolib.getDistance(userLocation, eventLocation);
  return {
    isInside: distance <= radio,
    distance: distance,
    algorithm: "estricto",
    confidence: distance <= radio ? 1.0 : 0.0,
  };
}

/**
 * Algoritmo Relajado: Permite un margen de error del 20%
 * @param {object} userLocation - Ubicación del usuario
 * @param {object} eventLocation - Ubicación del evento
 * @param {number} radio - Radio del geofence  
 * @return {object} Resultado de detección
 */
function algoritmoRelajado(userLocation, eventLocation, radio) {
  const distance = geolib.getDistance(userLocation, eventLocation);
  const radioRelajado = radio * 1.2; // 20% más tolerante
  return {
    isInside: distance <= radioRelajado,
    distance: distance,
    algorithm: "relajado",
    confidence: Math.max(0, 1 - (distance / radioRelajado)),
  };
}

/**
 * Algoritmo Adaptativo: Se ajusta según precisión GPS y contexto
 * @param {object} userLocation - Ubicación del usuario
 * @param {object} eventLocation - Ubicación del evento
 * @param {number} radio - Radio del geofence
 * @param {number} gpsAccuracy - Precisión GPS
 * @return {object} Resultado de detección
 */
function algoritmoAdaptativo(userLocation, eventLocation, radio, gpsAccuracy = 10) {
  const distance = geolib.getDistance(userLocation, eventLocation);

  // Ajustar radio según precisión GPS
  let radioAdaptado = radio;
  if (gpsAccuracy > 20) {
    radioAdaptado *= 1.5; // GPS impreciso, ser más tolerante
  } else if (gpsAccuracy < 5) {
    radioAdaptado *= 0.9; // GPS muy preciso, ser más estricto
  }

  // Factor de confianza basado en distancia y precisión
  const confidence = Math.max(0, 1 - (distance / (radioAdaptado + gpsAccuracy)));

  return {
    isInside: distance <= radioAdaptado,
    distance: distance,
    algorithm: "adaptativo",
    confidence: confidence,
    adjustedRadius: radioAdaptado,
  };
}

/**
 * Algoritmo ML-Enhanced: Usa patrones históricos para mejorar detección
 * @param {object} userLocation - Ubicación del usuario
 * @param {object} eventLocation - Ubicación del evento
 * @param {number} radio - Radio del geofence
 * @param {Array} historicalData - Datos históricos del usuario
 * @return {object} Resultado de detección
 */
function algoritmoMLEnhanced(userLocation, eventLocation, radio, historicalData = []) {
  const baseResult = algoritmoAdaptativo(userLocation, eventLocation, radio);

  // Analizar patrones históricos del usuario
  let behaviorScore = 0.5; // Score base

  if (historicalData.length > 0) {
    const avgAccuracy = historicalData.reduce((sum, record) => sum + record.accuracy, 0) / historicalData.length;
    const onTimeRate = historicalData.filter((record) => record.onTime).length / historicalData.length;

    // Ajustar score basado en comportamiento histórico
    behaviorScore = (avgAccuracy * 0.3 + onTimeRate * 0.7);
  }

  // Combinar detección geográfica con score de comportamiento
  const finalConfidence = (baseResult.confidence * 0.7) + (behaviorScore * 0.3);

  return {
    ...baseResult,
    algorithm: "ml_enhanced",
    confidence: finalConfidence,
    behaviorScore: behaviorScore,
  };
}

// 🚀 CLOUD FUNCTION: DETECCIÓN AUTOMÁTICA DE ASISTENCIA
exports.detectarAsistenciaAutomatica = functions.firestore.document("ubicaciones_tiempo_real/{userId}").onUpdate(async (change, context) => {
  const userId = context.params.userId;
  const nuevaUbicacion = change.after.data();

  console.log(`🎯 Procesando ubicación para usuario: ${userId}`);

  try {
    // Buscar eventos activos
    const eventosSnapshot = await db.collection("eventos")
        .where("isActive", "==", true)
        .where("fecha", "==", new Date().toISOString().split("T")[0])
        .get();

    if (eventosSnapshot.empty) {
      console.log("📅 No hay eventos activos hoy");
      return null;
    }

    // Obtener datos históricos del usuario para ML
    const historialSnapshot = await db.collection("asistencias")
        .where("estudianteId", "==", userId)
        .limit(10)
        .get();

    const historicalData = historialSnapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        accuracy: data.gpsAccuracy || 10,
        onTime: data.estado === "presente_temprano" || data.estado === "presente_a_tiempo",
      };
    });

    // Procesar cada evento activo
    for (const eventoDoc of eventosSnapshot.docs) {
      const evento = eventoDoc.data();
      const eventoId = eventoDoc.id;

      console.log(`🔍 Verificando evento: ${evento.titulo}`);

      // Verificar si ya hay asistencia registrada
      const asistenciaExistente = await db.collection("asistencias")
          .where("eventoId", "==", eventoId)
          .where("estudianteId", "==", userId)
          .get();

      if (!asistenciaExistente.empty) {
        console.log(`✅ Ya hay asistencia registrada para evento ${eventoId}`);
        continue;
      }

      const eventLocation = {
        latitude: evento.coordenadas.latitud,
        longitude: evento.coordenadas.longitud,
      };

      const userLocation = {
        latitude: nuevaUbicacion.latitud,
        longitude: nuevaUbicacion.longitud,
      };

      const radio = evento.coordenadas.radio || 100;
      const gpsAccuracy = nuevaUbicacion.precision || 10;

      // Aplicar los 4 algoritmos de geofencing
      const resultados = {
        estricto: algoritmoEstricto(userLocation, eventLocation, radio),
        relajado: algoritmoRelajado(userLocation, eventLocation, radio),
        adaptativo: algoritmoAdaptativo(userLocation, eventLocation, radio, gpsAccuracy),
        ml_enhanced: algoritmoMLEnhanced(userLocation, eventLocation, radio, historicalData),
      };

      console.log(`📊 Resultados geofencing para ${eventoId}:`, resultados);

      // Determinar si está dentro usando consenso de algoritmos
      const algoritmosDentro = Object.values(resultados).filter((r) => r.isInside).length;
      const confianzaPromedio = Object.values(resultados).reduce((sum, r) => sum + r.confidence, 0) / 4;

      const estaAdentro = algoritmosDentro >= 2 && confianzaPromedio >= 0.6; // Consenso de mayoría

      if (estaAdentro) {
        // Determinar estado según la hora
        const ahora = new Date();
        const horaEvento = new Date(`${evento.fecha}T${evento.horaInicio}`);
        const diferenciaMins = (ahora - horaEvento) / (1000 * 60);

        let estado = "presente_a_tiempo";
        if (diferenciaMins < -10) {
          estado = "presente_temprano";
        } else if (diferenciaMins > 15) {
          estado = "presente_tarde";
        }

        // Registrar asistencia automática
        const asistenciaData = {
          eventoId: eventoId,
          estudianteId: userId,
          estado: estado,
          timestamp: new Date().toISOString(),
          ubicacion: {
            latitud: userLocation.latitude,
            longitud: userLocation.longitude,
            precision: gpsAccuracy,
          },
          deteccion: {
            automatica: true,
            algoritmos: resultados,
            consenso: algoritmosDentro,
            confianzaPromedio: confianzaPromedio,
          },
          metadatos: {
            creadoEn: new Date().toISOString(),
            version: "2.0",
          },
        };

        await db.collection("asistencias").add(asistenciaData);
        console.log(`✅ Asistencia automática registrada: ${estado}`);

        // Enviar notificación push
        await enviarNotificacionAsistencia(userId, evento, estado);

        // Actualizar estadísticas del evento
        await actualizarEstadisticasEvento(eventoId);
      }
    }

    return null;
  } catch (error) {
    console.error("❌ Error en detección automática:", error);
    return null;
  }
});

/**
 * Envía notificación de asistencia
 * @param {string} userId - ID del usuario
 * @param {object} evento - Datos del evento
 * @param {string} estado - Estado de asistencia
 */
async function enviarNotificacionAsistencia(userId, evento, estado) {
  try {
    // Obtener token FCM del usuario
    const userDoc = await db.collection("usuarios").doc(userId).get();
    if (!userDoc.exists) return;

    const userData = userDoc.data();
    const fcmToken = userData.fcmToken;

    if (!fcmToken) return;

    // Configurar mensaje según estado
    let titulo = "🎯 Asistencia Registrada";
    let cuerpo = "";

    switch (estado) {
      case "presente_temprano":
        titulo = "🌟 ¡Llegaste temprano!";
        cuerpo = `Asistencia registrada para ${evento.titulo}`;
        break;
      case "presente_a_tiempo":
        titulo = "✅ ¡Asistencia registrada!";
        cuerpo = `Llegaste a tiempo a ${evento.titulo}`;
        break;
      case "presente_tarde":
        titulo = "⏰ Llegada tardía registrada";
        cuerpo = `Asistencia tardía para ${evento.titulo}`;
        break;
    }

    const message = {
      token: fcmToken,
      notification: {
        title: titulo,
        body: cuerpo,
      },
      data: {
        eventoId: evento.id || "unknown",
        estado: estado,
        tipo: "asistencia_automatica",
      },
      android: {
        priority: "high",
        notification: {
          channelId: "asistencia_channel",
          priority: "high",
        },
      },
      apns: {
        payload: {
          aps: {
            badge: 1,
            sound: "default",
          },
        },
      },
    };

    const result = await messaging.send(message);
    console.log(`🔔 Notificación enviada exitosamente: ${result}`);

    // Guardar notificación en Firestore para historial
    await db.collection("notificaciones").add({
      userId: userId,
      titulo: titulo,
      cuerpo: cuerpo,
      tipo: "asistencia_automatica",
      eventoId: evento.id,
      timestamp: new Date().toISOString(),
      leida: false,
    });
  } catch (error) {
    console.error("❌ Error enviando notificación:", error);
  }
}

/**
 * Actualiza estadísticas del evento
 * @param {string} eventoId - ID del evento
 */
async function actualizarEstadisticasEvento(eventoId) {
  try {
    const asistenciasSnapshot = await db.collection("asistencias")
        .where("eventoId", "==", eventoId)
        .get();

    const stats = {
      totalAsistencias: asistenciasSnapshot.size,
      presentesAtiempo: 0,
      presentesTarde: 0,
      presentesTemprano: 0,
      ultimaActualizacion: new Date().toISOString(),
    };

    asistenciasSnapshot.forEach((doc) => {
      const data = doc.data();
      switch (data.estado) {
        case "presente_a_tiempo":
          stats.presentesAtiempo++;
          break;
        case "presente_tarde":
          stats.presentesTarde++;
          break;
        case "presente_temprano":
          stats.presentesTemprano++;
          break;
      }
    });

    // Actualizar documento del evento
    await db.collection("eventos").doc(eventoId).update({
      estadisticas: stats,
    });

    console.log(`📊 Estadísticas actualizadas para evento ${eventoId}`);
  } catch (error) {
    console.error("❌ Error actualizando estadísticas:", error);
  }
}

// 🚀 CLOUD FUNCTION: ACTIVAR/DESACTIVAR EVENTOS AUTOMÁTICAMENTE
exports.gestionarEventosAutomaticos = onRequest(async (req, res) => {
  try {
    const ahora = new Date();
    const fechaHoy = ahora.toISOString().split("T")[0];
    const horaActual = ahora.toTimeString().substring(0, 5);

    // Activar eventos que deben comenzar
    const eventosParaActivar = await db.collection("eventos")
        .where("fecha", "==", fechaHoy)
        .where("isActive", "==", false)
        .get();

    let eventosActivados = 0;
    for (const doc of eventosParaActivar.docs) {
      const evento = doc.data();
      if (evento.horaInicio <= horaActual && evento.horaFinal > horaActual) {
        await doc.ref.update({isActive: true});
        eventosActivados++;
        console.log(`✅ Evento activado: ${evento.titulo}`);
      }
    }

    // Desactivar eventos que deben terminar
    const eventosParaDesactivar = await db.collection("eventos")
        .where("fecha", "==", fechaHoy)
        .where("isActive", "==", true)
        .get();

    let eventosDesactivados = 0;
    for (const doc of eventosParaDesactivar.docs) {
      const evento = doc.data();
      if (evento.horaFinal <= horaActual) {
        await doc.ref.update({isActive: false});
        eventosDesactivados++;
        console.log(`🔚 Evento desactivado: ${evento.titulo}`);
      }
    }

    res.json({
      message: "Gestión automática de eventos completada",
      eventosActivados,
      eventosDesactivados,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("❌ Error en gestión automática:", error);
    res.status(500).json({error: error.message});
  }
});

// 🎯 CLOUD FUNCTION: API ENDPOINT PARA CREAR EVENTOS
exports.crearEvento = onRequest(async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({error: "Método no permitido"});
  }

  try {
    const eventoData = req.body;

    // Validar datos requeridos
    const camposRequeridos = ["titulo", "tipo", "lugar", "coordenadas", "fecha", "horaInicio", "horaFinal"];
    for (const campo of camposRequeridos) {
      if (!eventoData[campo]) {
        return res.status(400).json({error: `Campo requerido: ${campo}`});
      }
    }

    // Enriquecer datos del evento
    const eventoCompleto = {
      ...eventoData,
      id: null, // Firestore auto-generará
      isActive: false,
      estado: "programado",
      creadoEn: new Date().toISOString(),
      estadisticas: {
        totalAsistencias: 0,
        presentesAtiempo: 0,
        presentesTarde: 0,
        presentesTemprano: 0,
      },
    };

    // Crear documento en Firestore
    const docRef = await db.collection("eventos").add(eventoCompleto);

    // Crear geofence asociado
    await db.collection("geofences").add({
      eventoId: docRef.id,
      centro: eventoData.coordenadas,
      radio: eventoData.coordenadas.radio || 100,
      isActive: false,
      creadoEn: new Date().toISOString(),
    });

    res.status(201).json({
      message: "Evento creado exitosamente",
      id: docRef.id,
      evento: eventoCompleto,
    });
  } catch (error) {
    console.error("❌ Error creando evento:", error);
    res.status(500).json({error: error.message});
  }
});