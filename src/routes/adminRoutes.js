/**
 * Rutas del panel administrativo.
 *
 * La línea más importante del archivo es router.use(requireAuthApi): al estar
 * ANTES de todas las demás, cualquier pedido que llegue a /api/admin/... pasa
 * primero por el control de sesión. No hay forma de agregar una ruta acá abajo
 * y olvidarse de protegerla.
 */

const express = require('express');

const adminController = require('../controllers/adminController');
const adminEventController = require('../controllers/adminEventController');
const adminReservationController = require('../controllers/adminReservationController');
const { requireAuthApi } = require('../middleware/requireAuth');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

// ---- Candado para TODO lo que sigue ----
router.use(requireAuthApi);

// ---- Resumen ----
router.get('/summary', asyncHandler(adminController.getSummary));
router.get('/meta/options', asyncHandler(adminController.getOptions));

// ---- Eventos ----
router.get('/events', asyncHandler(adminEventController.listEvents));
router.post('/events', asyncHandler(adminEventController.createEvent));
router.get('/events/:id', asyncHandler(adminEventController.getEvent));
router.put('/events/:id', asyncHandler(adminEventController.updateEvent));
router.delete('/events/:id', asyncHandler(adminEventController.deleteEvent));

// ---- Reservas ----
router.get('/reservations', asyncHandler(adminReservationController.listReservations));
router.get('/reservations/:id', asyncHandler(adminReservationController.getReservation));
router.patch('/reservations/:id/status', asyncHandler(adminReservationController.updateStatus));

module.exports = router;
