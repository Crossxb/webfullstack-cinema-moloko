/**
 * Ruta pública del contenido del sitio.
 *
 * Una sola, y de solo lectura. No hay POST, PUT ni DELETE acá: modificar el
 * contenido se hace desde /api/admin/site-content, que exige sesión.
 */

const express = require('express');

const siteContentController = require('../controllers/siteContentController');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

router.get('/', asyncHandler(siteContentController.getPublicContent));

module.exports = router;
