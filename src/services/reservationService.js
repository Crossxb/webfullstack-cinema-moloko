/**
 * reservationService.js — todo lo que toca la tabla "reservations".
 *
 * Acá vive la parte más delicada del proyecto: descontar lugares de un evento
 * sin que dos personas puedan quedarse con el mismo asiento. La explicación
 * larga está en createReservation().
 */

const db = require('../../database/database');
const { RESERVATION_STATUS_LABELS } = require('../utils/constants');
const { conflict, notFound } = require('../utils/httpError');
const { today } = require('../utils/validators');
const {
  generatePublicCode, maskEmail, lastNameInitial
} = require('../utils/codes');

/* -------------------------------------------------------------------------
   Consulta base: la reserva junto con los datos del evento
   ------------------------------------------------------------------------- */

const SELECT_WITH_EVENT = `
  SELECT
    r.id, r.public_code, r.event_id, r.first_name, r.last_name, r.email,
    r.phone, r.quantity, r.status, r.created_at, r.updated_at,
    e.title       AS event_title,
    e.event_date  AS event_date,
    e.event_time  AS event_time,
    e.location    AS event_location,
    e.category    AS event_category,
    e.status      AS event_status,
    e.price       AS event_price,
    e.available_spots AS event_available_spots,
    e.capacity    AS event_capacity
  FROM reservations r
  JOIN events e ON e.id = r.event_id
`;

/* -------------------------------------------------------------------------
   Traducción a la respuesta pública
   ------------------------------------------------------------------------- */

/**
 * Convierte una fila en el objeto que se devuelve por la API.
 *
 * Importante: acá se decide qué datos personales salen y cuáles no. El
 * teléfono NUNCA se devuelve, el apellido sale como inicial y el correo va
 * enmascarado. Quien tiene el código puede reconocer su reserva, pero si el
 * código se filtra no se lleva la ficha completa de la persona.
 */
function toPublicReservation(row) {
  if (!row) return null;

  return {
    publicCode: row.public_code,
    status: row.status,
    statusLabel: RESERVATION_STATUS_LABELS[row.status] || row.status,
    quantity: Number(row.quantity),

    firstName: row.first_name,
    lastNameInitial: lastNameInitial(row.last_name),
    emailMasked: maskEmail(row.email),

    createdAt: row.created_at,

    event: {
      id: row.event_id,
      title: row.event_title,
      date: row.event_date,
      time: row.event_time || null,
      location: row.event_location || null,
      category: row.event_category,
      status: row.event_status,
      price: Number(row.event_price),
      availableSpots: Number(row.event_available_spots),
      capacity: Number(row.event_capacity)
    }
  };
}

/* -------------------------------------------------------------------------
   Lecturas
   ------------------------------------------------------------------------- */

/** Busca una reserva por su código público (el que recibe la persona). */
async function getByPublicCode(publicCode) {
  const row = await db.get(`${SELECT_WITH_EVENT} WHERE r.public_code = ?`, [publicCode]);
  return toPublicReservation(row);
}

/** Busca una reserva por la clave de idempotencia enviada por el navegador. */
async function getByIdempotencyKey(key) {
  if (!key) return null;
  const row = await db.get(`${SELECT_WITH_EVENT} WHERE r.idempotency_key = ?`, [key]);
  return toPublicReservation(row);
}

/** Busca por id interno. Solo se usa puertas adentro, nunca desde la API. */
async function getById(id) {
  const row = await db.get(`${SELECT_WITH_EVENT} WHERE r.id = ?`, [id]);
  return toPublicReservation(row);
}

/* -------------------------------------------------------------------------
   Creación
   ------------------------------------------------------------------------- */

/**
 * Genera un código público que no exista todavía.
 * La probabilidad de repetir es bajísima, pero comprobarlo cuesta nada.
 */
async function generateUniqueCode(intentos = 5) {
  for (let i = 0; i < intentos; i += 1) {
    const codigo = generatePublicCode();
    const existe = await db.get('SELECT 1 FROM reservations WHERE public_code = ?', [codigo]);
    if (!existe) return codigo;
  }
  throw new Error('No se pudo generar un código de reserva único.');
}

/**
 * Explica por qué no se pudo reservar, mirando el estado real del evento.
 *
 * Se llama SOLO cuando el UPDATE condicional no modificó ninguna fila. En ese
 * momento la base todavía no cambió nada, así que podemos averiguar el motivo
 * con tranquilidad y devolver un mensaje preciso.
 */
