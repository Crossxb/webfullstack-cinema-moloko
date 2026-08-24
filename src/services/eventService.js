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
const { notFound, conflict } = require('../utils/httpError');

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

/** Cuenta cuántos eventos hay por estado. Lo usa el resumen del panel. */
async function countByStatus() {
  const rows = await db.all('SELECT status, COUNT(*) AS total FROM events GROUP BY status');
  const base = Object.fromEntries(EVENT_STATUSES.map((s) => [s, 0]));
  rows.forEach((r) => { base[r.status] = r.total; });
  return base;
}

/* =========================================================================
   A PARTIR DE ACÁ: operaciones del panel administrativo (Etapa 4).
   Todo esto solo se alcanza a través de /api/admin/events, que está detrás
   del middleware de sesión. Nada de esto es público.
   ========================================================================= */

/** Cuántas reservas tiene un evento (de cualquier estado). */
async function countReservations(eventId) {
  const fila = await db.get(
    'SELECT COUNT(*) AS total FROM reservations WHERE event_id = ?',
    [eventId]
  );
  return fila.total;
}

/**
 * Listado para el panel: los mismos eventos, más la cantidad de reservas de
 * cada uno. Así se ve de un vistazo cuáles no se pueden borrar.
 */
async function listEventsForAdmin(filters = {}) {
  const { where, params } = buildWhere(filters);
  const limit = filters.limit;
  const offset = filters.offset || 0;

  const rows = await db.all(
    `SELECT ${PUBLIC_COLUMNS},
            (SELECT COUNT(*) FROM reservations r WHERE r.event_id = events.id) AS reservations_count,
            (SELECT COUNT(*) FROM reservations r WHERE r.event_id = events.id AND r.status != 'cancelled') AS active_reservations_count
       FROM events ${where} ${DEFAULT_ORDER} LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const { total } = await db.get(`SELECT COUNT(*) AS total FROM events ${where}`, params);

  const items = rows.map((row) => ({
    ...mapEvent(row),
    reservationsCount: Number(row.reservations_count),
    activeReservationsCount: Number(row.active_reservations_count)
  }));

  return { items, total, limit, offset };
}

/**
 * Columnas que el panel puede modificar, y a qué columna de la tabla
 * corresponde cada una.
 *
 * Este mapa es la lista blanca: al armar el UPDATE, los nombres de columna
 * salen SIEMPRE de acá y jamás de lo que mandó el navegador. Sin esto, alguien
 * podría intentar modificar columnas que no debería.
 */
const UPDATABLE_COLUMNS = {
  title: 'title',
  description: 'description',
  eventDate: 'event_date',
  eventTime: 'event_time',
  category: 'category',
  status: 'status',
  price: 'price',
  location: 'location',
  extraInfo: 'extra_info',
  imageUrl: 'image_url',
  imagePath: 'image_path'
};

/** Crea un evento. available_spots arranca igual a la capacidad. */
async function createEvent(data) {
  const resultado = await db.run(
    `INSERT INTO events
       (title, description, image_path, image_url, event_date, event_time,
        category, price, capacity, available_spots, status, location,
        extra_info, is_sample)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      data.title,
      data.description || '',
      data.imagePath || null,
      data.imageUrl || null,
      data.eventDate,
      data.eventTime || null,
      data.category,
      data.price ?? 0,
      data.capacity ?? 0,
      data.capacity ?? 0,          // al crearlo, todos los lugares están libres
      data.status || 'upcoming',
      data.location || null,
      data.extraInfo || null
    ]
  );

  return getEventById(resultado.lastID);
}

/**
 * Modifica un evento.
 *
 * La parte delicada es la capacidad. La tabla guarda dos números:
 *   capacity        -> cuántos lugares tiene la sala
 *   available_spots -> cuántos quedan libres
 * La resta de los dos es cuántos están tomados. Ese número NO se puede perder
 * al cambiar la capacidad, así que:
 *
 *   tomados = capacity_vieja - available_spots_vieja
 *   available_spots_nueva = capacity_nueva - tomados
 *
 * Y si la capacidad nueva es menor que los lugares ya tomados, se rechaza:
 * bajar de 60 a 10 cuando ya hay 18 reservas dejaría a 8 personas afuera sin
 * avisarles. Que lo resuelva una persona, no el sistema.
 *
 * Todo va dentro de una transacción para que nadie reserve justo en el medio.
 */
async function updateEvent(id, patch) {
  return db.withTransaction(async () => {
    const actual = await db.get('SELECT * FROM events WHERE id = ?', [id]);
    if (!actual) {
      throw notFound('No encontramos ese evento.', { code: 'EVENT_NOT_FOUND' });
    }

    const tomados = actual.capacity - actual.available_spots;

    const sets = [];
    const valores = [];

    for (const [campo, columna] of Object.entries(UPDATABLE_COLUMNS)) {
      if (patch[campo] === undefined) continue;
      sets.push(`${columna} = ?`);
      valores.push(patch[campo]);
    }

    if (patch.capacity !== undefined && patch.capacity !== actual.capacity) {
      if (patch.capacity < tomados) {
        throw conflict(
          `No se puede bajar la capacidad a ${patch.capacity}: ya hay ${tomados} lugares tomados.`,
          {
            code: 'CAPACITY_BELOW_RESERVED',
            details: { capacity: `La capacidad mínima posible es ${tomados}.` }
          }
        );
      }
      sets.push('capacity = ?', 'available_spots = ?');
      valores.push(patch.capacity, patch.capacity - tomados);
    }

    if (sets.length === 0) {
      return getEventById(id);
    }

    valores.push(id);
    await db.run(`UPDATE events SET ${sets.join(', ')} WHERE id = ?`, valores);

    return getEventById(id);
  });
}

