/**
 * adminController.js — el resumen de la portada del panel.
 *
 * Junta en una sola respuesta los números que se ven al entrar, para no hacer
 * cinco pedidos distintos desde el navegador.
 */

const eventService = require('../services/eventService');
const reservationService = require('../services/reservationService');
const { EVENT_CATEGORIES, EVENT_STATUSES, RESERVATION_STATUSES } = require('../utils/constants');

/** GET /api/admin/summary */
async function getSummary(req, res) {
  // Antes de contar, sinceramos los estados: lo que ya pasó queda "finished".
  await eventService.markPastEventsAsFinished();

  // Las dos consultas salen juntas: no dependen una de la otra.
  const [events, reservations] = await Promise.all([
    eventService.getDashboardStats(),
    reservationService.getDashboardStats()
  ]);

  res.json({
    ok: true,
    data: {
      admin: req.admin,     // lo dejó el middleware requireAuthApi
      events,
      reservations
    }
  });
}

/**
 * GET /api/admin/meta/options
 * Categorías y estados, para llenar los desplegables del panel sin repetir
 * las listas en el HTML.
 */
async function getOptions(req, res) {
  res.json({
    ok: true,
    data: {
      categories: EVENT_CATEGORIES,
      eventStatuses: EVENT_STATUSES,
      reservationStatuses: RESERVATION_STATUSES
    }
  });
}

module.exports = { getSummary, getOptions };
