/**
 * reservationValidator.js — revisa los datos de una reserva.
 *
 * Este archivo salió de reservationController.js en la Etapa 4, para que todas
 * las validaciones vivan en la misma carpeta. La lógica es exactamente la
 * misma que venía funcionando; solo cambió de lugar.
 *
 * Recordá: esto se valida ACÁ aunque el navegador ya haya validado. El
 * formulario del navegador se puede saltear con la consola, con curl o con
 * Postman, así que el servidor no puede confiar en él.
 */

const { badRequest } = require('../utils/httpError');
const { RESERVATION_RULES, RESERVATION_STATUSES } = require('../utils/constants');
const { cleanText, isValidEmail, toPositiveInt } = require('../utils/validators');

const NAME_PATTERN = /^[\p{L}\p{M}'’.\- ]+$/u;   // letras, acentos, apóstrofos, guiones
const PHONE_PATTERN = /^[\d\s+()\-.]{6,30}$/;    // dígitos y separadores comunes
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;  // formato de la clave de idempotencia

/**
 * Revisa el cuerpo de POST /api/reservations.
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

/** Revisa el cuerpo de PATCH /api/admin/reservations/:id/status */
function parseStatusBody(body = {}) {
  const status = String(body.status || '').trim().toLowerCase();

  if (!status) {
    throw badRequest('Indicá el nuevo estado de la reserva.', {
      code: 'VALIDATION_ERROR',
      details: { status: 'Falta el estado.' }
    });
  }

  if (!RESERVATION_STATUSES.includes(status)) {
    throw badRequest(`Estados válidos: ${RESERVATION_STATUSES.join(', ')}.`, {
      code: 'VALIDATION_ERROR',
      details: { status: `El estado "${body.status}" no existe.` }
    });
  }

  return { status };
}

module.exports = { parseReservationBody, parseStatusBody };
