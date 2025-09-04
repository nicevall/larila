// src/config/app.config.js
// Configuración general de la aplicación

module.exports = {
  // Configuración de restricciones
  restricciones: {
    // Restricción de fechas pasadas para eventos
    // Se puede deshabilitar para testing estableciendo la variable de entorno ALLOW_PAST_DATES=true
    permitirFechasPasadas: process.env.ALLOW_PAST_DATES === 'true' || process.env.NODE_ENV === 'test',
    
    // Tolerancia en minutos para crear eventos "cercanos" al presente (por defecto 5 minutos)
    toleranciaMinutos: parseInt(process.env.DATE_TOLERANCE_MINUTES) || 5
  },

  // Configuración de validaciones
  validaciones: {
    // Tiempo máximo en el futuro que se puede programar un evento (en días)
    maximoDiasEnElFuturo: parseInt(process.env.MAX_FUTURE_DAYS) || 365,
    
    // Duración máxima de un evento en días
    maximaDuracionEventoDias: parseInt(process.env.MAX_EVENT_DURATION_DAYS) || 30
  },

  // Configuración de desarrollo/testing
  desarrollo: {
    mostrarLogsFechas: process.env.LOG_DATE_VALIDATIONS === 'true',
    saltarValidacionFechas: process.env.SKIP_DATE_VALIDATION === 'true'
  }
};