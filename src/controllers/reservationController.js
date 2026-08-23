/**
 * reservationController.js — puente entre el formulario y el servicio.
 *
 * Su única responsabilidad es validar lo que llega y armar la respuesta.
 * No escribe una sola línea de SQL: de eso se encarga el servicio.
 *
 * La validación se hace ACÁ aunque el navegador ya haya validado. El
 * formulario del navegador se puede saltear (con la consola, con curl, con
 * Postman), así que el servidor no puede confiar en él.
 */

const reservationService = require('../services/reservationService');
const { badRequest, notFound } = require('../utils/httpError');
const { RESERVATION_RULES } = require('../utils/constants');
const {
  cleanText, isValidEmail, toPositiveInt
} = require('../utils/validators');
const { isValidPublicCode, normalizePublicCode } = require('../utils/codes');

const NAME_PATTERN = /^[\p{L}\p{M}'’.\- ]+$/u;   // letras, acentos, apóstrofos, guiones
const PHONE_PATTERN = /^[\d\s+()\-.]{6,30}$/;    // dígitos y separadores comunes
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;  // formato de la clave de idempotencia

/**
 * Revisa el cuerpo del pedido y devuelve los datos ya limpios.
 *
 * Junta TODOS los errores antes de responder, en vez de cortar en el primero.
 * Así la persona corrige todo de una vez y no de a un campo por intento.
 */
function parseReservationBody(body = {}) {
  const errors = {};

  // --- Evento ---
  const eventId = toPositiveInt(body.eventId);
  if (!eventId) {
    errors.eventId = 'Falta indicar a qué evento corresponde la reserva.';
  }

  // --- Nombre y apellido ---
  const firstName = cleanText(body.firstName, RESERVATION_RULES.nameMaxLength);
  if (!firstName) {
    errors.firstName = 'Escribí tu nombre.';
  } else if (firstName.length < 2) {
    errors.firstName = 'El nombre tiene que tener al menos 2 letras.';
  } else if (!NAME_PATTERN.test(firstName)) {
    errors.firstName = 'El nombre solo puede tener letras, espacios y guiones.';
  }

  const lastName = cleanText(body.lastName, RESERVATION_RULES.nameMaxLength);
  if (!lastName) {
    errors.lastName = 'Escribí tu apellido.';
  } else if (lastName.length < 2) {
    errors.lastName = 'El apellido tiene que tener al menos 2 letras.';
  } else if (!NAME_PATTERN.test(lastName)) {
    errors.lastName = 'El apellido solo puede tener letras, espacios y guiones.';
  }

  // --- Correo ---
  const emailRaw = cleanText(body.email, RESERVATION_RULES.emailMaxLength);
  let email = null;
  if (!emailRaw) {
    errors.email = 'Escribí tu correo electrónico.';
  } else if (!isValidEmail(emailRaw)) {
    errors.email = 'Ese correo no parece válido. Revisá que tenga @ y un dominio.';
  } else {
    email = emailRaw.toLowerCase();
  }

  // --- Teléfono (opcional) ---
  const phone = cleanText(body.phone, RESERVATION_RULES.phoneMaxLength);
  if (phone && !PHONE_PATTERN.test(phone)) {
    errors.phone = 'El teléfono solo puede tener números, espacios y los signos + ( ) -';
  }

  // --- Cantidad ---
  // Se distingue "no lo mandó" de "lo mandó mal", para dar un mensaje útil.
  const quantityRaw = body.quantity;
  const falta = quantityRaw === undefined || quantityRaw === null || quantityRaw === '';
  const quantity = falta ? null : toPositiveInt(quantityRaw);

  if (falta) {
    errors.quantity = 'Indicá cuántas personas van.';
  } else if (quantity === null) {
    errors.quantity = 'La cantidad tiene que ser un número entero, sin decimales ni letras.';
  } else if (quantity < RESERVATION_RULES.minQuantity) {
    errors.quantity = 'La cantidad tiene que ser un número entero mayor a cero.';
  } else if (quantity > RESERVATION_RULES.maxQuantity) {
    errors.quantity = `Podés reservar hasta ${RESERVATION_RULES.maxQuantity} lugares por vez. `
      + 'Para grupos más grandes, escribinos por WhatsApp.';
  }

  // --- Clave de idempotencia (opcional pero recomendada) ---
  const idempotencyKey = cleanText(body.idempotencyKey, 100);
  if (idempotencyKey && !KEY_PATTERN.test(idempotencyKey)) {
    errors.idempotencyKey = 'La clave de idempotencia tiene un formato inválido.';
  }

  if (Object.keys(errors).length > 0) {
    throw badRequest('Revisá los datos del formulario.', {
      code: 'VALIDATION_ERROR',
      details: errors
    });
  }

  return { eventId, firstName, lastName, email, phone, quantity, idempotencyKey };
}

/**
 * POST /api/reservations
 * Crea una reserva. Si llega dos veces la misma idempotencyKey, devuelve la
 * reserva que ya existía en vez de crear otra.
 */
async function createReservation(req, res) {
  const datos = parseReservationBody(req.body);

  const { reservation, duplicated } = await reservationService.createReservation(datos);

  // 201 = se creó algo nuevo. 200 = ya existía y lo devolvemos tal cual.
  res.status(duplicated ? 200 : 201).json({
    ok: true,
    data: reservation,
    meta: {
      duplicated,
      message: duplicated
        ? 'Esta reserva ya estaba registrada. No se descontaron lugares de nuevo.'
        : 'Reserva registrada. Guardá tu código.'
    }
  });
}

/**
 * GET /api/reservations/:publicCode
 * Consulta una reserva por su código público.
 */
async function getReservation(req, res) {
  const publicCode = normalizePublicCode(req.params.publicCode);

  // Se valida el formato antes de tocar la base: si no tiene forma de código,
  // no hace falta ir a buscarlo.
  if (!isValidPublicCode(publicCode)) {
    throw badRequest('El código de reserva no tiene un formato válido. Ejemplo: OBS-7K3FQ-9WXM2.', {
      code: 'INVALID_CODE'
    });
  }

  const reservation = await reservationService.getByPublicCode(publicCode);

  if (!reservation) {
    // Mismo mensaje para "no existe" que para "el código está mal": no
    // conviene confirmarle a nadie qué códigos existen y cuáles no.
    throw notFound('No encontramos ninguna reserva con ese código.', {
      code: 'RESERVATION_NOT_FOUND'
    });
  }

  res.json({ ok: true, data: reservation });
}

/**
 * GET /api/reservations/meta/rules
 * Devuelve los límites del formulario para que el frontend no los repita.
 */
async function getRules(req, res) {
  res.json({ ok: true, data: RESERVATION_RULES });
}

module.exports = { createReservation, getReservation, getRules };
