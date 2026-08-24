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
const adminSiteContentController = require('../controllers/adminSiteContentController');
const { requireAuthApi } = require('../middleware/requireAuth');
const { singleImage, handleUploadErrors } = require('../middleware/upload');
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
router.get('/events/meta/image-rules', asyncHandler(adminEventController.getImageRules));
router.get('/events/:id', asyncHandler(adminEventController.getEvent));
router.put('/events/:id', asyncHandler(adminEventController.updateEvent));
router.delete('/events/:id', asyncHandler(adminEventController.deleteEvent));

// ---- Imágenes de eventos (Etapa 5) ----
//
// Fijate el orden de los middlewares:
//   requireAuthApi (arriba, en el router.use) -> ¿hay sesión?
//   singleImage                               -> lee el archivo a memoria
//   handleUploadErrors                        -> traduce los errores de multer
//   el controlador                            -> valida el CONTENIDO y guarda
//
// Que el candado esté primero es lo que impide que alguien sin sesión llegue
// siquiera a mandar 5 MB por la red.
router.post(
  '/events/:id/image',
  singleImage,
  handleUploadErrors,
  asyncHandler(adminEventController.uploadEventImage)
);

router.delete('/events/:id/image', asyncHandler(adminEventController.deleteEventImage));

// ---- Reservas ----
router.get('/reservations', asyncHandler(adminReservationController.listReservations));
router.get('/reservations/:id', asyncHandler(adminReservationController.getReservation));
router.patch('/reservations/:id/status', asyncHandler(adminReservationController.updateStatus));

// ---- Contenido del sitio (Etapa 6) ----
router.get('/site-content', asyncHandler(adminSiteContentController.listContent));
router.put('/site-content', asyncHandler(adminSiteContentController.updateContent));
router.patch('/site-content/:key', asyncHandler(adminSiteContentController.patchContent));

module.exports = router;
