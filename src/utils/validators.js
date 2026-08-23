/**
 * Funciones chicas para revisar y limpiar datos que llegan de afuera.
 *
 * Regla del proyecto: NUNCA confiar en lo que manda el navegador. Todo lo que
 * entra por query string, por el body o por la URL pasa primero por acá.
 */

/** Recorta espacios y devuelve null si quedó vacío. */
function cleanText(value, maxLength = 5000) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  return text.slice(0, maxLength);
}

/** Convierte a entero positivo. Devuelve null si no es válido. */
function toPositiveInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) return null;
  return n;
}

/** Convierte a entero dentro de un rango, con valor por defecto. */
function toIntInRange(value, { min, max, fallback }) {
  const n = toPositiveInt(value);
  if (n === null) return fallback;
  return Math.min(Math.max(n, min), max);
}

/** Valida una fecha con formato YYYY-MM-DD y que exista de verdad. */
function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  // Comparamos de vuelta para descartar cosas como 2026-02-31.
  return date.getUTCFullYear() === y
    && date.getUTCMonth() === m - 1
    && date.getUTCDate() === d;
}

/** Valida una hora con formato HH:MM (24 horas). */
function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Formato de correo razonable (la validación real es intentar enviarlo). */
function isValidEmail(value) {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

/** Devuelve la fecha de hoy como YYYY-MM-DD, en hora local. */
function today() {
  const now = new Date();
  const mes = String(now.getMonth() + 1).padStart(2, '0');
  const dia = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${mes}-${dia}`;
}

module.exports = {
  cleanText,
  toPositiveInt,
  toIntInRange,
  isValidDate,
  isValidTime,
  isValidEmail,
  today
};
