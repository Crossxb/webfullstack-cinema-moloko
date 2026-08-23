/**
 * Rutas públicas de reservas.
 *
 * Ojo con lo que NO está acá: no hay ninguna ruta que liste todas las
 * reservas. Eso expondría nombres, correos y teléfonos de todo el mundo.
 * El listado completo va a vivir en /api/admin/reservations a partir de la
 * Etapa 5, detrás del inicio de sesión.
 */

const express = require('express');

const reservationController = require('../controllers/reservationController');
const asyncHandler = require('../utils/asyncHandler');
const rateLimit = require('../middleware/rateLimit');

const router = express.Router();

// Máximo 20 intentos de reserva cada 10 minutos por dirección IP.
// Es holgado para una persona (que reserva una o dos veces) y corto para un
// script. Si te molesta mientras probás, subí "max" o reiniciá el servidor:
// el conteo vive en memoria y se borra al reiniciar.
const createLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: 'Recibimos demasiados intentos de reserva desde esta conexión. '
    + 'Esperá unos minutos y volvé a probar.'
});

// Se declara antes que "/:publicCode" para que no se confunda con un código.
router.get('/meta/rules', asyncHandler(reservationController.getRules));

router.post('/', createLimiter, asyncHandler(reservationController.createReservation));
router.get('/:publicCode', asyncHandler(reservationController.getReservation));

module.exports = router;
