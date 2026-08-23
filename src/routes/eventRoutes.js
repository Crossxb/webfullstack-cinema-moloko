/**
 * Rutas públicas de eventos.
 *
 * Estas rutas son de solo lectura: cualquiera puede consultarlas sin iniciar
 * sesión. Las de creación y edición (POST, PUT, DELETE) van a vivir en
 * src/routes/adminRoutes.js a partir de la Etapa 5, protegidas por
 * middleware de autenticación.
 */

const express = require('express');

const eventController = require('../controllers/eventController');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

// Se declara antes que "/:id" para que quede claro que no es un id.
router.get('/meta/options', asyncHandler(eventController.getOptions));

router.get('/', asyncHandler(eventController.listEvents));
router.get('/:id', asyncHandler(eventController.getEvent));

module.exports = router;
