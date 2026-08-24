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

/**
 * Reglas de las imágenes de eventos (Etapa 5).
 *
 * Solo tres formatos, y los tres son de imagen "opaca": el navegador los
 * dibuja y nada más. Quedan afuera a propósito:
 *   · SVG  -> es un documento XML que puede llevar <script> adentro.
 *   · GIF  -> no aporta nada acá y suma superficie de ataque.
 *   · Todo lo demás (HTML, JS, PDF, ejecutables).
 *
 * "signature" son los primeros bytes que tiene que tener el archivo de
 * verdad, sin importar cómo se llame ni qué diga el navegador. Es lo que se
 * conoce como "número mágico".
 */
const IMAGE_RULES = {
  maxBytes: 5 * 1024 * 1024,   // 5 MB
  minBytes: 100,               // menos que esto no es una imagen: está vacío o roto
  types: [
    {
      mime: 'image/jpeg',
      extensions: ['.jpg', '.jpeg'],
      canonicalExtension: '.jpg',
      // FF D8 FF -> marca de inicio de todo JPEG
      signature: [0xFF, 0xD8, 0xFF]
    },
    {
      mime: 'image/png',
      extensions: ['.png'],
      canonicalExtension: '.png',
      // 89 "PNG" CR LF SUB LF
      signature: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
    },
    {
      mime: 'image/webp',
      extensions: ['.webp'],
      canonicalExtension: '.webp',
      // "RIFF" en los bytes 0-3 y "WEBP" en los 8-11
      signature: [0x52, 0x49, 0x46, 0x46],
      signatureAt8: [0x57, 0x45, 0x42, 0x50]
    }
  ]
};

IMAGE_RULES.allowedMimes = IMAGE_RULES.types.map((t) => t.mime);
IMAGE_RULES.allowedExtensions = IMAGE_RULES.types.flatMap((t) => t.extensions);
IMAGE_RULES.maxMb = IMAGE_RULES.maxBytes / (1024 * 1024);

module.exports = {
  EVENT_STATUSES,
  EVENT_STATUS_LABELS,
  EVENT_CATEGORIES,
  RESERVATION_STATUSES,
  RESERVATION_STATUS_LABELS,
  PAGINATION,
  RESERVATION_RULES,
  IMAGE_RULES
};
