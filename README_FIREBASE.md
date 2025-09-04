# 🔥 GeoAsist Firebase Backend

## 🚀 Setup y Configuración

### 1. Configuración Inicial
```bash
# Instalar Firebase CLI
npm install -g firebase-tools

# Autenticar con Firebase
firebase login

# Crear proyecto en Firebase Console
# https://console.firebase.google.com/

# Conectar proyecto local
firebase use --add
```

### 2. Configuración del Proyecto Firebase

#### En Firebase Console:
1. **Authentication** → Habilitar Email/Password
2. **Firestore** → Crear base de datos en modo producción
3. **Functions** → Habilitar facturación (Blaze plan requerido para HTTPS functions)
4. **Cloud Messaging** → Configurar FCM

#### Estructura de Archivos:
```
back_movil/
├── firebase.json          # Configuración Firebase
├── .firebaserc            # Proyectos Firebase
├── firestore.rules        # Reglas de seguridad
├── firestore.indexes.json # Índices de Firestore
└── functions/
    ├── package.json        # Dependencias Cloud Functions
    ├── index.js           # Funciones principales
    ├── fcm-service.js     # Servicio FCM
    ├── cron-functions.js  # Funciones programadas
    └── .eslintrc.js       # Configuración ESLint
```

### 3. Despliegue

```bash
# Instalar dependencias
cd functions
npm install

# Desplegar solo Firestore rules
firebase deploy --only firestore

# Desplegar solo Functions
firebase deploy --only functions

# Desplegar todo
firebase deploy
```

## 🗄️ Esquema de Firestore

### Colecciones Principales

#### `usuarios`
```javascript
{
  uid: "user123",
  email: "estudiante@uni.edu",
  nombre: "Juan Pérez", 
  rol: "estudiante", // "estudiante" | "docente" | "admin"
  materias: ["matematicas", "fisica"],
  fcmToken: "fcm_token_here",
  creadoEn: "2025-08-31T10:00:00.000Z"
}
```

#### `eventos`
```javascript
{
  id: "evento123",
  titulo: "Matemáticas I",
  tipo: "Clase",
  lugar: "Aula 302",
  descripcion: "Clase de álgebra lineal",
  coordenadas: {
    latitud: -12.0464,
    longitud: -77.0428,
    radio: 100
  },
  fecha: "2025-08-31",
  horaInicio: "08:00",
  horaFinal: "10:00",
  creadoPor: "docente123",
  isActive: false,
  estado: "programado",
  estadisticas: {
    totalAsistencias: 0,
    presentesAtiempo: 0,
    presentesTarde: 0,
    presentesTemprano: 0
  }
}
```

#### `asistencias`
```javascript
{
  id: "asist123",
  eventoId: "evento123", 
  estudianteId: "user123",
  estado: "presente_a_tiempo", // "presente_temprano" | "presente_a_tiempo" | "presente_tarde"
  timestamp: "2025-08-31T08:05:00.000Z",
  ubicacion: {
    latitud: -12.0465,
    longitud: -77.0429,
    precision: 5
  },
  deteccion: {
    automatica: true,
    algoritmos: {
      estricto: { isInside: true, confidence: 0.9 },
      relajado: { isInside: true, confidence: 0.95 },
      adaptativo: { isInside: true, confidence: 0.85 },
      ml_enhanced: { isInside: true, confidence: 0.92 }
    },
    consenso: 4,
    confianzaPromedio: 0.905
  }
}
```

#### `ubicaciones_tiempo_real`
```javascript
{
  userId: "user123",
  latitud: -12.0465,
  longitud: -77.0429,
  precision: 5,
  timestamp: "2025-08-31T08:05:00.000Z",
  velocidad: 0,
  altitud: 150
}
```

## ⚡ Cloud Functions

### Triggers Automáticos

#### `detectarAsistenciaAutomatica`
- **Trigger:** `ubicaciones_tiempo_real/{userId}` onUpdate
- **Función:** Detecta automáticamente cuando un usuario entra a un geofence
- **Algoritmos:** 4 algoritmos de geofencing (estricto, relajado, adaptativo, ML-enhanced)
- **Output:** Crea documento en `asistencias` si detecta presencia

