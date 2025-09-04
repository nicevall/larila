// src/controllers/dashboard.controller.js
// Controlador de dashboard híbrido con Firestore

const { getFirestore } = require('../config/firestore');
const { broadcast } = require('../config/websocket');
const logger = require('../config/logger');

exports.getMetrics = async (req, res) => {
  try {
    const db = getFirestore();
    const metricsSnapshot = await db.collection('metrics').get();
    
    const metrics = [];
    metricsSnapshot.forEach(doc => {
      const data = doc.data();
      metrics.push({
        id: doc.id,
        metric: doc.id,
        ...data,
        lastUpdated: data.lastUpdated?.toDate ? data.lastUpdated.toDate() : data.lastUpdated
      });
    });

    res.json({
      ok: true,
      metrics
    });
  } catch (err) {
    logger.error('❌ Error obteniendo métricas:', err);
    res.status(500).json({ 
      ok: false,
      error: 'Error al obtener metricas', 
      message: err.message 
    });
  }
};

exports.updateMetric = async (req, res) => {
  const { metric, value } = req.body;
  if (!metric || value === undefined) {
    return res.status(400).json({ 
      ok: false,
      error: 'metric y value son requeridos' 
    });
  }
  try {
    const db = getFirestore();
    const metricRef = db.collection('metrics').doc(metric);
    
    const updateData = {
      value: value,
      lastUpdated: new Date()
    };
    
    await metricRef.set(updateData, { merge: true });
    
    const data = {
      id: metric,
      metric,
      ...updateData
    };
    
    broadcast({ type: 'metric-update', data });
    
    logger.info(`✅ Métrica actualizada: ${metric} = ${value}`);
    
    res.json({
      ok: true,
      data
    });
  } catch (err) {
    logger.error('❌ Error actualizando métrica:', err);
    res.status(500).json({ 
      ok: false,
      error: 'Error al actualizar metrica', 
      message: err.message 
    });
  }
};

exports.getEventMetrics = async (req, res) => {
  try {
    const db = getFirestore();
    const eventMetricDoc = await db.collection('eventMetrics').doc(req.params.id).get();
    
    let metrics = {};
    if (eventMetricDoc.exists) {
      const data = eventMetricDoc.data();
      metrics = {
        id: req.params.id,
        ...data,
        lastUpdated: data.lastUpdated?.toDate ? data.lastUpdated.toDate() : data.lastUpdated
      };
    }

    res.json({
      ok: true,
      metrics
    });
  } catch (err) {
    logger.error('❌ Error obteniendo métricas de evento:', err);
    res.status(500).json({ 
      ok: false,
      error: 'Error al obtener metricas de evento', 
      message: err.message 
    });
  }
};

