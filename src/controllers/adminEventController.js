/**
 * adminEventController.js — alta, baja y modificación de eventos.
 *
 * Todo lo de este archivo está detrás del middleware de sesión: si llegás acá,
 * es porque hay un administrador identificado en req.admin.
 */

const eventService = require('../services/eventService');
const imageService = require('../services/imageService');
const { parseEventBody, parseEventPatch } = require('../validators/eventValidator');
const { badRequest, notFound } = require('../utils/httpError');
const { EVENT_CATEGORIES, EVENT_STATUSES, PAGINATION, IMAGE_RULES } = require('../utils/constants');
const { cleanText, isValidDate, toPositiveInt, toIntInRange } = require('../utils/validators');

/** Filtros del listado del panel. */
function parseFilters(query) {
  const filters = {};

  if (query.category) {
    const category = String(query.category).trim();
    if (!EVENT_CATEGORIES.includes(category)) {
      throw badRequest(`La categoría "${category}" no existe.`);
    }
    filters.category = category;
  }

  if (query.status) {
    const status = String(query.status).trim().toLowerCase();
    if (!EVENT_STATUSES.includes(status)) {
      throw badRequest(`El estado "${query.status}" no existe.`);
    }
    filters.status = status;
  }

  for (const campo of ['from', 'to']) {
    if (!query[campo]) continue;
    const valor = String(query[campo]).trim();
    if (!isValidDate(valor)) {
      throw badRequest(`La fecha enviada en "${campo}" no es válida. Usá AAAA-MM-DD.`);
    }
    filters[campo] = valor;
  }

  const search = cleanText(query.search, 80);
  if (search) filters.search = search;

  filters.limit = toIntInRange(query.limit, {
    min: 1, max: PAGINATION.maxLimit, fallback: 50
  });
  filters.offset = toIntInRange(query.offset, { min: 0, max: 100000, fallback: 0 });

  return filters;
}

/** Lee el :id de la URL y se asegura de que sea un entero positivo. */
function readId(req) {
  const id = toPositiveInt(req.params.id);
  if (!id) {
    throw badRequest('El identificador del evento debe ser un número entero positivo.');
  }
  return id;
}

/** GET /api/admin/events */
async function listEvents(req, res) {
  const filters = parseFilters(req.query);
  const { items, total, limit, offset } = await eventService.listEventsForAdmin(filters);

  res.json({
    ok: true,
    data: items,
    meta: { total, count: items.length, limit, offset, hasMore: offset + items.length < total }
  });
}

/** GET /api/admin/events/:id */
async function getEvent(req, res) {
  const id = readId(req);

  const event = await eventService.getEventById(id);
  if (!event) throw notFound('No encontramos ese evento.', { code: 'EVENT_NOT_FOUND' });

  // Sumamos cuántas reservas tiene, para poder avisar antes de intentar borrarlo.
  const reservationsCount = await eventService.countReservations(id);

  res.json({ ok: true, data: { ...event, reservationsCount } });
}

/** POST /api/admin/events */
async function createEvent(req, res) {
  const datos = parseEventBody(req.body);
  const event = await eventService.createEvent(datos);

  res.status(201).json({
    ok: true,
    data: event,
    meta: { message: 'Evento creado.' }
  });
}

/** PUT /api/admin/events/:id */
async function updateEvent(req, res) {
  const id = readId(req);
  const patch = parseEventPatch(req.body);

  const event = await eventService.updateEvent(id, patch);

  res.json({
    ok: true,
    data: event,
    meta: { message: 'Evento actualizado.' }
  });
}

/**
 * DELETE /api/admin/events/:id
 * Falla a propósito si el evento tiene reservas: en ese caso hay que
 * cancelarlo, no borrarlo.
 */
async function deleteEvent(req, res) {
  const id = readId(req);
  const borrado = await eventService.deleteEvent(id);

  // El archivo de imagen se borra DESPUÉS de que la fila se fue, y solo si
  // ningún otro evento lo estaba usando. Un archivo huérfano molesta; borrar
  // la foto que otro evento sigue mostrando, mucho más.
  let imagenBorrada = false;
  if (borrado.imagePath && !borrado.imageSharedWithOthers) {
    imagenBorrada = await imageService.deleteImageFile(borrado.imagePath);
  }

  res.json({
    ok: true,
    data: {
      id: borrado.id,
      title: borrado.title,
      imageDeleted: imagenBorrada,
      imageKeptBecauseShared: Boolean(borrado.imagePath) && borrado.imageSharedWithOthers
    },
    meta: {
      message: `Se borró el evento "${borrado.title}".`
        + (borrado.imageSharedWithOthers ? ' Su imagen se conservó porque otro evento la usa.' : '')
    }
  });
}

