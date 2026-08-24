/**
 * eventValidator.js — revisa los datos de un evento antes de guardarlo.
 *
 * Lo usa el panel administrativo al crear y al editar. Junta todos los errores
 * de una vez, así el formulario los puede marcar campo por campo.
 *
 * Al crear (parseEventBody) los campos obligatorios tienen que venir sí o sí.
 * Al editar (parseEventPatch) solo se revisan los que llegaron: lo que no vino
 * se deja como estaba.
 */

const { badRequest } = require('../utils/httpError');
const { EVENT_CATEGORIES, EVENT_STATUSES } = require('../utils/constants');
const {
  cleanText, isValidDate, isValidTime, toPositiveInt
} = require('../utils/validators');

const TITLE_MAX = 140;
const DESCRIPTION_MAX = 4000;
const LOCATION_MAX = 200;
const EXTRA_MAX = 2000;
const PRICE_MAX = 10000000;
const CAPACITY_MAX = 100000;

/** Solo se aceptan direcciones http(s). Evita cosas como javascript: */
function isValidHttpUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Devuelve la dirección normalizada por el analizador de URL de Node.
 *
 * Normalizar convierte los caracteres raros en su forma segura: una comilla
 * pasa a %22 y un espacio a %20. Así, aunque después alguien se olvide de
 * escapar la URL al ponerla en un atributo del HTML, la cadena guardada ya no
 * puede romperlo. Es una defensa de más, no la principal.
 */
function normalizeHttpUrl(value) {
  try {
    return new URL(String(value)).href;
  } catch {
    return null;
  }
}

/**
 * Las rutas de imagen propias tienen que apuntar adentro del sitio.
 * Se rechaza cualquier cosa con ".." para que nadie pueda pedir archivos de
 * otras carpetas del servidor (eso se llama "path traversal").
 */
function isValidImagePath(value) {
  const ruta = String(value);
  if (ruta.includes('..')) return false;
  return /^\/(uploads|assets)\/[\w\-./]+$/.test(ruta);
}

/** Convierte a número decimal no negativo. null si no es válido. */
function toPrice(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > PRICE_MAX) return null;
  // Se redondea a 2 decimales: no existen fracciones más chicas de un peso.
  return Math.round(n * 100) / 100;
}

/**
 * Revisa un campo y guarda el error si corresponde.
 * Devuelve el valor limpio o undefined si no vino.
 */
function checkField(errors, key, value, { required, validate, message, clean }) {
  const vino = value !== undefined && value !== null && value !== '';

  if (!vino) {
    if (required) errors[key] = message.missing;
    return undefined;
  }

  const limpio = clean ? clean(value) : value;

  if (limpio === null || limpio === undefined || (validate && !validate(limpio))) {
    errors[key] = message.invalid;
    return undefined;
  }

  return limpio;
}