// Obtener métricas generales del dashboard con Firestore
exports.getDashboardOverview = async (req, res) => {
  try {
    const db = getFirestore();
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevMonthStart = new Date(startOfMonth);
    prevMonthStart.setMonth(prevMonthStart.getMonth() - 1);
    const prevMonthEnd = new Date(startOfMonth.getTime() - 1);

    // Filtro de eventos por rol
    const isDocente = req.user.rol === 'profesor';
    
    // Obtener eventos
    let eventosQuery = db.collection('eventos');
    if (isDocente) {
      eventosQuery = eventosQuery.where('creadorId', '==', req.user.id);
    }
    
    const eventosSnapshot = await eventosQuery.get();
    const eventos = [];
    const eventIds = [];
    
    eventosSnapshot.forEach(doc => {
      const data = doc.data();
      eventos.push({ id: doc.id, ...data });
      eventIds.push(doc.id);
    });

    // Contar eventos por categoría
    const totalEventos = eventos.length;
    const eventosMes = eventos.filter(e => {
      const fechaCreacion = e.fechaCreacion?.toDate ? e.fechaCreacion.toDate() : new Date(e.fechaCreacion);
      return fechaCreacion >= startOfMonth;
    }).length;
    
    const eventosPrevMes = eventos.filter(e => {
      const fechaCreacion = e.fechaCreacion?.toDate ? e.fechaCreacion.toDate() : new Date(e.fechaCreacion);
      return fechaCreacion >= prevMonthStart && fechaCreacion <= prevMonthEnd;
    }).length;
    
    const eventosActivos = eventos.filter(e => e.estado === 'activo').length;

    const cambioEventosMes = eventosPrevMes
      ? ((eventosMes - eventosPrevMes) * 100) / eventosPrevMes
      : null;

    // Obtener asistencias
    let asistenciasQuery = db.collection('asistencias');
    if (isDocente && eventIds.length > 0) {
      asistenciasQuery = asistenciasQuery.where('eventoId', 'in', eventIds.slice(0, 10)); // Firestore limit
    }
    
    const asistenciasSnapshot = await asistenciasQuery.get();
    const asistencias = [];
    
    asistenciasSnapshot.forEach(doc => {
      const data = doc.data();
      asistencias.push({ id: doc.id, ...data });
    });

    const totalAsistencias = asistencias.length;

    // Calcular asistencias semanales
    const startOfWeek = new Date(now);
    const diffToMonday = (startOfWeek.getDay() + 6) % 7;
    startOfWeek.setDate(startOfWeek.getDate() - diffToMonday);
    startOfWeek.setHours(0, 0, 0, 0);

    const prevWeekStart = new Date(startOfWeek);
    prevWeekStart.setDate(prevWeekStart.getDate() - 7);
    const prevWeekEnd = new Date(startOfWeek.getTime() - 1);

    const asistenciasSemana = asistencias.filter(a => {
      const fechaCreacion = a.fechaCreacion?.toDate ? a.fechaCreacion.toDate() : new Date(a.fechaCreacion);
      return fechaCreacion >= startOfWeek;
    }).length;
    
    const asistenciasSemanaPrev = asistencias.filter(a => {
      const fechaCreacion = a.fechaCreacion?.toDate ? a.fechaCreacion.toDate() : new Date(a.fechaCreacion);
      return fechaCreacion >= prevWeekStart && fechaCreacion <= prevWeekEnd;
    }).length;

    const cambioAsistenciasSemana = asistenciasSemanaPrev
      ? ((asistenciasSemana - asistenciasSemanaPrev) * 100) / asistenciasSemanaPrev
      : null;

    // Calcular promedio de asistencia por evento
    const eventosConCapacidad = eventos.filter(e => e.capacidadMaxima && e.capacidadMaxima > 0);
    let promedioAsistenciaPorcentaje = 0;
    
    if (eventosConCapacidad.length > 0) {
      const porcentajes = eventosConCapacidad.map(evento => {
        const asistenciasEvento = asistencias.filter(a => a.eventoId === evento.id).length;
        return (asistenciasEvento / evento.capacidadMaxima) * 100;
      });
      promedioAsistenciaPorcentaje = porcentajes.reduce((acc, p) => acc + p, 0) / porcentajes.length;
    }

    // Eventos por tipo
    const tipoContadores = {};
    eventos.forEach(evento => {
      const tipo = evento.tipo || 'Sin tipo';
      tipoContadores[tipo] = (tipoContadores[tipo] || 0) + 1;
    });
    
    const eventosPorTipo = Object.entries(tipoContadores).map(([tipo, total]) => ({
      tipo,
      total,
      porcentaje: totalEventos ? (total * 100) / totalEventos : 0
    }));

    // Actividad reciente (eventos activos)
    const actividadReciente = eventos
      .filter(e => e.estado === 'activo')
      .sort((a, b) => {
        const fechaA = a.fechaCreacion?.toDate ? a.fechaCreacion.toDate() : new Date(a.fechaCreacion);
        const fechaB = b.fechaCreacion?.toDate ? b.fechaCreacion.toDate() : new Date(b.fechaCreacion);
        return fechaB - fechaA;
      })
      .slice(0, 10)
      .map(e => ({
        id: e.id,
        nombre: e.nombre,
        fechaInicio: e.fechaInicio?.toDate ? e.fechaInicio.toDate() : e.fechaInicio,
        fechaFin: e.fechaFin?.toDate ? e.fechaFin.toDate() : e.fechaFin,
        fechaCreacion: e.fechaCreacion?.toDate ? e.fechaCreacion.toDate() : e.fechaCreacion
      }));

    logger.info(`✅ Dashboard overview generado para ${req.user.rol}: ${totalEventos} eventos, ${totalAsistencias} asistencias`);

    // Respuesta final
    res.json({
      ok: true,
      totalEventos,
      cambioEventosMes,
      eventosActivos,
      totalAsistentes: totalAsistencias,
      cambioAsistenciasSemana,
      promedioAsistenciaPorcentaje: Math.round(promedioAsistenciaPorcentaje * 100) / 100,
      eventosPorTipo,
      actividadReciente,
      periodo: {
        mes: now.getMonth() + 1,
        ano: now.getFullYear(),
        semana: Math.ceil((now.getDate() - startOfWeek.getDate()) / 7)
      }
    });
  } catch (err) {
    logger.error('❌ Error obteniendo overview del dashboard:', err);
    res.status(500).json({
      ok: false,
      error: 'Error al obtener estadísticas',
      message: err.message
    });
  }
};



