const express = require('express');
const router = express.Router();

const { registrarUsuario, iniciarSesion, actualizarUsuario, obtenerPerfil, verificarCorreo, enviarCodigoDocente, listarDocentes, crearDocente, crearAdminInicial } = require('../controllers/usuarios.controller');
const auth =  require('../middlewares/auth');
const controller = require('../controllers/usuarios.controller')

router.post('/registrar', controller.registrarUsuario);

router.post('/profesor/enviar-codigo', enviarCodigoDocente);

router.post('/verificar-correo', controller.verificarCorreo);

router.post('/login', controller.iniciarSesion);

router.get('/perfil/:id', controller.obtenerPerfil);

router.get('/profesors', auth(['admin']), controller.listarDocentes);


router.put('/:id', auth(['estudiante', 'profesor', 'admin']), controller.actualizarUsuario);

// Crear profesor (solo admin)
router.post('/crear-profesor', auth(['admin']), controller.crearDocente);

// Crear admin inicial (solo si no existe)
router.post('/crear-admin-inicial', controller.crearAdminInicial);

module.exports = router;
