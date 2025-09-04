const {onSchedule} = require("firebase-functions/v2/scheduler");
const {getFirestore} = require("firebase-admin/firestore");
const FCMService = require("./fcm-service");

const db = getFirestore();

/**
 * 🕐 FUNCIONES PROGRAMADAS (CRON) PARA GEOASIST
 * Ejecutan tareas automáticas en horarios específicos
 */

/**
 * Ejecuta cada 15 minutos - Gestión automática de eventos
 */
exports.gestionEventosAutomatica = onSchedule("every 15 minutes", async (context) => {
  console.log("🕐 Ejecutando gestión automática de eventos...");

  try {
    const ahora = new Date();
    const fechaHoy = ahora.toISOString().split("T")[0];
    const horaActual = ahora.toTimeString().substring(0, 5);

    let eventosActivados = 0;
    let eventosDesactivados = 0;
    let recordatoriosEnviados = 0;

    // 1. ACTIVAR EVENTOS QUE DEBEN COMENZAR
    const eventosParaActivar = await db.collection("eventos")
        .where("fecha", "==", fechaHoy)
        .where("isActive", "==", false)
        .get();

    for (const doc of eventosParaActivar.docs) {
      const evento = doc.data();
      const eventoId = doc.id;

      // Verificar si ya es hora de activar
      if (evento.horaInicio <= horaActual && evento.horaFinal > horaActual) {
        await doc.ref.update({
          isActive: true,
          activadoEn: new Date().toISOString(),
        });

        // Activar geofence asociado
        const geofenceSnapshot = await db.collection("geofences")
            .where("eventoId", "==", eventoId)
            .get();

        for (const geofenceDoc of geofenceSnapshot.docs) {
          await geofenceDoc.ref.update({isActive: true});
        }

        eventosActivados++;
        console.log(`✅ Evento activado: ${evento.titulo} (${eventoId})`);

        // Notificar activación a tema del evento
        await FCMService.enviarNotificacionPorTema(
            `evento_${eventoId}`,
            `🚀 ${evento.titulo} ha comenzado`,
            `La toma de asistencia está activa en ${evento.lugar}`,
            {
              eventoId: eventoId,
              tipo: "evento_iniciado",
            },
        );
      }
    }

    // 2. DESACTIVAR EVENTOS QUE DEBEN TERMINAR
    const eventosParaDesactivar = await db.collection("eventos")
        .where("fecha", "==", fechaHoy)
        .where("isActive", "==", true)
        .get();

    for (const doc of eventosParaDesactivar.docs) {
      const evento = doc.data();
      const eventoId = doc.id;

      // Verificar si ya terminó
      if (evento.horaFinal <= horaActual) {
        await doc.ref.update({
          isActive: false,
          finalizadoEn: new Date().toISOString(),
        });

        // Desactivar geofence asociado
        const geofenceSnapshot = await db.collection("geofences")
            .where("eventoId", "==", eventoId)
            .get();

        for (const geofenceDoc of geofenceSnapshot.docs) {
          await geofenceDoc.ref.update({isActive: false});
        }

        eventosDesactivados++;
        console.log(`🔚 Evento desactivado: ${evento.titulo} (${eventoId})`);

        // Generar reporte final del evento
        await generarReporteFinalEvento(eventoId);
      }
    }

    // 3. ENVIAR RECORDATORIOS DE EVENTOS PRÓXIMOS
    const proximosEventos = await db.collection("eventos")
        .where("fecha", "==", fechaHoy)
        .where("isActive", "==", false)
        .get();

    for (const doc of proximosEventos.docs) {
      const evento = doc.data();
      const eventoId = doc.id;

      // Calcular minutos hasta el evento
      const horaEvento = new Date(`${fechaHoy}T${evento.horaInicio}`);
      const minutosHastaEvento = Math.round((horaEvento - ahora) / (1000 * 60));

      // Enviar recordatorio 15 minutos antes
      if (minutosHastaEvento === 15) {
        await FCMService.notificarProximidadEvento(eventoId);
        recordatoriosEnviados++;
        console.log(`⏰ Recordatorio enviado para: ${evento.titulo}`);
      }

      // Recordatorio 5 minutos antes
      if (minutosHastaEvento === 5) {
        await FCMService.enviarNotificacionPorTema(
            `materia_${evento.tipo}`,
            `🚨 ¡Último aviso! ${evento.titulo}`,
            `Tu clase comenzará en 5 minutos en ${evento.lugar}`,
            {
              eventoId: eventoId,
              tipo: "recordatorio_urgente",
            },
        );
        recordatoriosEnviados++;
      }
    }

    console.log(`✅ Gestión automática completada: ${eventosActivados} activados, ${eventosDesactivados} desactivados, ${recordatoriosEnviados} recordatorios`);

    return {
      eventosActivados,
      eventosDesactivados,
      recordatoriosEnviados,
      timestamp: ahora.toISOString(),
    };
  } catch (error) {
    console.error("❌ Error en gestión automática de eventos:", error);
    throw error;
  }
});