exports.getEventMetrics = async (req, res) => {
  try {
    const db = getFirestore();
    const eventMetricDoc = await db.collection('eventMetrics').doc(req.params.id).get();
    
    let metrics = {
      eventoId: req.params.id,
      dentroDelRango: 0,
      fueraDelRango: 0,
      totalAsistencias: 0
    };
    
    if (eventMetricDoc.exists) {
      const data = eventMetricDoc.data();
      metrics = {
        eventoId: req.params.id,
        dentroDelRango: data.dentroDelRango || 0,
        fueraDelRango: data.fueraDelRango || 0,
        totalAsistencias: data.totalAsistencias || 0,
        lastUpdated: data.lastUpdated?.toDate ? data.lastUpdated.toDate() : data.lastUpdated
      };
    }

    res.json({
      ok: true,
      metrics
    });
  } catch (err) {
    logger.error('❌ Error obteniendo métricas de evento:', err);
    res.status(500).json({ 
      ok: false,
      error: 'Error al obtener metricas de evento', 
      message: err.message 
    });
  }
};

// Métricas específicas para estudiantes
exports.getStudentMetrics = async (req, res) => {
  try {
    const db = getFirestore();
    const studentId = req.user.id;
    
    // Obtener asistencias del estudiante
    const asistenciasSnapshot = await db.collection('asistencias')
      .where('usuarioId', '==', studentId)
      .get();
    
    const asistencias = [];
    asistenciasSnapshot.forEach(doc => {
      const data = doc.data();
      asistencias.push({ id: doc.id, ...data });
    });

    // Obtener eventos disponibles para el estudiante
    const eventosSnapshot = await db.collection('eventos')
      .where('estado', '==', 'activo')
      .get();
    
    const eventos = [];
    eventosSnapshot.forEach(doc => {
      const data = doc.data();
      eventos.push({ id: doc.id, ...data });
    });

    // Calcular métricas básicas
    const totalAsistencias = asistencias.length;
    const totalEventosDisponibles = eventos.length;
    const asistenciasCompletas = asistencias.filter(a => a.estado === 'presente').length;
    
    const porcentajeAsistencia = totalEventosDisponibles > 0 
      ? Math.round((asistenciasCompletas / totalEventosDisponibles) * 100)
      : 0;

    // Asistencias de esta semana
    const now = new Date();
    const startOfWeek = new Date(now);
    const diffToMonday = (startOfWeek.getDay() + 6) % 7;
    startOfWeek.setDate(startOfWeek.getDate() - diffToMonday);
    startOfWeek.setHours(0, 0, 0, 0);

    const asistenciasSemana = asistencias.filter(a => {
      const fechaCreacion = a.fechaCreacion?.toDate ? a.fechaCreacion.toDate() : new Date(a.fechaCreacion);
      return fechaCreacion >= startOfWeek;
    }).length;

    logger.info(`✅ Métricas de estudiante generadas para ${studentId}: ${totalAsistencias} asistencias`);

    res.json({
      ok: true,
      metrics: [
        {
          id: 'total_asistencias',
          metric: 'total_asistencias',
          value: totalAsistencias,
          label: 'Total Asistencias'
        },
        {
          id: 'eventos_disponibles',
          metric: 'eventos_disponibles',
          value: totalEventosDisponibles,
          label: 'Eventos Disponibles'
        },
        {
          id: 'porcentaje_asistencia',
          metric: 'porcentaje_asistencia',
          value: porcentajeAsistencia,
          label: 'Porcentaje de Asistencia'
        },
        {
          id: 'asistencias_semana',
          metric: 'asistencias_semana',
          value: asistenciasSemana,
          label: 'Asistencias esta Semana'
        }
      ]
    });
  } catch (err) {
    logger.error('❌ Error obteniendo métricas de estudiante:', err);
    res.status(500).json({ 
      ok: false,
      error: 'Error al obtener métricas de estudiante', 
      message: err.message 
    });
  }
};