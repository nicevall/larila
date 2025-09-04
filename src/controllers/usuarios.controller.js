// src/controllers/usuarios.controller.js
// Controlador de usuarios híbrido con Firestore

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { getFirestore } = require('../config/firestore');
const logger = require('../config/logger');

// Función para verificar si ya existe un admin
const verificarAdminUnico = async (db) => {
  const adminQuery = await db.collection('usuarios').where('rol', '==', 'admin').get();
  return adminQuery.empty;
};

// Función para validar permisos de creación de usuario
const validarPermisosCreacion = async (req, rol) => {
  if (rol === 'admin') {
    // Solo puede haber un admin y no puede ser creado por endpoints públicos
    return { valido: false, mensaje: 'No se pueden crear usuarios admin desde este endpoint' };
  }
  
  if (rol === 'profesor') {
    // Solo admin puede crear profesors
    if (!req.user || req.user.rol !== 'admin') {
      return { valido: false, mensaje: 'Solo el administrador puede crear cuentas de profesors' };
    }
  }
  
  return { valido: true, mensaje: '' };
};

// Registro de usuario con Firestore (solo estudiantes desde público)
exports.registrarUsuario = async (req, res) => {
  try {
    const { correo, contrasena, nombre, apellido, cedula, rol, telefono } = req.body;

    // Validaciones básicas
    if (!correo || !contrasena || !nombre || !rol) {
      return res.status(400).json({
        ok: false,
        msg: 'Faltan campos requeridos: correo, contrasena, nombre, rol'
      });
    }

    // Solo permitir estudiantes desde registro público
    if (rol !== 'estudiante') {
      return res.status(403).json({
        ok: false,
        msg: 'Solo se pueden registrar estudiantes desde este endpoint'
      });
    }

    const db = getFirestore();
    
    // Verificar si el usuario ya existe
    const usuariosRef = db.collection('usuarios');
    const existingUser = await usuariosRef.where('correo', '==', correo).get();
    
    if (!existingUser.empty) {
      return res.status(400).json({
        ok: false,
        msg: 'El correo ya está registrado'
      });
    }

    // Hash de la contraseña
    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = bcrypt.hashSync(contrasena, salt);

    // Crear nuevo usuario
    const nuevoUsuario = {
      correo,
      contrasena: hashedPassword,
      nombre,
      apellido: apellido || '',
      cedula: cedula || '',
      rol: rol || 'estudiante',
      telefono: telefono || '',
      estado: 'activo',
      fechaCreacion: new Date(),
      ultimoAcceso: new Date(),
      configuracion: {
        notificaciones: true,
        ubicacion: true
      }
    };

    // Guardar en Firestore
    const docRef = await usuariosRef.add(nuevoUsuario);
    const userId = docRef.id;

    // Generar JWT token
    const token = jwt.sign(
      { userId, correo, rol },
      process.env.JWT_SECRET || 'fallback-secret',
      { expiresIn: '7d' }
    );

    // Preparar datos de respuesta (sin contraseña)
    const usuarioResponse = {
      id: userId,
      correo,
      nombre,
      apellido,
      cedula,
      rol,
      telefono,
      estado: 'activo',
      fechaCreacion: nuevoUsuario.fechaCreacion
    };

    logger.info(`✅ Usuario registrado: ${correo} con rol ${rol}`);

    res.status(201).json({
      ok: true,
      msg: 'Usuario registrado exitosamente',
      token,
      usuario: usuarioResponse
    });

  } catch (error) {
    logger.error('❌ Error en registro:', error);
    res.status(500).json({
      ok: false,
      msg: 'Error interno del servidor',
      error: error.message
    });
  }
};

// Inicio de sesión con Firestore
exports.iniciarSesion = async (req, res) => {
  try {
    const { correo, contrasena } = req.body;

    // Validaciones básicas
    if (!correo || !contrasena) {
      return res.status(400).json({
        ok: false,
        msg: 'Faltan campos requeridos: correo, contrasena'
      });
    }

    const db = getFirestore();
    
    // Buscar usuario por correo
    const usuariosRef = db.collection('usuarios');
    const snapshot = await usuariosRef.where('correo', '==', correo).get();
    
    if (snapshot.empty) {
      return res.status(400).json({
        ok: false,
        msg: 'Credenciales inválidas'
      });
    }

    const usuarioDoc = snapshot.docs[0];
    const usuario = usuarioDoc.data();
    const userId = usuarioDoc.id;

    // Verificar contraseña
    const validPassword = bcrypt.compareSync(contrasena, usuario.contrasena);
    
    if (!validPassword) {
      return res.status(400).json({
        ok: false,
        msg: 'Credenciales inválidas'
      });
    }

    // Verificar estado del usuario
    if (usuario.estado !== 'activo') {
      return res.status(403).json({
        ok: false,
        msg: 'Usuario inactivo. Contacte al administrador.'
      });
    }

    // Actualizar último acceso
    await usuarioDoc.ref.update({
      ultimoAcceso: new Date()
    });

    // Generar JWT token
    const token = jwt.sign(
      { userId, correo: usuario.correo, rol: usuario.rol },
      process.env.JWT_SECRET || 'fallback-secret',
      { expiresIn: '7d' }
    );

    // Preparar datos de respuesta (sin contraseña)
    const usuarioResponse = {
      id: userId,
      correo: usuario.correo,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      cedula: usuario.cedula,
      rol: usuario.rol,
      telefono: usuario.telefono,
      estado: usuario.estado,
      ultimoAcceso: new Date()
    };

    logger.info(`✅ Login exitoso: ${correo} (${usuario.rol})`);

    res.json({
      ok: true,
      msg: 'Login exitoso',
      token,
      usuario: usuarioResponse
    });

  } catch (error) {
    logger.error('❌ Error en login:', error);
    res.status(500).json({
      ok: false,
      msg: 'Error interno del servidor',
      error: error.message
    });
  }
};

