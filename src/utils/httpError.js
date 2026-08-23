/**
 * Errores con código HTTP.
 *
 * En vez de hacer res.status(404).json(...) desperdigado por los
 * controladores, lanzamos un error con un "status" pegado y dejamos que
 * src/middleware/errorHandler.js arme la respuesta. Un solo lugar decide
 * cómo se ve un error.
 */

class HttpError extends Error {
  /**
   * @param {number} status  Código HTTP (400, 404, 409...)
   * @param {string} message Mensaje comprensible para la persona usuaria
   * @param {object} [options]
   * @param {string} [options.code]    Código interno, ej. 'EVENT_NOT_FOUND'
   * @param {object} [options.details] Detalle por campo, ej. { email: '...' }
   */
  constructor(status, message, options = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = options.code || 'ERROR';
    if (options.details) this.details = options.details;
  }
}

const badRequest = (message, options) => new HttpError(400, message, { code: 'BAD_REQUEST', ...options });
const notFound = (message, options) => new HttpError(404, message, { code: 'NOT_FOUND', ...options });
const conflict = (message, options) => new HttpError(409, message, { code: 'CONFLICT', ...options });

module.exports = { HttpError, badRequest, notFound, conflict };
