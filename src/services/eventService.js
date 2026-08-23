/**
 * eventService.js — todo lo que toca la tabla "events".
 *
 * Esta capa es la ÚNICA que escribe SQL sobre eventos. Los controladores no
 * saben que existe SQLite: le piden datos a este servicio y listo. Si mañana
 * cambiamos de base, se reescribe solo este archivo.
 *
 * Toda consulta usa parámetros (?) — jamás se concatena un valor dentro del
 * string SQL. Eso es lo que impide la inyección SQL.
 */

const db = require('../../database/database');
const { EVENT_STATUSES, EVENT_STATUS_LABELS } = require('../utils/constants');
const { today } = require('../utils/validators');

// Columnas que la API pública puede devolver. Se listan explícitamente en vez
// de usar SELECT *, para que agregar una columna interna a la tabla no la
// exponga sin querer.
const PUBLIC_COLUMNS = `
  id, title, description, image_path, image_url, event_date, event_time,
  category, price, capacity, available_spots, status, location, extra_info,
  is_sample, created_at, updated_at
`;

/* -------------------------------------------------------------------------
   Traducción de fila de la base -> objeto que viaja al navegador
   ------------------------------------------------------------------------- */

/**
 * Convierte una fila cruda (snake_case, tal cual la tabla) en el objeto que
 * consume el frontend (camelCase, con algunos datos ya calculados).
 */
function mapEvent(row) {
  if (!row) return null;

  const hoy = today();
  const isPast = row.event_date < hoy;
  const availableSpots = Number(row.available_spots);
  const capacity = Number(row.capacity);
  const price = Number(row.price);

  return {
    id: row.id,
    title: row.title,
    description: row.description || '',

    // Se prioriza el archivo subido; si no hay, la URL externa; si no, null
    // y el frontend pone la imagen de ejemplo.
    image: row.image_path || row.image_url || null,
    imagePath: row.image_path || null,
    imageUrl: row.image_url || null,

    date: row.event_date,
    time: row.event_time || null,
    category: row.category,

    price,
    isFree: price === 0,

    capacity,
    availableSpots,
    reservedSpots: Math.max(capacity - availableSpots, 0),
    isSoldOut: capacity > 0 && availableSpots === 0,

    status: row.status,
    statusLabel: EVENT_STATUS_LABELS[row.status] || row.status,
    isPast,

    // Si se puede reservar. El backend lo vuelve a comprobar en la Etapa 3
    // antes de guardar nada: esto es solo para dibujar la interfaz.
    canReserve: row.status === 'upcoming' && !isPast && availableSpots > 0,

    location: row.location || null,
    extraInfo: row.extra_info || null,

    // Marca de "dato de ejemplo" cargado por seed.js.
    isSample: row.is_sample === 1,

    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/* -------------------------------------------------------------------------
   Construcción de filtros
   ------------------------------------------------------------------------- */

/**
 * Arma la parte WHERE de la consulta a partir de los filtros recibidos.
 * Devuelve el texto SQL y el array de valores, siempre separados.
 */
function buildWhere(filters = {}) {
  const conditions = [];
  const params = [];

  if (filters.category) {
    conditions.push('category = ?');
    params.push(filters.category);
  }

  if (filters.status) {
    conditions.push('status = ?');
    params.push(filters.status);
  }

  if (filters.date) {
    conditions.push('event_date = ?');
    params.push(filters.date);
  }

  if (filters.from) {
    conditions.push('event_date >= ?');
    params.push(filters.from);
  }

  if (filters.to) {
    conditions.push('event_date <= ?');
    params.push(filters.to);
  }

  if (filters.search) {
    conditions.push('(title LIKE ? OR description LIKE ?)');
    const patron = `%${filters.search}%`;
    params.push(patron, patron);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return { where, params };
}

// Orden por defecto: primero lo que viene (fecha más cercana arriba), después
// lo cancelado y al final lo ya finalizado (lo más reciente primero).
const DEFAULT_ORDER = `
  ORDER BY
    CASE status WHEN 'upcoming' THEN 0 WHEN 'cancelled' THEN 1 ELSE 2 END ASC,
    CASE WHEN status = 'upcoming' THEN event_date END ASC,
    event_date DESC,
    event_time ASC
`;

/* -------------------------------------------------------------------------
   Operaciones
   ------------------------------------------------------------------------- */

/**
 * Pasa a "finished" los eventos próximos cuya fecha ya quedó atrás.
 *
 * Se llama antes de listar para que el sitio nunca anuncie como próxima una
 * función de la semana pasada. Solo toca los que están en 'upcoming': un
 * evento cancelado se queda cancelado.
 */
async function markPastEventsAsFinished() {
  const result = await db.run(
    `UPDATE events SET status = 'finished' WHERE status = 'upcoming' AND event_date < ?`,
    [today()]
  );
  return result.changes;
}

/**
 * Lista eventos con filtros opcionales.
 * @param {object} filters { category, status, date, from, to, search, limit, offset }
 * @returns {Promise<{items: object[], total: number, limit: number, offset: number}>}
 */
async function listEvents(filters = {}) {
  const { where, params } = buildWhere(filters);

  const limit = filters.limit;
  const offset = filters.offset || 0;

  const rows = await db.all(
    `SELECT ${PUBLIC_COLUMNS} FROM events ${where} ${DEFAULT_ORDER} LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  // Consulta aparte para saber cuántos hay en total (sin el LIMIT).
  const { total } = await db.get(
    `SELECT COUNT(*) AS total FROM events ${where}`,
    params
  );

  return { items: rows.map(mapEvent), total, limit, offset };
}

/**
 * Busca un evento por su id.
 * @returns {Promise<object|null>} null si no existe
 */
async function getEventById(id) {
  const row = await db.get(
    `SELECT ${PUBLIC_COLUMNS} FROM events WHERE id = ?`,
    [id]
  );
  return mapEvent(row) || null;
}

/** Cuenta cuántos eventos hay por estado. Lo usará el panel en la Etapa 5. */
async function countByStatus() {
  const rows = await db.all('SELECT status, COUNT(*) AS total FROM events GROUP BY status');
  const base = Object.fromEntries(EVENT_STATUSES.map((s) => [s, 0]));
  rows.forEach((r) => { base[r.status] = r.total; });
  return base;
}

module.exports = {
  listEvents,
  getEventById,
  countByStatus,
  markPastEventsAsFinished,
  mapEvent
};