/* =========================================================================
   IMÁGENES (Etapa 5)
   ========================================================================= */

/**
 * Borra la imagen anterior, pero solo si conviene.
 *
 * Se salta el borrado en tres casos:
 *   · no había imagen anterior,
 *   · la anterior es la misma que la nueva,
 *   · no está en uploads/ (por ejemplo /assets/moloko.svg, que es del
 *     proyecto y no se toca), o la comparte otro evento.
 */
async function limpiarImagenAnterior(rutaAnterior, rutaNueva, eventId) {
  if (!rutaAnterior || rutaAnterior === rutaNueva) return false;
  if (!imageService.isUploadPath(rutaAnterior)) return false;

  const compartida = await eventService.countOtherEventsUsingImage(rutaAnterior, eventId);
  if (compartida > 0) return false;

  return imageService.deleteImageFile(rutaAnterior);
}

/**
 * POST /api/admin/events/:id/image
 * Recibe un archivo en el campo "image" (multipart/form-data).
 *
 * El orden de las operaciones es a propósito:
 *   1. guardar el archivo nuevo en disco,
 *   2. apuntar el evento a esa ruta en la base,
 *   3. recién ahí borrar el archivo viejo.
 *
 * Si el paso 2 falla, se borra el archivo del paso 1 para no dejar basura.
 * Así nunca queda un evento apuntando a una imagen inexistente.
 */
async function uploadEventImage(req, res) {
  const id = readId(req);

  const event = await eventService.getEventById(id);
  if (!event) throw notFound('No encontramos ese evento.', { code: 'EVENT_NOT_FOUND' });

  // 1. Validar el contenido y escribir el archivo.
  const guardada = await imageService.saveEventImage(id, req.file);

  // 2. Actualizar la base.
  let previousPath = null;
  try {
    ({ previousPath } = await eventService.setEventImagePath(id, guardada.publicPath));
  } catch (error) {
    // La base no se pudo actualizar: deshacemos el archivo recién escrito.
    await imageService.deleteImageFile(guardada.publicPath);
    throw error;
  }

  // 3. Limpiar la anterior.
  const anteriorBorrada = await limpiarImagenAnterior(previousPath, guardada.publicPath, id);

  res.status(201).json({
    ok: true,
    data: {
      eventId: id,
      // Ruta PÚBLICA, la que va en el src de la etiqueta img.
      // Nunca se devuelve la ruta real del disco del servidor.
      imagePath: guardada.publicPath,
      fileName: guardada.fileName,
      size: guardada.size,
      sizeLabel: imageService.formatBytes(guardada.size),
      mimeType: guardada.mimeType,
      replaced: Boolean(previousPath),
      previousDeleted: anteriorBorrada
    },
    meta: {
      ok: true,
      message: previousPath ? 'Imagen reemplazada.' : 'Imagen subida.'
    }
  });
}

/**
 * DELETE /api/admin/events/:id/image
 * Le saca la imagen al evento y borra el archivo si nadie más lo usa.
 */
async function deleteEventImage(req, res) {
  const id = readId(req);

  const event = await eventService.getEventById(id);
  if (!event) throw notFound('No encontramos ese evento.', { code: 'EVENT_NOT_FOUND' });

  if (!event.imagePath) {
    throw badRequest('Este evento no tiene una imagen subida.', { code: 'NO_IMAGE' });
  }

  const { previousPath } = await eventService.setEventImagePath(id, null);
  const borrada = await limpiarImagenAnterior(previousPath, null, id);

  res.json({
    ok: true,
    data: {
      eventId: id,
      imagePath: null,
      fileDeleted: borrada,
      // Si el archivo no se borró teniendo ruta de uploads, es porque lo
      // comparte otro evento. Conviene decirlo.
      fileKeptBecauseShared: !borrada && imageService.isUploadPath(previousPath)
    },
    meta: { ok: true, message: 'Se quitó la imagen del evento.' }
  });
}

/**
 * GET /api/admin/events/meta/image-rules
 * Límites de subida, para que el panel los muestre sin repetirlos a mano.
 */
async function getImageRules(req, res) {
  res.json({
    ok: true,
    data: {
      maxBytes: IMAGE_RULES.maxBytes,
      maxMb: IMAGE_RULES.maxMb,
      allowedMimes: IMAGE_RULES.allowedMimes,
      allowedExtensions: IMAGE_RULES.allowedExtensions
    }
  });
}

module.exports = {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  deleteEvent,
  uploadEventImage,
  deleteEventImage,
  getImageRules
};