#### `gestionEventosAutomatica` (CRON)
- **Scheduler:** Every 15 minutes
- **Función:** Activa/desactiva eventos según horario
- **Output:** Actualiza `isActive` en eventos

#### `limpiezaYMantenimiento` (CRON)
- **Scheduler:** Every 60 minutes  
- **Función:** Limpia datos antiguos
- **Output:** Elimina ubicaciones > 1 hora, notificaciones > 7 días

### HTTP Endpoints

#### `crearEvento` (POST)
```bash
curl -X POST https://your-region-your-project.cloudfunctions.net/crearEvento \
  -H "Content-Type: application/json" \
  -d '{
    "titulo": "Matemáticas I",
    "tipo": "Clase", 
    "lugar": "Aula 302",
    "coordenadas": {
      "latitud": -12.0464,
      "longitud": -77.0428,
      "radio": 100
    },
    "fecha": "2025-08-31",
    "horaInicio": "08:00", 
    "horaFinal": "10:00",
    "creadoPor": "docente123"
  }'
```

## 🔔 Sistema FCM

### Configuración de Temas
- `materia_{tipo}` - Por materia/tipo de evento
- `evento_{eventoId}` - Por evento específico  
- `administradores` - Solo administradores

### Tipos de Notificaciones
- **Asistencia Automática:** Confirma detección geofencing
- **Proximidad Evento:** 15 min antes del evento
- **Recordatorio Urgente:** 5 min antes del evento
- **Cambios de Evento:** Cancelaciones, reprogramaciones
- **Reportes Diarios:** Estadísticas para admin

## 📊 Algoritmos de Geofencing

### 1. Estricto
- Radio exacto sin margen de error
- Confidence: 1.0 si dentro, 0.0 si fuera

### 2. Relajado  
- Radio + 20% de tolerancia
- Confidence: Gradual basada en distancia

### 3. Adaptativo
- Se ajusta según precisión GPS
- GPS > 20m = radio × 1.5 (más tolerante)
- GPS < 5m = radio × 0.9 (más estricto)

### 4. ML-Enhanced
- Combina detección geográfica + comportamiento histórico
- Score de comportamiento basado en puntualidad previa
- Confidence final: 70% geo + 30% comportamiento

### Consenso de Detección
- **Dentro:** ≥2 algoritmos detectan + confianza promedio ≥0.6
- **Fuera:** <2 algoritmos detectan o confianza <0.6

## 🔒 Reglas de Seguridad

### Firestore Rules
- **Usuarios:** Solo acceso a documento propio
- **Eventos:** Lectura todos, escritura solo docentes/admin
- **Asistencias:** Lectura propietario + docentes, escritura anyone (para registro automático)
- **Ubicaciones:** Solo usuario propietario + docentes pueden leer

## 🚀 Comandos Útiles

```bash
# Ver logs en tiempo real
firebase functions:log

# Emular Functions localmente
firebase emulators:start

# Desplegar función específica
firebase deploy --only functions:detectarAsistenciaAutomatica

# Ver uso de recursos
firebase projects:list

# Configurar variables de entorno
firebase functions:config:set someservice.key="THE API KEY"
```

## 📈 Monitoreo

### Firebase Console
- **Functions:** Métricas de ejecución, logs, errores
- **Firestore:** Uso de documentos, consultas, índices
- **Authentication:** Usuarios activos, registros
- **Cloud Messaging:** Notificaciones enviadas, éxito/error

### Alertas Recomendadas
- Errores en Functions > 5%
- Latencia promedio > 2s
- Uso Firestore > 80% del límite diario
- FCM error rate > 10%

---

## ⭐ Próximas Mejoras

1. **Analytics avanzado** con BigQuery
2. **Machine Learning** personalizado con AutoML
3. **Geofencing predictivo** basado en patrones
4. **API RESTful completa** con Express.js
5. **Dashboard administrativo** en tiempo real