/**
 * Ejecuta cada hora - Limpieza y mantenimiento
 */
exports.limpiezaYMantenimiento = onSchedule("every 60 minutes", async (context) => {
  console.log("🧹 Ejecutando limpieza y mantenimiento...");

  try {
    let ubicacionesLimpiadas = 0;
    let notificacionesLimpiadas = 0;

    // 1. LIMPIAR UBICACIONES TIEMPO REAL ANTIGUAS (más de 1 hora)
    const unaHoraAtras = new Date(Date.now() - 60 * 60 * 1000);
    const ubicacionesSnapshot = await db.collection("ubicaciones_tiempo_real").get();

    for (const doc of ubicacionesSnapshot.docs) {
      const data = doc.data();
      const timestamp = new Date(data.timestamp);

      if (timestamp < unaHoraAtras) {
        await doc.ref.delete();
        ubicacionesLimpiadas++;
      }
    }

    // 2. LIMPIAR NOTIFICACIONES ANTIGUAS (más de 7 días)
    const sieteDiasAtras = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const notificacionesSnapshot = await db.collection("notificaciones")
        .where("timestamp", "<", sieteDiasAtras.toISOString())
        .get();

    for (const doc of notificacionesSnapshot.docs) {
      await doc.ref.delete();
      notificacionesLimpiadas++;
    }

    // 3. ACTUALIZAR ESTADÍSTICAS GLOBALES
    const eventosHoy = await db.collection("eventos")
        .where("fecha", "==", new Date().toISOString().split("T")[0])
        .get();

    const asistenciasHoy = await db.collection("asistencias")
        .where("timestamp", ">=", new Date().toISOString().split("T")[0])
        .get();

    await db.collection("estadisticas_sistema").doc("diarias").set({
      eventosHoy: eventosHoy.size,
      asistenciasHoy: asistenciasHoy.size,
      ubicacionesLimpiadas: ubicacionesLimpiadas,
      notificacionesLimpiadas: notificacionesLimpiadas,
      ultimaActualizacion: new Date().toISOString(),
    }, {merge: true});

    console.log(`✅ Limpieza completada: ${ubicacionesLimpiadas} ubicaciones, ${notificacionesLimpiadas} notificaciones`);

    return {
      ubicacionesLimpiadas,
      notificacionesLimpiadas,
      eventosHoy: eventosHoy.size,
      asistenciasHoy: asistenciasHoy.size,
    };
  } catch (error) {
    console.error("❌ Error en limpieza y mantenimiento:", error);
    throw error;
  }
});

/**
 * Ejecuta diariamente a las 6:00 AM - Reporte diario y preparación
 */
