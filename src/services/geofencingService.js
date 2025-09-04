// src/services/geofencingService.js - Servicio de geofencing avanzado
const { getDistance } = require('geolib');
const { getFirestore } = require('../config/firebase');
const { sendAttendanceNotification } = require('./notificationService');

/**
 * Verificar si un usuario está dentro del área de un evento (geofencing)
 * @param {number} userLat - Latitud del usuario
 * @param {number} userLng - Longitud del usuario
 * @param {Object} evento - Objeto del evento con geocerca
 * @param {Object} context - Contexto adicional (precisión GPS, etc.)
 * @returns {Object} - Resultado del geofencing
 */
async function verificarGeofencing(userLat, userLng, evento, context = {}) {
  try {
    const { geocerca } = evento;
    const { centro, radios } = geocerca;
    
    // Calcular distancia entre usuario y centro del evento
    const distancia = getDistance(
      { latitude: userLat, longitude: userLng },
      { latitude: centro.latitud, longitude: centro.longitud }
    );

    // Radio de asistencia
    const radioAsistencia = radios.asistencia;

    console.log(`📍 Geofencing - Usuario: [${userLat}, ${userLng}], Centro: [${centro.latitud}, ${centro.longitud}]`);
    console.log(`📏 Distancia: ${distancia}m, Radio: ${radioAsistencia}m`);

    // Aplicar algoritmos de geofencing
    const resultadoEstricto = algoritmoEstricto(distancia, radioAsistencia);
    const resultadoRelajado = algoritmoRelajado(distancia, radioAsistencia, context.accuracy);
    const resultadoAdaptativo = algoritmoAdaptativo(distancia, radioAsistencia, context);

    // Determinar resultado final (consenso de algoritmos)
    const algoritmosDentro = [resultadoEstricto, resultadoRelajado, resultadoAdaptativo]
      .filter(r => r.isInside).length;

    const estaAdentro = algoritmosDentro >= 2;
    const confianza = algoritmosDentro / 3;

    const resultado = {
      estaAdentro,
      distancia,
      radioAsistencia,
      confianza,
      algoritmos: {
        estricto: resultadoEstricto,
        relajado: resultadoRelajado,
        adaptativo: resultadoAdaptativo
      },
      timestamp: new Date().toISOString()
    };

    console.log(`🎯 Resultado geofencing: ${estaAdentro ? 'DENTRO' : 'FUERA'} (Confianza: ${(confianza * 100).toFixed(1)}%)`);
    
    return resultado;

  } catch (error) {
    console.error('❌ Error en verificarGeofencing:', error.message);
    return {
      estaAdentro: false,
      error: error.message,
      timestamp: new Date().toISOString()
    };
  }
}

/**
 * Algoritmo de geofencing estricto - Solo considera la distancia exacta
 * @param {number} distancia - Distancia en metros
 * @param {number} radio - Radio en metros
 * @returns {Object} - Resultado del algoritmo
 */
function algoritmoEstricto(distancia, radio) {
  const isInside = distancia <= radio;
  const confianza = isInside ? Math.max(0, (radio - distancia) / radio) : 0;
  
  return {
    isInside,
    confianza,
    algoritmo: 'estricto',
    mensaje: `Distancia ${distancia}m ${isInside ? '≤' : '>'} Radio ${radio}m`
  };
}

/**
 * Algoritmo de geofencing relajado - Considera precisión GPS
 * @param {number} distancia - Distancia en metros
 * @param {number} radio - Radio en metros
 * @param {number} accuracy - Precisión GPS en metros
 * @returns {Object} - Resultado del algoritmo
 */
function algoritmoRelajado(distancia, radio, accuracy = 10) {
  // Si la precisión GPS es baja, ser más permisivo
  const margenError = Math.max(accuracy, 5);
  const radioAjustado = radio + margenError;
  
  const isInside = distancia <= radioAjustado;
  const confianza = isInside ? Math.max(0, (radioAjustado - distancia) / radioAjustado) : 0;
  
  return {
    isInside,
    confianza,
    algoritmo: 'relajado',
    mensaje: `Distancia ${distancia}m ${isInside ? '≤' : '>'} Radio ajustado ${radioAjustado}m (margen: +${margenError}m)`
  };
}

/**
 * Algoritmo de geofencing adaptativo - Considera contexto y historial
 * @param {number} distancia - Distancia en metros
 * @param {number} radio - Radio en metros
 * @param {Object} context - Contexto adicional
 * @returns {Object} - Resultado del algoritmo
 */
function algoritmoAdaptativo(distancia, radio, context = {}) {
  const { accuracy = 10, speed = 0, bearing = 0, time = new Date() } = context;
  
  let factorAjuste = 1;
  
  // Si el usuario se está moviendo rápido, ser más permisivo
  if (speed > 5) { // m/s (18 km/h)
    factorAjuste *= 1.2;
  }
  
  // Si la precisión GPS es muy baja, ser más permisivo
  if (accuracy > 20) {
    factorAjuste *= 1.3;
  }
  
  // Durante horas pico (inicio de clases), ser ligeramente más permisivo
  const hora = time.getHours();
  if ((hora >= 6 && hora <= 9) || (hora >= 12 && hora <= 14) || (hora >= 18 && hora <= 20)) {
    factorAjuste *= 1.1;
  }
  
  const radioAdaptativo = radio * factorAjuste;
  const isInside = distancia <= radioAdaptativo;
  const confianza = isInside ? Math.max(0, (radioAdaptativo - distancia) / radioAdaptativo) : 0;
  
  return {
    isInside,
    confianza,
    algoritmo: 'adaptativo',
    factorAjuste,
    mensaje: `Distancia ${distancia}m ${isInside ? '≤' : '>'} Radio adaptativo ${radioAdaptativo.toFixed(1)}m (factor: ${factorAjuste.toFixed(2)})`
  };
}

