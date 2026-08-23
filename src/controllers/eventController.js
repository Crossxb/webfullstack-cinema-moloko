/**
 * eventController.js — puente entre el pedido HTTP y el servicio de eventos.
 *
 * Responsabilidades del controlador:
 *   1. Leer y VALIDAR lo que viene del navegador (query string, params).
 *   2. Pedirle los datos al servicio.
 *   3. Devolver un JSON con forma predecible.
 *
 * Lo que NO hace: escribir SQL. De eso se encarga services/eventService.js.
 */

const eventService = require('../services/eventService');
const { badRequest, notFound } = require('../utils/httpError');
const { EVENT_CATEGORIES, EVENT_STATUSES, PAGINATION } = require('../utils/constants');
const { cleanText, isValidDate, toPositiveInt, toIntInRange } = require('../utils/validators');

/**
 * Revisa los filtros del query string y devuelve un objeto limpio.
 * Si algo viene mal, lanza un 400 con un mensaje entendible en vez de
 * ignorarlo en silencio (peor: la persona creería que el filtro se aplicó).
 */
function parseFilters(query) {
  const filters = {};

  if (query.category) {
    const category = String(query.category).trim();
    if (!EVENT_CATEGORIES.includes(category)) {
      throw badRequest(
        `La categoría "${category}" no existe.`,
        { details: { category: `Valores válidos: ${EVENT_CATEGORIES.join(', ')}` } }
      );
    }
    filters.category = category;
  }

  if (query.status) {
    const status = String(query.status).trim().toLowerCase();
    if (!EVENT_STATUSES.includes(status)) {
      throw badRequest(
        `El estado "${query.status}" no existe.`,
        { details: { status: `Valores válidos: ${EVENT_STATUSES.join(', ')}` } }
      );
    }
    filters.status = status;
  }

  // Tres filtros de fecha: exacta, desde y hasta.
  for (const campo of ['date', 'from', 'to']) {
    if (!query[campo]) continue;
    const valor = String(query[campo]).trim();
    if (!isValidDate(valor)) {
      throw badRequest(
        `La fecha enviada en "${campo}" no es válida.`,
        { details: { [campo]: 'Usá el formato AAAA-MM-DD, por ejemplo 2026-09-12.' } }
      );
    }
    filters[campo] = valor;
  }

  if (filters.from && filters.to && filters.from > filters.to) {
    throw badRequest('La fecha "from" no puede ser posterior a "to".');
  }

  const search = cleanText(query.search, 80);
  if (search) filters.search = search;

  filters.limit = toIntInRange(query.limit, {
    min: 1, max: PAGINATION.maxLimit, fallback: PAGINATION.defaultLimit
  });
  filters.offset = toIntInRange(query.offset, {
    min: 0, max: 100000, fallback: 0
  });

  return filters;
}

/**
 * GET /api/events
 * Filtros opcionales: category, status, date, from, to, search, limit, offset.
 */
async function listEvents(req, res) {
  const filters = parseFilters(req.query);

  // Antes de listar, sinceramos el estado: lo que ya pasó queda "finished".
  await eventService.markPastEventsAsFinished();

  const { items, total, limit, offset } = await eventService.listEvents(filters);

  res.json({
    ok: true,
    data: items,
    meta: {
      total,
      count: items.length,
      limit,
      offset,
      hasMore: offset + items.length < total,
      filters: {
        category: filters.category || null,
        status: filters.status || null,
        date: filters.date || null,
        from: filters.from || null,
        to: filters.to || null,
        search: filters.search || null
      }
    }
  });
}

/** GET /api/events/:id */
async function getEvent(req, res) {
  const id = toPositiveInt(req.params.id);

  if (id === null || id === 0) {
    throw badRequest('El identificador del evento debe ser un número entero positivo.');
  }

  await eventService.markPastEventsAsFinished();

  const event = await eventService.getEventById(id);
  if (!event) {
    throw notFound('No encontramos ese evento. Puede que haya sido dado de baja.', {
      code: 'EVENT_NOT_FOUND'
    });
  }

  res.json({ ok: true, data: event });
}

/**
 * GET /api/events/meta/options
 * Devuelve las listas de categorías y estados para armar los filtros del
 * frontend sin repetirlas en el HTML.
 */
async function getOptions(req, res) {
  res.json({
    ok: true,
    data: {
      categories: EVENT_CATEGORIES,
      statuses: EVENT_STATUSES
    }
  });
}

module.exports = { listEvents, getEvent, getOptions };