// Obtener perfil del usuario autenticado con Firestore
exports.obtenerPerfil = async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!id) {
      return res.status(400).json({
        ok: false,
        msg: 'Se requiere el ID del usuario'
      });
    }

    const db = getFirestore();
    const usuarioDoc = await db.collection('usuarios').doc(id).get();
    
    if (!usuarioDoc.exists) {
      return res.status(404).json({
        ok: false,
        msg: 'Usuario no encontrado'
      });
    }

    const usuario = usuarioDoc.data();
    
    // Respuesta sin contraseña
    const usuarioResponse = {
      id: id,
      correo: usuario.correo,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      cedula: usuario.cedula,
      rol: usuario.rol,
      telefono: usuario.telefono,
      estado: usuario.estado,
      configuracion: usuario.configuracion
    };

    res.json({
      ok: true,
      usuario: usuarioResponse
    });

  } catch (error) {
    logger.error('❌ Error obteniendo perfil:', error);
    res.status(500).json({
      ok: false,
      msg: 'Error interno del servidor'
    });
  }
};

// Actualizar usuario con Firestore
exports.actualizarUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre, correo, contrasena, telefono, apellido, cedula } = req.body;

    const db = getFirestore();
    const usuarioDoc = db.collection('usuarios').doc(id);
    const usuario = await usuarioDoc.get();

    if (!usuario.exists) {
      return res.status(404).json({
        ok: false,
        msg: 'Usuario no encontrado'
      });
    }

    const updateData = {};

    if (nombre) updateData.nombre = nombre;
    if (apellido) updateData.apellido = apellido;
    if (cedula) updateData.cedula = cedula;
    if (telefono) updateData.telefono = telefono;

    if (correo) {
      // Verificar si el correo ya está en uso
      const usuariosRef = db.collection('usuarios');
      const existingUser = await usuariosRef.where('correo', '==', correo).get();
      
      if (!existingUser.empty && existingUser.docs[0].id !== id) {
        return res.status(400).json({
          ok: false,
          msg: 'El correo ya está en uso por otro usuario'
        });
      }
      updateData.correo = correo;
    }

    if (contrasena) {
      const salt = bcrypt.genSaltSync(10);
      updateData.contrasena = bcrypt.hashSync(contrasena, salt);
    }

    // Actualizar en Firestore
    await usuarioDoc.update(updateData);

    logger.info(`✅ Usuario actualizado: ${id}`);

    res.json({
      ok: true,
      msg: 'Usuario actualizado exitosamente'
    });

  } catch (error) {
    logger.error('❌ Error actualizando usuario:', error);
    res.status(500).json({
      ok: false,
      msg: 'Error interno del servidor',
      error: error.message
    });
  }
};

// Listar profesors (para compatibilidad)
exports.listarDocentes = async (req, res) => {
  try {
    const db = getFirestore();
    const usuariosRef = db.collection('usuarios');
    const snapshot = await usuariosRef.where('rol', '==', 'profesor').get();

    const profesors = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      profesors.push({
        id: doc.id,
        nombre: data.nombre,
        correo: data.correo,
        rol: data.rol,
        estado: data.estado
      });
    });

    res.json({
      ok: true,
      profesors
    });

  } catch (error) {
    logger.error('❌ Error listando profesors:', error);
    res.status(500).json({
      ok: false,
      msg: 'Error interno del servidor'
    });
  }
};

// Métodos de compatibilidad (deshabilitados para el plan Spark)
exports.verificarCorreo = async (req, res) => {
  logger.info('🚫 Verificación de correo deshabilitada (Plan Spark)');
  res.status(200).json({
    ok: true,
    msg: 'Verificación de correo deshabilitada. Proceso completado automáticamente.',
    verificado: true
  });
};

