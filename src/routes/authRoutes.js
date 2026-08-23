/**
 * Rutas de autenticación.
 *
 * Fijate lo que NO hay: ninguna ruta para registrar administradores. Crear
 * usuarios es algo que se hace desde la terminal del servidor, con
 * `npm run create-admin`. Si existiera POST /api/auth/register, cualquiera
 * podría darse de alta y entrar al panel.
 */

const express = require('express');

const authController = require('../controllers/authController');
const asyncHandler = require('../utils/asyncHandler');
const loginThrottle = require('../middleware/loginThrottle');

const router = express.Router();

// El freno anti fuerza bruta va ANTES del controlador: si la combinación de
// IP y correo está bloqueada, ni siquiera se llega a consultar la base.
router.post('/login', loginThrottle.guard, asyncHandler(authController.login));

router.post('/logout', asyncHandler(authController.logout));
router.get('/me', asyncHandler(authController.me));

module.exports = router;
