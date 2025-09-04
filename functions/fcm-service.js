const {getMessaging} = require("firebase-admin/messaging");
const {getFirestore} = require("firebase-admin/firestore");

const messaging = getMessaging();
const db = getFirestore();

/**
 * 🔔 SERVICIO FCM AVANZADO PARA GEOASIST
 * Maneja notificaciones push inteligentes y personalizadas
 */
class FCMService {
  
  /**
   * Enviar notificación individual
   */
  static async enviarNotificacionIndividual(userId, titulo, cuerpo, data = {}) {
    try {
      const userDoc = await db.collection("usuarios").doc(userId).get();
      if (!userDoc.exists) {
        console.log(`❌ Usuario ${userId} no encontrado`);
        return null;
      }
      
      const userData = userDoc.data();
      const fcmToken = userData.fcmToken;
      
      if (!fcmToken) {
        console.log(`❌ Sin token FCM para usuario ${userId}`);
        return null;
      }
      
      const message = {
        token: fcmToken,
        notification: {
          title: titulo,
          body: cuerpo
        },
        data: {
          ...data,
          timestamp: new Date().toISOString()
        },
        android: {
          priority: "high",
          notification: {
            channelId: "geoasist_default",
            priority: "high",
            defaultSound: true,
            defaultVibrateTimings: true
          }
        },
        apns: {
          payload: {
            aps: {
              badge: 1,
              sound: "default",
              alert: {
                title: titulo,
                body: cuerpo
              }
            }
          }
        }
      };
      
      const result = await messaging.send(message);
      console.log(`✅ Notificación enviada a ${userId}: ${result}`);
      
      // Guardar en historial
      await this.guardarNotificacionEnHistorial(userId, titulo, cuerpo, data);
      
      return result;
    } catch (error) {
      console.error(`❌ Error enviando notificación a ${userId}:`, error);
      return null;
    }
  }
  
  /**
   * Enviar notificación masiva por tema
   */
  static async enviarNotificacionPorTema(tema, titulo, cuerpo, data = {}) {
    try {
      const message = {
        topic: tema,
        notification: {
          title: titulo,
          body: cuerpo
        },
        data: {
          ...data,
          timestamp: new Date().toISOString()
        },
        android: {
          priority: "high",
          notification: {
            channelId: "geoasist_eventos",
            priority: "high"
          }
        }
      };
      
      const result = await messaging.send(message);
      console.log(`🎯 Notificación enviada al tema ${tema}: ${result}`);
      
      return result;
    } catch (error) {
      console.error(`❌ Error enviando notificación al tema ${tema}:`, error);
      return null;
    }
  }
  
  /**
   * Enviar notificación de proximidad de evento
   */
  static async notificarProximidadEvento(eventoId) {
    try {
      const eventoDoc = await db.collection("eventos").doc(eventoId).get();
      if (!eventoDoc.exists) return;
      
      const evento = eventoDoc.data();
      
      // Buscar usuarios registrados para este evento (ejemplo: por materia o grupo)
      const usuariosSnapshot = await db.collection("usuarios")
        .where("materias", "array-contains", evento.tipo)
        .get();
      
      const notificaciones = [];
      
      for (const userDoc of usuariosSnapshot.docs) {
        const userData = userDoc.data();
        if (userData.fcmToken) {
          notificaciones.push(
            this.enviarNotificacionIndividual(
              userDoc.id,
              `⏰ ${evento.titulo} en 15 min`,
              `Tu clase en ${evento.lugar} está por comenzar`,
              {
                eventoId: eventoId,
                tipo: "proximidad_evento"
              }
            )
          );
        }
      }
      
      const resultados = await Promise.allSettled(notificaciones);
      console.log(`🔔 Notificaciones de proximidad enviadas: ${resultados.length}`);
      
      return resultados;
    } catch (error) {
      console.error("❌ Error en notificación de proximidad:", error);
      return null;
    }
  }
  
  /**
   * Notificar cambios en evento
   */
  static async notificarCambioEvento(eventoId, tipoCambio, detalles) {
    try {
      const eventoDoc = await db.collection("eventos").doc(eventoId).get();
      if (!eventoDoc.exists) return;
      
      const evento = eventoDoc.data();
      
      let titulo = "";
      let cuerpo = "";
      
      switch (tipoCambio) {
        case "cancelado":
          titulo = "🚫 Evento Cancelado";
          cuerpo = `${evento.titulo} ha sido cancelado. ${detalles}`;
          break;
        case "reprogramado":
          titulo = "📅 Evento Reprogramado";
          cuerpo = `${evento.titulo} ha sido reprogramado. ${detalles}`;
          break;
        case "ubicacion_cambiada":
          titulo = "📍 Cambio de Ubicación";
          cuerpo = `${evento.titulo} cambió de ubicación a ${detalles}`;
          break;
        case "hora_cambiada":
          titulo = "⏰ Cambio de Horario";
          cuerpo = `${evento.titulo} cambió de horario. ${detalles}`;
          break;
      }
      
      // Notificar a tema del evento
      return await this.enviarNotificacionPorTema(
        `evento_${eventoId}`,
        titulo,
        cuerpo,
        {
          eventoId: eventoId,
          tipo: "cambio_evento",
          tipoCambio: tipoCambio
        }
      );
    } catch (error) {
      console.error("❌ Error notificando cambio de evento:", error);
      return null;
    }
  }
  
