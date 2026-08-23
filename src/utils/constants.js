/**
 * Valores fijos que usa todo el proyecto.
 *
 * Este archivo es la ÚNICA fuente de verdad en JavaScript para categorías y
 * estados. Las mismas listas están repetidas como restricciones CHECK en
 * database/schema.sql: si cambiás una, acordate de cambiar la otra. Así la
 * base rechaza datos inválidos aunque un bug del código los deje pasar.
 */

// Estados posibles de un evento.
const EVENT_STATUSES = ['upcoming', 'finished', 'cancelled'];

// Etiquetas en español para mostrar en pantalla.
const EVENT_STATUS_LABELS = {
  upcoming: 'Próximo',
  finished: 'Finalizado',
  cancelled: 'Cancelado'
};

// Categorías posibles de un evento.
const EVENT_CATEGORIES = [
  'Cinema Moloko',
  'Proyección',
  'Música',
  'Teatro',
  'Taller',
  'Feria',
  'Gastronomía',
  'Actividad cultural',
  'Otro'
];

// Estados de una reserva (se usan a partir de la Etapa 3).
const RESERVATION_STATUSES = ['pending', 'confirmed', 'cancelled'];

const RESERVATION_STATUS_LABELS = {
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  cancelled: 'Cancelada'
};

// Límites de paginación de la API.
const PAGINATION = {
  defaultLimit: 24,
  maxLimit: 100
};

// Reglas del formulario de reservas. Están acá para que el backend y el
// frontend usen los mismos números (el frontend los pide por la API).
const RESERVATION_RULES = {
  // Tope de lugares por reserva. Evita que alguien se lleve toda la sala de
  // un saque; para grupos grandes conviene que escriban por WhatsApp.
  maxQuantity: 10,
  minQuantity: 1,
  nameMaxLength: 60,
  emailMaxLength: 120,
  phoneMaxLength: 30
};

module.exports = {
  EVENT_STATUSES,
  EVENT_STATUS_LABELS,
  EVENT_CATEGORIES,
  RESERVATION_STATUSES,
  RESERVATION_STATUS_LABELS,
  PAGINATION,
  RESERVATION_RULES
};
