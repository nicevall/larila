require('dotenv').config(); // ✅ Cargar variables de entorno primero
const createError = require('http-errors');
const { initFirestore } = require('./src/config/firestore'); // 🔥 Firestore configuración (reemplaza MongoDB)
const express = require('express');
const http = require('http');
const path = require('path');
const cookieParser = require('cookie-parser');
const logger = require('morgan');
const cors = require('cors');

// Rutas API
const authRoutes = require('./src/routes/auth.routes'); // 🔐 Rutas de autenticación híbrida
const eventoRoutes = require('./src/routes/eventos.routes');
const usuarioRoutes = require('./src/routes/usuarios.routes');
const asistenciaRoutes = require('./src/routes/asistencia.routes');
const locationRoutes = require('./src/routes/location.routes');
const dashboardRoutes = require('./src/routes/dashboard.routes');
const justificacionRoutes = require('./src/routes/justificaciones.routes');
const testRoutes = require('./src/routes/test.routes');
const firebaseRoutes = require('./src/routes/firebase.routes'); // 🔥 Rutas Firebase (legacy)
const firestoreRoutes = require('./src/routes/firestore.routes'); // 🔥 Rutas Firestore híbrido
const pushRoutes = require('./src/routes/push.routes'); // 📱 Rutas de notificaciones push
const eventosAvanzadosRoutes = require('./src/routes/eventosAvanzados.routes'); // 🗓️ Eventos multi-día avanzados
const tiempoGraciaRoutes = require('./src/routes/tiempoGracia.routes'); // ⏰ Sistema de tiempo de gracia
const notificacionesInteligentesRoutes = require('./src/routes/notificacionesInteligentes.routes'); // 🔔 Notificaciones push inteligentes
const promediosConfigurablesRoutes = require('./src/routes/promediosConfigurables.routes'); // 📊 Cálculo de promedios configurables
// const migrationRoutes = require('./src/routes/migration.routes'); // 🔄 Rutas de migración temporal (archivo no encontrado)

// 🚫 CRON JOBS DESHABILITADOS PARA DEMO (usan MongoDB en lugar de Firestore)
// require('./src/cron/asistenciaCron');
// require('./src/cron/eventoCron');

// ⏰ CRON JOB ACTIVO: Recordatorios de eventos (compatible con Firestore)
const { initEventReminderCron } = require('./src/cron/eventReminder.cron');

// 🔄 SISTEMA DE TRANSICIONES AUTOMÁTICAS Y CRON JOBS AVANZADOS
const transicionesAutomaticasService = require('./src/services/transicionesAutomaticas.service');

const { initWebSocket } = require('./src/config/websocket');


const swaggerUi = require('swagger-ui-express');
const SwaggerDocumentation = require('./swagger_output.json');




const app = express();

// Configurar puerto
const port = normalizePort(process.env.PORT || '8080');
app.set('port', port);


// Configuración CORS
app.use(cors());


// 🔥 Inicializar Firestore (reemplaza MongoDB)
try {
  initFirestore();
  console.log('✅ Sistema híbrido Node.js + Firestore inicializado');
} catch (error) {
  console.error('❌ Error inicializando Firestore:', error.message);
  process.exit(1); // Fallar si no hay conexión a Firestore
}



// No se utilizan vistas, se responde siempre en formato JSON

// Middlewares generales
app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// 📌 Rutas API
app.use('/api/auth', authRoutes); // 🔐 Rutas de autenticación PRIMERO
app.use('/api/usuarios', usuarioRoutes);
app.use('/api/eventos', eventoRoutes);
app.use('/api/asistencia', asistenciaRoutes);
app.use('/api/location', locationRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/justificaciones', justificacionRoutes);
app.use('/api', testRoutes);
app.use('/api/firebase', firebaseRoutes); // 🔥 Rutas Firebase (legacy)
app.use('/api/firestore', firestoreRoutes); // 🔥 Rutas Firestore híbrido
app.use('/api/push', pushRoutes); // 📱 Rutas de notificaciones push
app.use('/api/eventos-avanzados', eventosAvanzadosRoutes); // 🗓️ Eventos multi-día avanzados
app.use('/api/tiempo-gracia', tiempoGraciaRoutes); // ⏰ Sistema de tiempo de gracia
app.use('/api/notificaciones-inteligentes', notificacionesInteligentesRoutes); // 🔔 Notificaciones push inteligentes
app.use('/api/promedios-configurables', promediosConfigurablesRoutes); // 📊 Cálculo de promedios configurables
// app.use('/api/migration', migrationRoutes); // 🔄 Rutas de migración temporal (archivo no encontrado)


app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(SwaggerDocumentation));


console.log(app._router.stack);

// Capturar 404
app.use((req, res, next) => {
  next(createError(404));
});

// Manejo de errores
app.use((err, req, res, next) => {
  console.info('❌ Error:', err.message);

  res.status(err.status || 500);

  // Respuesta en JSON para cualquier ruta
  res.json({
    error: err.message || 'Error interno del servidor'
  });
});

// Crear servidor y escuchar
const server = http.createServer(app);
initWebSocket(server);
server.listen(port, '0.0.0.0', () => {
  console.info(`🚀 Servidor escuchando en http://0.0.0.0:${port}`);
  
  // Inicializar cron job de recordatorios después de que el servidor esté listo
  initEventReminderCron();
  
  // 🔄 Inicializar sistema de transiciones automáticas
  setTimeout(async () => {
    try {
      await transicionesAutomaticasService.inicializar();
      console.info('✅ Sistema de transiciones automáticas inicializado');
    } catch (error) {
      console.error('❌ Error inicializando transiciones automáticas:', error);
    }
  }, 2000); // Delay para asegurar que Firestore esté completamente listo
});
server.on('error', onError);
server.on('listening', onListening);

function normalizePort(val) {

  const port = parseInt(val, 10);
  if (isNaN(port)) return val;
  if (port >= 0) return port;
  return false;
}

function onError(error) {
  if (error.syscall !== 'listen') throw error;
  const bind = typeof port === 'string' ? 'Pipe ' + port : 'Port ' + port;
  switch (error.code) {
    case 'EACCES':
      console.error(bind + ' requiere privilegios elevados');
      process.exit(1);
    case 'EADDRINUSE':
      console.error(bind + ' ya está en uso');
      process.exit(1);
    default:
      throw error;
  }
}

function onListening() {
  const addr = server.address();
  const bind = typeof addr === 'string' ? 'pipe ' + addr : 'port ' + addr.port;
  console.info('Escuchando en ' + bind);
}

module.exports = app;