/** Arma el objeto de campos revisados. modo: 'create' | 'update' */
function parseEvent(body = {}, modo = 'create') {
  const errors = {};
  const datos = {};
  const crear = modo === 'create';

  // --- Título ---
  const title = checkField(errors, 'title', body.title, {
    required: crear,
    clean: (v) => cleanText(v, TITLE_MAX),
    validate: (v) => v.length >= 3,
    message: {
      missing: 'El título es obligatorio.',
      invalid: `El título tiene que tener entre 3 y ${TITLE_MAX} caracteres.`
    }
  });
  if (title !== undefined) datos.title = title;

  // --- Descripción (puede quedar vacía a propósito) ---
  if (body.description !== undefined) {
    const description = cleanText(body.description, DESCRIPTION_MAX);
    datos.description = description || '';
  } else if (crear) {
    datos.description = '';
  }

  // --- Fecha ---
  const eventDate = checkField(errors, 'eventDate', body.eventDate, {
    required: crear,
    clean: (v) => String(v).trim(),
    validate: isValidDate,
    message: {
      missing: 'La fecha es obligatoria.',
      invalid: 'Usá el formato AAAA-MM-DD, por ejemplo 2026-09-12.'
    }
  });
  if (eventDate !== undefined) datos.eventDate = eventDate;

  // --- Hora (opcional: mandar cadena vacía la borra) ---
  if (body.eventTime !== undefined) {
    const hora = cleanText(body.eventTime, 5);
    if (hora === null) {
      datos.eventTime = null;
    } else if (!isValidTime(hora)) {
      errors.eventTime = 'Usá el formato HH:MM en 24 horas, por ejemplo 21:30.';
    } else {
      datos.eventTime = hora;
    }
  }

  // --- Categoría ---
  const category = checkField(errors, 'category', body.category, {
    required: crear,
    clean: (v) => String(v).trim(),
    validate: (v) => EVENT_CATEGORIES.includes(v),
    message: {
      missing: 'Elegí una categoría.',
      invalid: `Categorías válidas: ${EVENT_CATEGORIES.join(', ')}.`
    }
  });
  if (category !== undefined) datos.category = category;

  // --- Estado ---
  if (body.status !== undefined) {
    const status = String(body.status).trim().toLowerCase();
    if (!EVENT_STATUSES.includes(status)) {
      errors.status = `Estados válidos: ${EVENT_STATUSES.join(', ')}.`;
    } else {
      datos.status = status;
    }
  } else if (crear) {
    datos.status = 'upcoming';
  }

  // --- Precio (0 = entrada libre) ---
  if (body.price !== undefined && body.price !== '') {
    const price = toPrice(body.price);
    if (price === null) {
      errors.price = 'El precio tiene que ser un número mayor o igual a 0. Poné 0 si la entrada es libre.';
    } else {
      datos.price = price;
    }
  } else if (crear) {
    datos.price = 0;
  }

  // --- Capacidad ---
  if (body.capacity !== undefined && body.capacity !== '') {
    const capacity = toPositiveInt(body.capacity);
    if (capacity === null || capacity > CAPACITY_MAX) {
      errors.capacity = 'La capacidad tiene que ser un número entero mayor o igual a 0.';
    } else {
      datos.capacity = capacity;
    }
  } else if (crear) {
    datos.capacity = 0;
  }

  // --- Lugar e información adicional ---
  if (body.location !== undefined) {
    datos.location = cleanText(body.location, LOCATION_MAX);
  }
  if (body.extraInfo !== undefined) {
    datos.extraInfo = cleanText(body.extraInfo, EXTRA_MAX);
  }

  // --- Imagen: o una URL externa, o una ruta del propio sitio ---
  if (body.imageUrl !== undefined) {
    const imageUrl = cleanText(body.imageUrl, 500);
    if (imageUrl && !isValidHttpUrl(imageUrl)) {
      errors.imageUrl = 'La dirección de la imagen tiene que empezar con http:// o https://';
    } else {
      // Se guarda la versión normalizada, no la que escribió la persona.
      datos.imageUrl = imageUrl ? normalizeHttpUrl(imageUrl) : imageUrl;
    }
  }

  if (body.imagePath !== undefined) {
    const imagePath = cleanText(body.imagePath, 300);
    if (imagePath && !isValidImagePath(imagePath)) {
      errors.imagePath = 'La ruta tiene que ser interna, por ejemplo /assets/foto.jpg o /uploads/foto.jpg';
    } else {
      datos.imagePath = imagePath;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw badRequest('Revisá los datos del evento.', {
      code: 'VALIDATION_ERROR',
      details: errors
    });
  }

  if (!crear && Object.keys(datos).length === 0) {
    throw badRequest('No mandaste ningún campo para modificar.', { code: 'NOTHING_TO_UPDATE' });
  }

  return datos;
}

const parseEventBody = (body) => parseEvent(body, 'create');
const parseEventPatch = (body) => parseEvent(body, 'update');

module.exports = { parseEventBody, parseEventPatch, isValidHttpUrl, isValidImagePath };
