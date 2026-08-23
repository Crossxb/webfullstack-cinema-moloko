/**
 * reservationController.js — puente entre el formulario y el servicio.
 *
 * Su única responsabilidad es coordinar: pedirle al validador que revise lo
 * que llegó, pedirle al servicio que haga el trabajo y armar la respuesta.
 * No escribe una sola línea de SQL ni valida a mano.
 *
 * (Las validaciones vivían acá hasta la Etapa 3; en la Etapa 4 se mudaron a
 * src/validators/reservationValidator.js, junto con las demás.)
 */

const reservationService = require('../services/reservationService');
const { parseReservationBody } = require('../validators/reservationValidator');
const { badRequest, notFound } = require('../utils/httpError');
const { RESERVATION_RULES } = require('../utils/constants');
const { isValidPublicCode, normalizePublicCode } = require('../utils/codes');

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
