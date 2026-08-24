/**
 * Router principal de la API.
 *
 * Acá se van enchufando los routers de cada recurso a medida que avanzamos:
 *   Etapa 2 -> /api/events            (listo)
 *   Etapa 3 -> /api/reservations      (listo)
 *   Etapa 4 -> /api/auth y /api/admin (listo)
 *   Etapa 6 -> /api/site-content            (listo)
 */

const express = require('express');

const eventRoutes = require('./eventRoutes');
const reservationRoutes = require('./reservationRoutes');
const authRoutes = require('./authRoutes');
const adminRoutes = require('./adminRoutes');
const siteContentRoutes = require('./siteContentRoutes');

const router = express.Router();

// Endpoint de diagnóstico: sirve para comprobar rápido que la API está viva.
router.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'el-observatorio-api',
    time: new Date().toISOString()
  });
});

// Rutas públicas
router.use('/events', eventRoutes);
router.use('/reservations', reservationRoutes);
router.use('/site-content', siteContentRoutes);

// Autenticación
router.use('/auth', authRoutes);

// Panel privado: adminRoutes aplica requireAuthApi a todo lo que cuelga de acá.
router.use('/admin', adminRoutes);

module.exports = router;
