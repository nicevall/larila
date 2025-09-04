// src/config/firebase.js - Configuración Firebase Admin SDK
const admin = require('firebase-admin');
const path = require('path');

// Variable para verificar si ya se inicializó Firebase
let firebaseInitialized = false;

/**
 * Inicializar Firebase Admin SDK
 * @returns {admin.app.App} - Instancia de Firebase Admin
 */
function initFirebase() {
  if (firebaseInitialized) {
    return admin.app();
  }

  try {
    // Ruta al archivo de credenciales (debe estar en la raíz del proyecto)
    const serviceAccountPath = path.join(__dirname, '../../firebase-service-account.json');
    
    // Verificar si existe el archivo de credenciales
    const serviceAccount = require(serviceAccountPath);
    
    // Inicializar Firebase Admin SDK
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      databaseURL: `https://${serviceAccount.project_id}-default-rtdb.firebaseio.com` // Para Realtime DB si se usa
    });

    firebaseInitialized = true;
    console.log('✅ Firebase Admin SDK inicializado correctamente');
    
    return admin.app();
    
  } catch (error) {
    console.error('❌ Error al inicializar Firebase Admin SDK:', error.message);
    console.log('📝 Asegúrate de tener el archivo firebase-service-account.json en la carpeta back_movil/');
    throw error;
  }
}

/**
 * Obtener instancia de Firestore
 * @returns {admin.firestore.Firestore} - Instancia de Firestore
 */
function getFirestore() {
  if (!firebaseInitialized) {
    initFirebase();
  }
  return admin.firestore();
}

/**
 * Obtener instancia de Firebase Messaging (FCM)
 * @returns {admin.messaging.Messaging} - Instancia de FCM
 */
function getMessaging() {
  if (!firebaseInitialized) {
    initFirebase();
  }
  return admin.messaging();
}

/**
 * Obtener instancia de Firebase Auth
 * @returns {admin.auth.Auth} - Instancia de Auth
 */
function getAuth() {
  if (!firebaseInitialized) {
    initFirebase();
  }
  return admin.auth();
}

module.exports = {
  initFirebase,
  getFirestore,
  getMessaging,
  getAuth,
  admin
};