  /**
   * Notificación personalizada de asistencia
   */
  static async notificarAsistenciaPersonalizada(userId, evento, estado, detallesDeteccion) {
    let titulo = "";
    let cuerpo = "";
    let emoji = "";
    
    // Personalizar mensaje según algoritmo de detección
    const algoritmoUsado = detallesDeteccion.algoritmos?.ml_enhanced?.algorithm || "adaptativo";
    const confianza = Math.round(detallesDeteccion.confianzaPromedio * 100);
    
    switch (estado) {
      case "presente_temprano":
        emoji = "🌟";
        titulo = `${emoji} ¡Excelente puntualidad!`;
        cuerpo = `Llegaste temprano a ${evento.titulo}. Confianza: ${confianza}%`;
        break;
      case "presente_a_tiempo":
        emoji = "✅";
        titulo = `${emoji} ¡Asistencia confirmada!`;
        cuerpo = `Llegaste a tiempo a ${evento.titulo}. Detección: ${algoritmoUsado}`;
        break;
      case "presente_tarde":
        emoji = "⏰";
        titulo = `${emoji} Llegada tardía registrada`;
        cuerpo = `Asistencia tardía en ${evento.titulo}. Procura llegar a tiempo.`;
        break;
    }
    
    return await this.enviarNotificacionIndividual(
      userId,
      titulo,
      cuerpo,
      {
        eventoId: evento.id,
        estado: estado,
        tipo: "asistencia_automatica",
        algoritmo: algoritmoUsado,
        confianza: confianza.toString(),
        timestamp: new Date().toISOString()
      }
    );
  }
  
  /**
   * Recordatorio de evento próximo
   */
  static async enviarRecordatorioEvento(eventoId, minutosAntes = 15) {
    try {
      const eventoDoc = await db.collection("eventos").doc(eventoId).get();
      if (!eventoDoc.exists) return;
      
      const evento = eventoDoc.data();
      const ahora = new Date();
      const horaEvento = new Date(`${evento.fecha}T${evento.horaInicio}`);
      const minutosRestantes = Math.round((horaEvento - ahora) / (1000 * 60));
      
      if (minutosRestantes <= minutosAntes && minutosRestantes > 0) {
        return await this.enviarNotificacionPorTema(
          `materia_${evento.tipo}`,
          `⏰ Recordatorio: ${evento.titulo}`,
          `Tu clase comenzará en ${minutosRestantes} minutos en ${evento.lugar}`,
          {
            eventoId: eventoId,
            tipo: "recordatorio",
            minutosRestantes: minutosRestantes.toString()
          }
        );
      }
    } catch (error) {
      console.error("❌ Error enviando recordatorio:", error);
      return null;
    }
  }
  
  /**
   * Guardar notificación en historial
   */
  static async guardarNotificacionEnHistorial(userId, titulo, cuerpo, data) {
    try {
      await db.collection("notificaciones").add({
        userId: userId,
        titulo: titulo,
        cuerpo: cuerpo,
        data: data,
        timestamp: new Date().toISOString(),
        leida: false,
        tipo: data.tipo || "general"
      });
    } catch (error) {
      console.error("❌ Error guardando notificación en historial:", error);
    }
  }
  
  /**
   * Suscribir usuario a tema
   */
  static async suscribirATema(token, tema) {
    try {
      const result = await messaging.subscribeToTopic([token], tema);
      console.log(`✅ Usuario suscrito al tema ${tema}: ${result.successCount} éxitos`);
      return result;
    } catch (error) {
      console.error(`❌ Error suscribiendo al tema ${tema}:`, error);
      return null;
    }
  }
  
  /**
   * Desuscribir usuario de tema
   */
  static async desuscribirDeTema(token, tema) {
    try {
      const result = await messaging.unsubscribeFromTopic([token], tema);
      console.log(`❌ Usuario desuscrito del tema ${tema}: ${result.successCount} éxitos`);
      return result;
    } catch (error) {
      console.error(`❌ Error desuscribiendo del tema ${tema}:`, error);
      return null;
    }
  }
}

module.exports = FCMService;