exports.reporteDiarioYPreparacion = onSchedule("0 6 * * *", async (context) => {
  console.log("📊 Generando reporte diario y preparando sistema...");

  try {
    const fechaHoy = new Date().toISOString().split("T")[0];
    const fechaAyer = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split("T")[0];

    // 1. GENERAR REPORTE DE AYER
    const eventosAyer = await db.collection("eventos")
        .where("fecha", "==", fechaAyer)
        .get();

    const asistenciasAyer = await db.collection("asistencias")
        .where("timestamp", ">=", fechaAyer)
        .where("timestamp", "<", fechaHoy)
        .get();

    const estadisticasEventos = {
      totalEventos: eventosAyer.size,
      eventosCompletados: 0,
      promedioAsistencia: 0,
      asistenciasAutomaticas: 0,
      asistenciasManuales: 0,
    };

    // Analizar asistencias
    let totalAsistenciasAutomaticas = 0;
    asistenciasAyer.forEach((doc) => {
      const data = doc.data();
      if (data.deteccion && data.deteccion.automatica) {
        totalAsistenciasAutomaticas++;
      }
    });

    estadisticasEventos.asistenciasAutomaticas = totalAsistenciasAutomaticas;
    estadisticasEventos.asistenciasManuales = asistenciasAyer.size - totalAsistenciasAutomaticas;

    // 2. PREPARAR EVENTOS DE HOY
    const eventosHoy = await db.collection("eventos")
        .where("fecha", "==", fechaHoy)
        .get();

    let eventosPreparados = 0;
    for (const doc of eventosHoy.docs) {
      const eventoData = doc.data();

      // Preparar tema FCM para el evento
      const tema = `evento_${doc.id}`;

      // Resetear estadísticas del evento
      await doc.ref.update({
        estadisticas: {
          totalAsistencias: 0,
          presentesAtiempo: 0,
          presentesTarde: 0,
          presentesTemprano: 0,
        },
        preparadoEn: new Date().toISOString(),
      });

      eventosPreparados++;
    }

    // 3. GUARDAR REPORTE DIARIO
    await db.collection("reportes_diarios").doc(fechaAyer).set({
      fecha: fechaAyer,
      estadisticas: estadisticasEventos,
      eventosPreparadosHoy: eventosPreparados,
      generadoEn: new Date().toISOString(),
    });

    // 4. NOTIFICAR A ADMINISTRADORES
    await FCMService.enviarNotificacionPorTema(
        "administradores",
        "📊 Reporte Diario GeoAsist",
        `${eventosAyer.size} eventos ayer, ${asistenciasAyer.size} asistencias. ${eventosHoy.size} eventos preparados para hoy.`,
        {
          tipo: "reporte_diario",
          fecha: fechaAyer,
        },
    );

    console.log(`✅ Reporte diario generado: ${eventosAyer.size} eventos ayer, ${eventosHoy.size} preparados hoy`);

    return {
      eventosAyer: eventosAyer.size,
      asistenciasAyer: asistenciasAyer.size,
      eventosPreparadosHoy: eventosPreparados,
      asistenciasAutomaticas: totalAsistenciasAutomaticas,
      fecha: fechaAyer,
    };
  } catch (error) {
    console.error("❌ Error generando reporte diario:", error);
    throw error;
  }
});

/**
 * Generar reporte final de un evento específico
 */
async function generarReporteFinalEvento(eventoId) {
  try {
    const eventoDoc = await db.collection("eventos").doc(eventoId).get();
    if (!eventoDoc.exists) return;

    const evento = eventoDoc.data();

    // Obtener todas las asistencias del evento
    const asistenciasSnapshot = await db.collection("asistencias")
        .where("eventoId", "==", eventoId)
        .get();

    const reporteFinal = {
      eventoId: eventoId,
      titulo: evento.titulo,
      fecha: evento.fecha,
      lugar: evento.lugar,
      totalAsistencias: asistenciasSnapshot.size,
      presentesAtiempo: 0,
      presentesTarde: 0,
      presentesTemprano: 0,
      deteccionAutomatica: 0,
      deteccionManual: 0,
      algoritmosUsados: {},
      confianzaPromedio: 0,
      generadoEn: new Date().toISOString(),
    };

    let sumaConfianza = 0;
    let contadorConfianza = 0;

    asistenciasSnapshot.forEach((doc) => {
      const data = doc.data();

      // Contar por estado
      switch (data.estado) {
        case "presente_a_tiempo":
          reporteFinal.presentesAtiempo++;
          break;
        case "presente_tarde":
          reporteFinal.presentesTarde++;
          break;
        case "presente_temprano":
          reporteFinal.presentesTemprano++;
          break;
      }

      // Contar por tipo de detección
      if (data.deteccion && data.deteccion.automatica) {
        reporteFinal.deteccionAutomatica++;

        // Analizar algoritmos usados
        if (data.deteccion.algoritmos) {
          Object.keys(data.deteccion.algoritmos).forEach((algoritmo) => {
            reporteFinal.algoritmosUsados[algoritmo] = (reporteFinal.algoritmosUsados[algoritmo] || 0) + 1;
          });
        }

        // Sumar confianza
        if (data.deteccion.confianzaPromedio) {
          sumaConfianza += data.deteccion.confianzaPromedio;
          contadorConfianza++;
        }
      } else {
        reporteFinal.deteccionManual++;
      }
    });

    // Calcular confianza promedio
    reporteFinal.confianzaPromedio = contadorConfianza > 0 ? sumaConfianza / contadorConfianza : 0;

    // Guardar reporte final
    await db.collection("reportes_eventos").doc(eventoId).set(reporteFinal);

    console.log(`📊 Reporte final generado para evento ${eventoId}: ${reporteFinal.totalAsistencias} asistencias`);

    return reporteFinal;
  } catch (error) {
    console.error(`❌ Error generando reporte final para evento ${eventoId}:`, error);
    return null;
  }
}

module.exports = {
  generarReporteFinalEvento,
};
