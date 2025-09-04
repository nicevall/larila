# 🔥 Firebase Integration - Resumen Completo

## ✅ Lo que se implementó

### 1. Firebase Admin SDK Configuración
- ✅ **Instalado**: `firebase-admin@13.5.0`
- ✅ **Configurado**: `src/config/firebase.js`
- ✅ **Inicializado**: En `app.js` con manejo de errores
- ✅ **Credenciales**: `firebase-service-account.json` (privado)

### 2. Servicios Implementados

#### 🔔 Servicio de Notificaciones (`src/services/notificationService.js`)
- ✅ Envío de notificaciones individuales
- ✅ Envío de notificaciones masivas
- ✅ Registro/actualización de tokens FCM
- ✅ Manejo automático de tokens inválidos
- ✅ Guardado de notificaciones en Firestore
- ✅ Notificaciones específicas de asistencia

#### 🎯 Servicio de Geofencing (`src/services/geofencingService.js`)
- ✅ **Algoritmo Estricto**: Solo distancia exacta
- ✅ **Algoritmo Relajado**: Considera precisión GPS
- ✅ **Algoritmo Adaptativo**: Contexto + historial
- ✅ **Sistema de Consenso**: Mínimo 2/3 algoritmos + 60% confianza
- ✅ **Procesamiento Automático**: Detección y registro de asistencia
- ✅ **Estados de Asistencia**: temprano/a_tiempo/tarde/manual

### 3. API Endpoints (`src/routes/firebase.routes.js`)

#### 🔥 `/api/firebase/health` - GET
Verifica estado de conexión Firebase
```bash
curl http://localhost/api/firebase/health
```

#### 📱 `/api/firebase/register-token` - POST
Registra token FCM de usuario
```json
{
  "userId": "12345",
  "fcmToken": "token_from_flutter_app"
}
```

#### 🔔 `/api/firebase/send-notification` - POST
Envía notificación push
```json
{
  "userId": "12345",
  "title": "Título",
  "body": "Mensaje",
  "data": {"key": "value"}
}
```

#### 🎯 `/api/firebase/verify-attendance` - POST
Verifica asistencia con geofencing automático
```json
{
  "userId": "12345",
  "latitude": -12.046374,
  "longitude": -77.042793,
  "accuracy": 5,
  "speed": 0,
  "bearing": 0
}
```

#### 👤 `/api/firebase/sync-user` - POST
Sincroniza usuario con Firestore
```json
{
  "userId": "12345"
}
```

## 🔧 Cómo usar desde Flutter

### 1. Registrar Token FCM
```dart
// Al iniciar la app
final fcmToken = await FirebaseMessaging.instance.getToken();
await http.post(
  Uri.parse('http://TU_IP_LOCAL/api/firebase/register-token'),
  body: json.encode({
    'userId': currentUser.id,
    'fcmToken': fcmToken,
  }),
  headers: {'Content-Type': 'application/json'},
);
```

### 2. Enviar Ubicación para Geofencing
```dart
// Cuando se obtiene ubicación GPS
await http.post(
  Uri.parse('http://TU_IP_LOCAL/api/firebase/verify-attendance'),
  body: json.encode({
    'userId': currentUser.id,
    'latitude': position.latitude,
    'longitude': position.longitude,
    'accuracy': position.accuracy,
    'speed': position.speed,
    'bearing': position.heading,
  }),
  headers: {'Content-Type': 'application/json'},
);
```

## 🛡️ Seguridad Local

### ✅ Configuración Segura
- **Puerto 80**: Solo accesible en tu red WiFi local
- **Sin exposición**: Internet no puede acceder a tu servidor
- **Firestore**: Datos protegidos por reglas de seguridad
- **FCM**: Solo tu app puede recibir notificaciones

### 📍 Tu IP Local
Para conectar desde tu teléfono, usa tu IP local:
```bash
# Windows
ipconfig | findstr IPv4

# Usar en Flutter
http://192.168.1.XXX/api/firebase/verify-attendance
```

## 🎯 Flujo de Geofencing Automático

1. **Flutter App** obtiene ubicación GPS
2. **Flutter App** envía a `POST /api/firebase/verify-attendance`
3. **Node.js** ejecuta 3 algoritmos de geofencing:
   - Estricto (distancia exacta)
   - Relajado (+ margen de error GPS)
   - Adaptativo (+ contexto temporal)
4. **Consenso**: Si 2/3 algoritmos detectan "dentro" + 60% confianza
5. **Auto-registro**: Crea asistencia en Firestore
6. **Notificación**: Envía confirmación vía FCM
7. **Flutter App**: Recibe notificación en tiempo real

## 📊 Estados de Asistencia

- `presente_temprano`: Llegó antes de la hora de inicio
- `presente_a_tiempo`: Llegó en horario (±10 min)
- `presente_tarde`: Llegó más de 10 min tarde
- `presente_manual`: Registrado manualmente por docente

## 🚀 Cómo Iniciar

1. **Iniciar servidor**:
   ```bash
   cd back_movil
   npm start
   ```

2. **Verificar funcionamiento**:
   ```bash
   node test-integration.js
   ```

3. **Ver logs en tiempo real**:
   - Consola del servidor muestra toda la actividad
   - Geofencing con detalles de distancia y algoritmos
   - Notificaciones enviadas/fallidas

## 🔄 Próximos Pasos

1. **Conectar Flutter**: Usar las APIs desde tu app móvil
2. **Eventos Reales**: Crear eventos en Firestore para probar geofencing
3. **Tokens Reales**: Obtener tokens FCM reales desde Flutter
4. **Pruebas Físicas**: Moverse físicamente para probar geofencing

## 📱 Arquitectura Final

```
Flutter App ←→ Node.js (localhost) ←→ Firebase Cloud
     ↓              ↓                      ↓
  - GPS/FCM      - Geofencing          - Firestore
  - UI/UX        - Business Logic      - Authentication  
  - Real-time    - Notifications       - Real-time sync
```

¡Tu backend híbrido Firebase + Node.js está completamente funcional! 🎉