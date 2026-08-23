/**
 * adminEventController.js — alta, baja y modificación de eventos.
 *
 * Todo lo de este archivo está detrás del middleware de sesión: si llegás acá,
 * es porque hay un administrador identificado en req.admin.
 */

const eventService = require('../services/eventService');
const { parseEventBody, parseEventPatch } = require('../validators/eventValidator');
const { badRequest, notFound } = require('../utils/httpError');
const { EVENT_CATEGORIES, EVENT_STATUSES, PAGINATION } = require('../utils/constants');
const { cleanText, isValidDate, toPositiveInt, toIntInRange } = require('../utils/validators');

/** Filtros del listado del panel. */
function parseFilters(query) {
  const filters = {};

  if (query.category) {
    const category = String(query.category).trim();
    if (!EVENT_CATEGORIES.includes(category)) {
      throw badRequest(`La categoría "${category}" no existe.`);
    }
    filters.category = category;
  }

  if (query.status) {
    const status = String(query.status).trim().toLowerCase();
    if (!EVENT_STATUSES.includes(status)) {
      throw badRequest(`El estado "${query.status}" no existe.`);
    }
    filters.status = status;
  }

  for (const campo of ['from', 'to']) {
    if (!query[campo]) continue;
    const valor = String(query[campo]).trim();
    if (!isValidDate(valor)) {
      throw badRequest(`La fecha enviada en "${campo}" no es válida. Usá AAAA-MM-DD.`);
    }
    filters[campo] = valor;
  }

  const search = cleanText(query.search, 80);
  if (search) filters.search = search;

  filters.limit = toIntInRange(query.limit, {
    min: 1, max: PAGINATION.maxLimit, fallback: 50
  });
  filters.offset = toIntInRange(query.offset, { min: 0, max: 100000, fallback: 0 });

  return filters;
}

/** Lee el :id de la URL y se asegura de que sea un entero positivo. */
function readId(req) {
  const id = toPositiveInt(req.params.id);
  if (!id) {
    throw badRequest('El identificador del evento debe ser un número entero positivo.');
  }
  return id;
}

/** GET /api/admin/events */
async function listEvents(req, res) {
  const filters = parseFilters(req.query);
  const { items, total, limit, offset } = await eventService.listEventsForAdmin(filters);

  res.json({
    ok: true,
    data: items,
    meta: { total, count: items.length, limit, offset, hasMore: offset + items.length < total }
  });
}

/** GET /api/admin/events/:id */
async function getEvent(req, res) {
  const id = readId(req);

  const event = await eventService.getEventById(id);
  if (!event) throw notFound('No encontramos ese evento.', { code: 'EVENT_NOT_FOUND' });

  // Sumamos cuántas reservas tiene, para poder avisar antes de intentar borrarlo.
  const reservationsCount = await eventService.countReservations(id);

  res.json({ ok: true, data: { ...event, reservationsCount } });
}

/** POST /api/admin/events */
async function createEvent(req, res) {
  const datos = parseEventBody(req.body);
  const event = await eventService.createEvent(datos);

  res.status(201).json({
    ok: true,
    data: event,
    meta: { message: 'Evento creado.' }
  });
}

/** PUT /api/admin/events/:id */
async function updateEvent(req, res) {
  const id = readId(req);
  const patch = parseEventPatch(req.body);

  const event = await eventService.updateEvent(id, patch);

  res.json({
    ok: true,
    data: event,
    meta: { message: 'Evento actualizado.' }
  });
}

/**
 * DELETE /api/admin/events/:id
 * Falla a propósito si el evento tiene reservas: en ese caso hay que
 * cancelarlo, no borrarlo.
 */
async function deleteEvent(req, res) {
  const id = readId(req);
  const borrado = await eventService.deleteEvent(id);

  res.json({
    ok: true,
    data: borrado,
    meta: { message: `Se borró el evento "${borrado.title}".` }
  });
}

module.exports = { listEvents, getEvent, createEvent, updateEvent, deleteEvent };
