/**
 * codes.js — generación del código público de una reserva y ocultamiento de
 * datos personales.
 *
 * ¿Por qué un código y no el id numérico?
 *
 * Los id de SQLite son correlativos: 1, 2, 3... Si la consulta de una reserva
 * fuera /api/reservations/7, cualquiera podría probar 1, 2, 3 y leer el
 * nombre, el correo y el teléfono de otras personas. El código público es
 * aleatorio, así que no se puede adivinar probando.
 */

const crypto = require('crypto');

// Alfabeto sin caracteres que se confunden al leerlos o dictarlos por
// teléfono: se sacaron 0, O, 1, I, L y U. Quedan 30 símbolos.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';

const PREFIX = 'OBS';
const BLOCK_LENGTH = 5;
const BLOCKS = 2;

/**
 * Devuelve una cadena aleatoria del alfabeto de arriba.
 *
 * Usa crypto.randomInt, que es un generador criptográfico y además evita el
 * sesgo que tendría hacer Math.random() * largo o un módulo sobre bytes
 * crudos (algunos caracteres saldrían más seguido que otros).
 */
function randomBlock(length = BLOCK_LENGTH) {
  let salida = '';
  for (let i = 0; i < length; i += 1) {
    salida += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  }
  return salida;
}

/**
 * Arma un código con formato OBS-XXXXX-XXXXX.
 *
 * Son 10 caracteres aleatorios de un alfabeto de 30: unas 590 mil millones de
 * combinaciones por cada millón (30^10 ≈ 5,9 × 10^14). Adivinar uno probando
 * al azar es inviable.
 */
function generatePublicCode() {
  const bloques = [];
  for (let i = 0; i < BLOCKS; i += 1) bloques.push(randomBlock());
  return `${PREFIX}-${bloques.join('-')}`;
}

/** Comprueba que un código tenga la forma esperada, antes de ir a la base. */
function isValidPublicCode(value) {
  if (typeof value !== 'string') return false;
  const patron = new RegExp(`^${PREFIX}(-[${ALPHABET}]{${BLOCK_LENGTH}}){${BLOCKS}}$`);
  return patron.test(value.trim().toUpperCase());
}

/** Normaliza lo que escribió la persona: mayúsculas y sin espacios. */
function normalizePublicCode(value) {
  return String(value || '').trim().toUpperCase();
}

/**
 * Oculta parte de un correo: fabricio@gmail.com -> fab•••@gmail.com
 * Sirve para que quien consulta reconozca su reserva sin que la respuesta
 * exponga la dirección completa a cualquiera que tenga el código.
 */
function maskEmail(email) {
  const texto = String(email || '');
  const arroba = texto.indexOf('@');
  if (arroba < 1) return '•••';

  const usuario = texto.slice(0, arroba);
  const dominio = texto.slice(arroba);
  const visible = usuario.slice(0, Math.min(3, usuario.length));

  return `${visible}${'•'.repeat(3)}${dominio}`;
}

/** Devuelve solo la inicial del apellido: "Leguizamón" -> "L." */
function lastNameInitial(lastName) {
  const texto = String(lastName || '').trim();
  return texto ? `${texto[0].toUpperCase()}.` : '';
}

module.exports = {
  generatePublicCode,
  isValidPublicCode,
  normalizePublicCode,
  maskEmail,
  lastNameInitial
};
