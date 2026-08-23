/**
 * Router principal de la API.
 *
 * Acá se van enchufando los routers de cada recurso a medida que avanzamos:
 *   Etapa 2 -> /api/events            (listo)
 *   Etapa 3 -> /api/reservations      (listo)
 *   Etapa 4 -> /api/auth
 *   Etapa 5 -> /api/admin
 *   Etapa 6 -> /api/site-content
 */

const express = require('express');

const eventRoutes = require('./eventRoutes');
const reservationRoutes = require('./reservationRoutes');

const router = express.Router();

// Endpoint de diagnóstico: sirve para comprobar rápido que la API está viva.
router.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'el-observatorio-api',
    time: new Date().toISOString()
  });
});

router.use('/events', eventRoutes);
router.use('/reservations', reservationRoutes);

module.exports = router;