/**
 * Borra un evento, pero solo si no tiene reservas.
 *
 * Si tiene, se rechaza con un mensaje que explica qué hacer en su lugar
 * (cancelarlo). Borrarlo arrastraría las reservas por el ON DELETE CASCADE y
 * la gente se quedaría sin registro de algo que sí reservó.
 *
 * La cuenta y el borrado van en una transacción: si no, alguien podría reservar
 * justo entre las dos operaciones y perderíamos esa reserva.
 */
async function deleteEvent(id) {
  return db.withTransaction(async () => {
    const evento = await db.get('SELECT id, title, image_path FROM events WHERE id = ?', [id]);
    if (!evento) {
      throw notFound('No encontramos ese evento.', { code: 'EVENT_NOT_FOUND' });
    }

    const total = await countReservations(id);

    if (total > 0) {
      throw conflict(
        `Este evento tiene ${total} ${total === 1 ? 'reserva' : 'reservas'} y no se puede borrar. `
        + 'Cambiá su estado a "cancelado": el evento deja de aceptar reservas y las que ya existen se conservan.',
        { code: 'EVENT_HAS_RESERVATIONS', details: { reservations: total } }
      );
    }

    // Se pregunta ANTES de borrar la fila: después ya no se podría saber si
    // otro evento comparte la misma imagen.
    const compartida = await countOtherEventsUsingImage(evento.image_path, id);

    await db.run('DELETE FROM events WHERE id = ?', [id]);

    // La fila se borra acá, pero el ARCHIVO no: eso lo decide el controlador,
    // fuera de la transacción. Un borrado de archivo no se puede deshacer con
    // un ROLLBACK, así que nunca va adentro de una.
    return {
      id,
      title: evento.title,
      imagePath: evento.image_path || null,
      imageSharedWithOthers: compartida > 0
    };
  });
}

/* ---------------------------- Imágenes (Etapa 5) ------------------------- */

/**
 * ¿Hay OTROS eventos apuntando a la misma imagen?
 *
 * Normalmente no: cada subida genera un nombre único. Pero el panel también
 * deja escribir la ruta a mano (por ejemplo /assets/foto.jpg), así que dos
 * eventos podrían compartir archivo. Antes de borrar un archivo del disco hay
 * que preguntar esto: si otro evento lo usa, se le rompería la imagen.
 */
async function countOtherEventsUsingImage(imagePath, exceptId) {
  if (!imagePath) return 0;
  const fila = await db.get(
    'SELECT COUNT(*) AS total FROM events WHERE image_path = ? AND id != ?',
    [imagePath, exceptId]
  );
  return fila.total;
}

/**
 * Escribe la nueva ruta de imagen y devuelve cuál era la anterior.
 *
 * Devolver la anterior es lo que permite borrarla DESPUÉS, y solo si esta
 * operación salió bien. El orden importa: primero se guarda el archivo nuevo,
 * después se actualiza la base, y recién al final se borra el viejo. Si algo
 * falla en el medio, en el peor caso queda un archivo de más — nunca un
 * evento apuntando a una imagen que ya no existe.
 */
async function setEventImagePath(id, nuevaRuta) {
  return db.withTransaction(async () => {
    const actual = await db.get('SELECT id, image_path FROM events WHERE id = ?', [id]);
    if (!actual) {
      throw notFound('No encontramos ese evento.', { code: 'EVENT_NOT_FOUND' });
    }

    await db.run('UPDATE events SET image_path = ? WHERE id = ?', [nuevaRuta, id]);

    return { previousPath: actual.image_path || null };
  });
}

/** Números del resumen del panel. */
async function getDashboardStats() {
  const porEstado = await countByStatus();

  const proximos = await db.all(
    `SELECT ${PUBLIC_COLUMNS} FROM events
      WHERE status = 'upcoming' AND event_date >= ?
      ORDER BY event_date ASC, event_time ASC LIMIT 5`,
    [today()]
  );

  // Eventos próximos a los que les quedan pocos lugares (15% o menos).
  const pocosLugares = await db.all(
    `SELECT ${PUBLIC_COLUMNS} FROM events
      WHERE status = 'upcoming' AND event_date >= ? AND capacity > 0
        AND available_spots <= MAX(1, CAST(capacity * 0.15 AS INTEGER))
      ORDER BY available_spots ASC, event_date ASC LIMIT 5`,
    [today()]
  );

  return {
    total: Object.values(porEstado).reduce((a, b) => a + b, 0),
    byStatus: porEstado,
    upcoming: proximos.map(mapEvent),
    lowAvailability: pocosLugares.map(mapEvent)
  };
}

module.exports = {
  // Públicas
  listEvents,
  getEventById,
  countByStatus,
  markPastEventsAsFinished,
  mapEvent,
  // Administrativas
  listEventsForAdmin,
  createEvent,
  updateEvent,
  deleteEvent,
  countReservations,
  getDashboardStats,
  // Imágenes
  setEventImagePath,
  countOtherEventsUsingImage
};
