/**
 * adminReservationController.js — consulta y moderación de reservas.
 *
 * Estas respuestas SÍ incluyen los datos personales completos (correo,
 * teléfono, apellido). Es la diferencia con las rutas públicas, y por eso todo
 * esto vive detrás del inicio de sesión.
 */

const reservationService = require('../services/reservationService');
const { parseStatusBody } = require('../validators/reservationValidator');
const { badRequest, notFound } = require('../utils/httpError');
const { RESERVATION_STATUSES, PAGINATION } = require('../utils/constants');
const { cleanText, toPositiveInt, toIntInRange } = require('../utils/validators');

function parseFilters(query) {
  const filters = {};

  if (query.eventId) {
    const eventId = toPositiveInt(query.eventId);
    if (!eventId) throw badRequest('El identificador del evento no es válido.');
    filters.eventId = eventId;
  }

  if (query.status) {
    const status = String(query.status).trim().toLowerCase();
    if (!RESERVATION_STATUSES.includes(status)) {
      throw badRequest(`Estados válidos: ${RESERVATION_STATUSES.join(', ')}.`);
    }
    filters.status = status;
  }

  const search = cleanText(query.search, 80);
  if (search) filters.search = search;

  filters.limit = toIntInRange(query.limit, {
    min: 1, max: PAGINATION.maxLimit, fallback: 25
  });
  filters.offset = toIntInRange(query.offset, { min: 0, max: 100000, fallback: 0 });

  return filters;
}

function readId(req) {
  const id = toPositiveInt(req.params.id);
  if (!id) {
    throw badRequest('El identificador de la reserva debe ser un número entero positivo.');
  }
  return id;
}

/** GET /api/admin/reservations */
async function listReservations(req, res) {
  const filters = parseFilters(req.query);
  const { items, total, limit, offset } = await reservationService.listReservationsForAdmin(filters);

  res.json({
    ok: true,
    data: items,
    meta: {
      total,
      count: items.length,
      limit,
      offset,
      hasMore: offset + items.length < total,
      page: Math.floor(offset / limit) + 1,
      pages: Math.max(1, Math.ceil(total / limit))
    }
  });
}

/** GET /api/admin/reservations/:id */
async function getReservation(req, res) {
  const id = readId(req);

  const reservation = await reservationService.getByIdForAdmin(id);
  if (!reservation) {
    throw notFound('No encontramos esa reserva.', { code: 'RESERVATION_NOT_FOUND' });
  }

  res.json({ ok: true, data: reservation });
}

/**
 * PATCH /api/admin/reservations/:id/status
 * Cambia el estado y, si corresponde, devuelve o vuelve a tomar los cupos.
 */
async function updateStatus(req, res) {
  const id = readId(req);
  const { status } = parseStatusBody(req.body);

  const reservation = await reservationService.updateReservationStatus(id, status);

  res.json({
    ok: true,
    data: reservation,
    meta: { message: `La reserva quedó como "${reservation.statusLabel}".` }
  });
}

module.exports = { listReservations, getReservation, updateStatus };
