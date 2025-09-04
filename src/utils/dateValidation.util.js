// src/utils/dateValidation.util.js
// Utilidades para validación de fechas en eventos

const appConfig = require('../config/app.config');
const logger = require('../config/logger');

/**
 * Validar si una fecha está en el pasado
 * @param {Date|string} fecha - Fecha a validar
 * @param {number} toleranciaMinutos - Tolerancia en minutos (opcional)
 * @returns {boolean} - true si la fecha está en el pasado
 */
function esFechaEnElPasado(fecha, toleranciaMinutos = null) {
  const tolerancia = toleranciaMinutos || appConfig.restricciones.toleranciaMinutos;
  const fechaValidacion = new Date(fecha);
  const ahora = new Date();
  
  // Restar tolerancia al momento actual
  ahora.setMinutes(ahora.getMinutes() - tolerancia);
  
  const esEnElPasado = fechaValidacion < ahora;
  
  if (appConfig.desarrollo.mostrarLogsFechas) {
    logger.debug(`📅 Validación de fecha: ${fechaValidacion.toISOString()} vs ${ahora.toISOString()} = ${esEnElPasado ? 'PASADO' : 'FUTURO'}`);
  }
  
  return esEnElPasado;
}

/**
 * Validar si una fecha está demasiado en el futuro
 * @param {Date|string} fecha - Fecha a validar
 * @returns {boolean} - true si la fecha está demasiado en el futuro
 */
function esFechaMuyEnElFuturo(fecha) {
  const fechaValidacion = new Date(fecha);
  const limiteFuturo = new Date();
  limiteFuturo.setDate(limiteFuturo.getDate() + appConfig.validaciones.maximoDiasEnElFuturo);
  
  return fechaValidacion > limiteFuturo;
}

/**
 * Validar duración de evento
 * @param {Date|string} fechaInicio - Fecha de inicio
 * @param {Date|string} fechaFin - Fecha de fin
 * @returns {boolean} - true si la duración es válida
 */
function esDuracionValida(fechaInicio, fechaFin) {
  const inicio = new Date(fechaInicio);
  const fin = new Date(fechaFin);
  
  if (fin <= inicio) {
    return false;
  }
  
  const diferenciaDias = Math.ceil((fin - inicio) / (1000 * 60 * 60 * 24));
  return diferenciaDias <= appConfig.validaciones.maximaDuracionEventoDias;
}

/**
 * Validar fechas de evento completas
 * @param {Object} datosEvento - Datos del evento a validar
 * @returns {Object} - Resultado de validación
 */
function validarFechasEvento(datosEvento) {
  const { fechaInicio, fechaFin } = datosEvento;
  const errores = [];
  const advertencias = [];
  
  // Si está habilitado el salto de validaciones para desarrollo
  if (appConfig.desarrollo.saltarValidacionFechas) {
    logger.warn('⚠️ Validaciones de fecha deshabilitadas para desarrollo');
    return { valido: true, errores: [], advertencias: ['Validaciones deshabilitadas para desarrollo'] };
  }
  
  // Validar fecha de inicio
  if (fechaInicio) {
    // Validar si está en el pasado (solo si no se permiten fechas pasadas)
    if (!appConfig.restricciones.permitirFechasPasadas && esFechaEnElPasado(fechaInicio)) {
      errores.push(`La fecha de inicio (${new Date(fechaInicio).toLocaleDateString()}) no puede ser anterior a la fecha actual`);
    }
    
    // Validar si está muy en el futuro
    if (esFechaMuyEnElFuturo(fechaInicio)) {
      errores.push(`La fecha de inicio no puede ser superior a ${appConfig.validaciones.maximoDiasEnElFuturo} días en el futuro`);
    }
  }
  
  // Validar fecha de fin si existe
  if (fechaFin) {
    if (!appConfig.restricciones.permitirFechasPasadas && esFechaEnElPasado(fechaFin)) {
      errores.push(`La fecha de fin (${new Date(fechaFin).toLocaleDateString()}) no puede ser anterior a la fecha actual`);
    }
    
    if (esFechaMuyEnElFuturo(fechaFin)) {
      errores.push(`La fecha de fin no puede ser superior a ${appConfig.validaciones.maximoDiasEnElFuturo} días en el futuro`);
    }
  }
  
  // Validar duración si hay ambas fechas
  if (fechaInicio && fechaFin) {
    if (!esDuracionValida(fechaInicio, fechaFin)) {
      errores.push(`La duración del evento no puede exceder ${appConfig.validaciones.maximaDuracionEventoDias} días`);
    }
    
    if (new Date(fechaFin) <= new Date(fechaInicio)) {
      errores.push('La fecha de fin debe ser posterior a la fecha de inicio');
    }
  }
  
  // Agregar advertencias si se están permitiendo fechas pasadas
  if (appConfig.restricciones.permitirFechasPasadas) {
    advertencias.push('Modo de prueba: Se permiten fechas pasadas');
  }
  
  const resultado = {
    valido: errores.length === 0,
    errores,
    advertencias,
    configuracion: {
      permitirFechasPasadas: appConfig.restricciones.permitirFechasPasadas,
      toleranciaMinutos: appConfig.restricciones.toleranciaMinutos
    }
  };
  
  if (appConfig.desarrollo.mostrarLogsFechas) {
    logger.debug('📅 Resultado validación fechas:', resultado);
  }
  
  return resultado;
}

/**
 * Generar mensaje de error amigable para fechas
 * @param {Array} errores - Lista de errores
 * @returns {string} - Mensaje formateado
 */
function generarMensajeError(errores) {
  if (errores.length === 0) return '';
  
  if (errores.length === 1) {
    return errores[0];
  }
  
  return `Se encontraron ${errores.length} problemas con las fechas:\n- ${errores.join('\n- ')}`;
}

module.exports = {
  esFechaEnElPasado,
  esFechaMuyEnElFuturo,
  esDuracionValida,
  validarFechasEvento,
  generarMensajeError
};