exports.enviarCodigoDocente = async (req, res) => {
  logger.info('🚫 Envío de código profesor deshabilitado (Plan Spark)');
  res.status(200).json({
    ok: true,
    msg: 'Envío de código deshabilitado. Proceso completado automáticamente.',
    enviado: true
  });
};

// Crear profesor (solo admin)
exports.crearDocente = async (req, res) => {
  try {
    const { correo, contrasena, nombre, apellido, cedula, telefono } = req.body;

    // Validaciones básicas
    if (!correo || !contrasena || !nombre) {
      return res.status(400).json({
        ok: false,
        msg: 'Faltan campos requeridos: correo, contrasena, nombre'
      });
    }

    // Verificar que el usuario sea admin
    if (req.user.rol !== 'admin') {
      return res.status(403).json({
        ok: false,
        msg: 'Solo el administrador puede crear cuentas de profesors'
      });
    }

    const db = getFirestore();
    
    // Verificar si el usuario ya existe
    const usuariosRef = db.collection('usuarios');
    const existingUser = await usuariosRef.where('correo', '==', correo).get();
    
    if (!existingUser.empty) {
      return res.status(400).json({
        ok: false,
        msg: 'El correo ya está registrado'
      });
    }

    // Hash de la contraseña
    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = bcrypt.hashSync(contrasena, salt);

    // Crear nuevo profesor
    const nuevoDocente = {
      correo,
      contrasena: hashedPassword,
      nombre,
      apellido: apellido || '',
      cedula: cedula || '',
      rol: 'profesor',
      telefono: telefono || '',
      estado: 'activo',
      fechaCreacion: new Date(),
      ultimoAcceso: null,
      creadoPor: req.user.userId,
      configuracion: {
        notificaciones: true,
        ubicacion: true
      }
    };

    // Guardar en Firestore
    const docRef = await usuariosRef.add(nuevoDocente);
    const profesorId = docRef.id;

    // Preparar datos de respuesta (sin contraseña)
    const profesorResponse = {
      id: profesorId,
      correo,
      nombre,
      apellido,
      cedula,
      rol: 'profesor',
      telefono,
      estado: 'activo',
      fechaCreacion: nuevoDocente.fechaCreacion
    };

    logger.info(`✅ Docente creado por admin: ${correo}`);

    res.status(201).json({
      ok: true,
      msg: 'Docente creado exitosamente',
      profesor: profesorResponse
    });

  } catch (error) {
    logger.error('❌ Error creando profesor:', error);
    res.status(500).json({
      ok: false,
      msg: 'Error interno del servidor',
      error: error.message
    });
  }
};

// Crear admin inicial (solo si no existe ningún admin)
exports.crearAdminInicial = async (req, res) => {
  try {
    const { correo, contrasena, nombre, apellido } = req.body;

    if (!correo || !contrasena || !nombre) {
      return res.status(400).json({
        ok: false,
        msg: 'Faltan campos requeridos: correo, contrasena, nombre'
      });
    }

    const db = getFirestore();
    
    // Verificar si ya existe un admin
    const adminExiste = await verificarAdminUnico(db);
    if (!adminExiste) {
      return res.status(403).json({
        ok: false,
        msg: 'Ya existe un administrador en el sistema'
      });
    }

    // Verificar si el usuario ya existe
    const usuariosRef = db.collection('usuarios');
    const existingUser = await usuariosRef.where('correo', '==', correo).get();
    
    if (!existingUser.empty) {
      return res.status(400).json({
        ok: false,
        msg: 'El correo ya está registrado'
      });
    }

    // Hash de la contraseña
    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = bcrypt.hashSync(contrasena, salt);

    // Crear admin inicial
    const nuevoAdmin = {
      correo,
      contrasena: hashedPassword,
      nombre,
      apellido: apellido || '',
      rol: 'admin',
      estado: 'activo',
      fechaCreacion: new Date(),
      ultimoAcceso: null,
      configuracion: {
        notificaciones: true,
        ubicacion: true
      }
    };

    // Guardar en Firestore
    const docRef = await usuariosRef.add(nuevoAdmin);
    const adminId = docRef.id;

    // Generar JWT token
    const token = jwt.sign(
      { userId: adminId, correo, rol: 'admin' },
      process.env.JWT_SECRET || 'fallback-secret',
      { expiresIn: '7d' }
    );

    logger.info(`✅ Admin inicial creado: ${correo}`);

    res.status(201).json({
      ok: true,
      msg: 'Administrador inicial creado exitosamente',
      token,
      usuario: {
        id: adminId,
        correo,
        nombre,
        apellido,
        rol: 'admin',
        estado: 'activo',
        fechaCreacion: nuevoAdmin.fechaCreacion
      }
    });

  } catch (error) {
    logger.error('❌ Error creando admin inicial:', error);
    res.status(500).json({
      ok: false,
      msg: 'Error interno del servidor',
      error: error.message
    });
  }
};