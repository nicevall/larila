// src/routes/auth.routes.js
// Rutas de autenticación híbrida con Firestore

const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { getFirestore } = require('../config/firestore');
const logger = require('../config/logger');

const router = express.Router();

/**
 * POST /api/auth/register
 * Registrar nuevo usuario
 */
router.post('/register', async (req, res) => {
  try {
    const { correo, contrasena, nombre, apellido, cedula, rol, telefono } = req.body;

    // Validaciones básicas
    if (!correo || !contrasena || !nombre || !rol) {
      return res.status(400).json({
        ok: false,
        msg: 'Faltan campos requeridos: correo, contrasena, nombre, rol'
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
});

/**
 * POST /api/auth/login
 * Iniciar sesión
 */
router.post('/login', async (req, res) => {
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
});

/**
 * GET /api/auth/perfil
 * Obtener perfil del usuario autenticado
 */
router.get('/perfil', async (req, res) => {
  try {
    // Middleware de autenticación debería estar implementado
    const token = req.header('Authorization')?.replace('Bearer ', '') || req.header('x-token');
    
    if (!token) {
      return res.status(401).json({
        ok: false,
        msg: 'No hay token en la petición'
      });
    }

    const { userId } = jwt.verify(token, process.env.JWT_SECRET || 'fallback-secret');
    
    const db = getFirestore();
    const usuarioDoc = await db.collection('usuarios').doc(userId).get();
    
    if (!usuarioDoc.exists) {
      return res.status(404).json({
        ok: false,
        msg: 'Usuario no encontrado'
      });
    }

    const usuario = usuarioDoc.data();
    
    // Respuesta sin contraseña
    const usuarioResponse = {
      id: userId,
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
      msg: 'Token no válido'
    });
  }
});

/**
 * POST /api/auth/refresh
 * Renovar token JWT
 */
router.post('/refresh', async (req, res) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '') || req.header('x-token');
    
    if (!token) {
      return res.status(401).json({
        ok: false,
        msg: 'No hay token en la petición'
      });
    }

    const { userId, correo, rol } = jwt.verify(token, process.env.JWT_SECRET || 'fallback-secret');
    
    // Generar nuevo token
    const newToken = jwt.sign(
      { userId, correo, rol },
      process.env.JWT_SECRET || 'fallback-secret',
      { expiresIn: '7d' }
    );

    res.json({
      ok: true,
      token: newToken
    });

  } catch (error) {
    logger.error('❌ Error renovando token:', error);
    res.status(500).json({
      ok: false,
      msg: 'Token no válido'
    });
  }
});

module.exports = router;