/**
 * Procesar asistencia automática cuando un usuario entra en el geofence
 * @param {string} userId - ID del usuario
 * @param {number} userLat - Latitud del usuario
 * @param {number} userLng - Longitud del usuario
 * @param {Object} context - Contexto adicional
 * @returns {Promise<Object>} - Resultado del procesamiento
 */
async function procesarAsistenciaAutomatica(userId, userLat, userLng, context = {}) {
  try {
    const db = getFirestore();
    const ahora = new Date();
    
    console.log(`🔍 Procesando asistencia automática para usuario: ${userId}`);

    // Buscar eventos activos en este momento
    const eventosActivos = await db.collection('eventos')
      .where('activo', '==', true)
      .get();

    if (eventosActivos.empty) {
      return {
        success: false,
        mensaje: 'No hay eventos activos en este momento',
        timestamp: ahora.toISOString()
      };
    }

    const resultados = [];

    // Verificar cada evento activo
    for (const eventoDoc of eventosActivos.docs) {
      const evento = { id: eventoDoc.id, ...eventoDoc.data() };
      
      // Verificar si el evento está en horario
      const { programacion } = evento;
      const fechaEvento = programacion.fecha.toDate();
      const horaInicio = programacion.horaInicio;
      const horaFin = programacion.horaFin;
      
      // Solo procesar eventos de hoy
      if (fechaEvento.toDateString() !== ahora.toDateString()) {
        continue;
      }

      // Verificar si estamos en el horario del evento (con margen de 30 min antes y después)
      const [horaInicioH, horaInicioM] = horaInicio.split(':').map(Number);
      const [horaFinH, horaFinM] = horaFin.split(':').map(Number);
      
      const inicioEvento = new Date(fechaEvento);
      inicioEvento.setHours(horaInicioH, horaInicioM - 30, 0, 0); // 30 min antes
      
      const finEvento = new Date(fechaEvento);
      finEvento.setHours(horaFinH, horaFinM + 30, 0, 0); // 30 min después
      
      if (ahora < inicioEvento || ahora > finEvento) {
        continue;
      }

      // Verificar geofencing
      const resultadoGeo = await verificarGeofencing(userLat, userLng, evento, context);
      
      if (resultadoGeo.estaAdentro && resultadoGeo.confianza >= 0.6) {
        // Verificar si ya tiene asistencia registrada
        const asistenciaExistente = await db.collection('asistencias')
          .where('eventoId', '==', evento.id)
          .where('estudianteId', '==', userId)
          .get();

        if (!asistenciaExistente.empty) {
          resultados.push({
            eventoId: evento.id,
            eventoNombre: evento.titulo,
            accion: 'ya_registrada',
            mensaje: 'Asistencia ya estaba registrada'
          });
          continue;
        }

        // Determinar estado de asistencia basado en la hora
        let estado = 'presente_a_tiempo';
        const inicioEventoReal = new Date(fechaEvento);
        inicioEventoReal.setHours(horaInicioH, horaInicioM, 0, 0);
        
        if (ahora < inicioEventoReal) {
          estado = 'presente_temprano';
        } else if (ahora > inicioEventoReal) {
          const minutosRetraso = (ahora - inicioEventoReal) / (1000 * 60);
          if (minutosRetraso > 10) {
            estado = 'presente_tarde';
          }
        }

        // Registrar asistencia
        const nuevaAsistencia = {
          eventoId: evento.id,
          estudianteId: userId,
          estado,
          timestamp: ahora.toISOString(),
          ubicacion: {
            latitud: userLat,
            longitud: userLng,
            accuracy: context.accuracy || null
          },
          geofencing: resultadoGeo,
          fechaCreacion: ahora,
          automatica: true
        };

        await db.collection('asistencias').add(nuevaAsistencia);
        
        // Enviar notificación
        await sendAttendanceNotification(userId, evento.titulo, estado);

        resultados.push({
          eventoId: evento.id,
          eventoNombre: evento.titulo,
          accion: 'registrada',
          estado,
          mensaje: `Asistencia registrada como ${estado}`
        });

        console.log(`✅ Asistencia automática registrada - Usuario: ${userId}, Evento: ${evento.titulo}, Estado: ${estado}`);
      }
    }

    return {
      success: true,
      resultados,
      timestamp: ahora.toISOString()
    };

  } catch (error) {
    console.error('❌ Error en procesarAsistenciaAutomatica:', error.message);
    return {
      success: false,
      error: error.message,
      timestamp: new Date().toISOString()
    };
  }
}

module.exports = {
  verificarGeofencing,
  procesarAsistenciaAutomatica,
  algoritmoEstricto,
  algoritmoRelajado,
  algoritmoAdaptativo
};