let wss;
const logger = require('./logger');
const { getFirestore } = require('./firestore');

/**
 * Inicializa el servidor WebSocket y maneja los mensajes de los clientes.
 * Actualizado para usar Firestore en lugar de MongoDB.
 */
function initWebSocket(server) {
  const WebSocket = require('ws');

  wss = new WebSocket.Server({ server });
  logger.info('🧩 WebSocket server iniciado (Firestore)');

  // Escuchar conexiones entrantes
  wss.on('connection', ws => {
    ws.on('message', async msg => {
      try {
        const data = JSON.parse(msg);

        // Manejar cambio de estado de eventos
        if (data.type === 'change-event-status' && data.id && data.estado) {
          const db = getFirestore();
          const eventoDoc = await db.collection('eventos').doc(data.id).get();

          if (eventoDoc.exists) {
            await eventoDoc.ref.update({
              estado: data.estado,
              fechaActualizacion: new Date()
            });

            broadcast({
              type: 'event-status',
              evento: data.id,
              estado: data.estado
            });

            logger.info(`🔄 Estado de evento ${data.id} cambiado a: ${data.estado}`);
          }
        }
      } catch (error) {
        logger.error('Error procesando mensaje WS', error);
      }
    });
  });
}

/**
 * Envía un mensaje JSON a todos los clientes conectados.
 */
function broadcast(data) {
  if (!wss) return;
  const msg = JSON.stringify(data);
  const WebSocket = require('ws');
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

module.exports = { initWebSocket, broadcast };