function explainFailure(event, quantity) {
  if (!event) {
    return notFound('No encontramos ese evento.', { code: 'EVENT_NOT_FOUND' });
  }

  if (event.status === 'cancelled') {
    return conflict('Esta actividad fue cancelada, así que no admite reservas.', {
      code: 'EVENT_CANCELLED'
    });
  }

  if (event.status === 'finished' || event.event_date < today()) {
    return conflict('Esta función ya terminó, así que no admite reservas.', {
      code: 'EVENT_FINISHED'
    });
  }

  if (event.capacity === 0) {
    return conflict('Este evento todavía no tiene cupo definido. Escribinos por WhatsApp.', {
      code: 'EVENT_NO_CAPACITY'
    });
  }

  if (event.available_spots === 0) {
    return conflict('No quedan lugares para esta función.', { code: 'EVENT_SOLD_OUT' });
  }

  if (event.available_spots < quantity) {
    const lugares = event.available_spots === 1 ? 'lugar' : 'lugares';
    return conflict(
      `Solo ${event.available_spots === 1 ? 'queda' : 'quedan'} ${event.available_spots} ${lugares} disponibles.`,
      { code: 'NOT_ENOUGH_SPOTS', details: { quantity: `Máximo disponible: ${event.available_spots}` } }
    );
  }

  return conflict('No pudimos tomar la reserva. Probá de nuevo en unos minutos.', {
    code: 'RESERVATION_FAILED'
  });
}

/**
 * Crea una reserva descontando los lugares en el mismo movimiento.
 *
 * -------------------------------------------------------------------------
 *  Cómo se evita que dos personas se lleven el mismo asiento
 * -------------------------------------------------------------------------
 *
 * Lo INCORRECTO sería:
 *     1. SELECT available_spots  -> "hay 3, alcanza"
 *     2. INSERT de la reserva
 *     3. UPDATE available_spots = available_spots - 2
 *
 * Entre el paso 1 y el 3 puede colarse otro pedido que lea los mismos 3
 * lugares y también crea que alcanza. Resultado: se venden 4 lugares de 3.
 *
 * Lo que hacemos acá:
 *     · Todo ocurre dentro de BEGIN IMMEDIATE, que toma el candado de
 *       escritura de la base desde el primer momento.
 *     · El descuento se hace con un UPDATE condicionado:
 *
 *         UPDATE events SET available_spots = available_spots - ?
 *         WHERE id = ? AND status = 'upcoming'
 *               AND event_date >= ? AND available_spots >= ?
 *
 *       La comprobación y el descuento son la MISMA operación, así que no hay
 *       ventana de tiempo entre "mirar" y "restar".
 *     · Si el UPDATE no tocó ninguna fila (changes === 0), la condición no se
 *       cumplió: no había lugares, o el evento estaba cancelado o vencido.
 *       Lanzamos el error y el ROLLBACK deja todo como estaba.
 *
 * Además, database.js encola las transacciones para que no se pisen dentro
 * del mismo proceso, que comparte una única conexión.
 */
async function createReservation(input) {
  const {
    eventId, firstName, lastName, email, phone, quantity, idempotencyKey
  } = input;

  // Atajo rápido: si esta clave ya se usó, devolvemos la reserva existente sin
  // abrir una transacción. Se vuelve a comprobar adentro, por las dudas.
  if (idempotencyKey) {
    const yaExiste = await getByIdempotencyKey(idempotencyKey);
    if (yaExiste) return { reservation: yaExiste, duplicated: true };
  }

  try {
    return await db.withTransaction(async () => {
      // Segunda comprobación, ya con el candado tomado.
      if (idempotencyKey) {
        const yaExiste = await getByIdempotencyKey(idempotencyKey);
        if (yaExiste) return { reservation: yaExiste, duplicated: true };
      }

      // Descuento atómico: comprobar y restar en una sola sentencia.
      const resultado = await db.run(
        `UPDATE events
            SET available_spots = available_spots - ?
          WHERE id = ?
            AND status = 'upcoming'
            AND event_date >= ?
            AND capacity > 0
            AND available_spots >= ?`,
        [quantity, eventId, today(), quantity]
      );

      if (resultado.changes !== 1) {
        const evento = await db.get(
          'SELECT id, status, event_date, capacity, available_spots FROM events WHERE id = ?',
          [eventId]
        );
        // Lanzar acá dispara el ROLLBACK: la base queda intacta.
        throw explainFailure(evento, quantity);
      }

      const publicCode = await generateUniqueCode();

      const insertado = await db.run(
        `INSERT INTO reservations
           (public_code, idempotency_key, event_id, first_name, last_name,
            email, phone, quantity, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [publicCode, idempotencyKey || null, eventId, firstName, lastName,
          email, phone || null, quantity]
      );

      const reservation = await getById(insertado.lastID);
      return { reservation, duplicated: false };
    });
  } catch (error) {
    // Red de seguridad: si dos pedidos con la misma clave llegaran a pasar las
    // dos comprobaciones, el índice único de idempotency_key frena al segundo.
    // En ese caso devolvemos la reserva que sí quedó guardada.
    if (idempotencyKey && /UNIQUE constraint failed: reservations.idempotency_key/i.test(error.message || '')) {
      const existente = await getByIdempotencyKey(idempotencyKey);
      if (existente) return { reservation: existente, duplicated: true };
    }
    throw error;
  }
}

module.exports = {
  createReservation,
  getByPublicCode,
  getByIdempotencyKey,
  toPublicReservation
};
