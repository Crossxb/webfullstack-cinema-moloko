/**
 * upload.js — recepción de archivos con multer.
 *
 * Este middleware es la PRIMERA de tres barreras. Las tres son necesarias
 * porque cada una tapa un agujero distinto:
 *
 *   1. Acá (upload.js)         -> corta por tamaño, por extensión y por el
 *                                 Content-Type que declara el navegador.
 *   2. imageService.js         -> abre el archivo y comprueba sus primeros
 *                                 bytes. Es la única barrera que no se puede
 *                                 engañar renombrando el archivo.
 *   3. adminRoutes.js          -> exige sesión de administrador.
 *
 * Detalle importante: se usa memoryStorage, no diskStorage. Con diskStorage,
 * multer escribe el archivo en disco ANTES de que podamos revisarlo, así que
 * un .exe disfrazado de .jpg llegaría a tocar el disco aunque después lo
 * borremos. Con memoryStorage el archivo vive en RAM hasta que pasa todos los
 * controles; recién ahí se escribe. Como el tope es 5 MB y solo entra un
 * archivo por vez, y solo desde el panel, la memoria no es problema.
 */

const path = require('path');
const multer = require('multer');

const { IMAGE_RULES } = require('../utils/constants');
const { badRequest } = require('../utils/httpError');

/**
 * Filtro que corre ANTES de leer el archivo entero.
 *
 * Mira dos cosas que el navegador manda, y que por lo tanto se pueden
 * falsificar: la extensión del nombre y el Content-Type. No alcanza con esto
 * —de ahí el paso 2— pero permite rechazar rápido lo obvio sin gastar memoria
 * leyendo 5 MB de basura.
 */
function fileFilter(req, file, cb) {
  const extension = path.extname(file.originalname || '').toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();

  if (!IMAGE_RULES.allowedExtensions.includes(extension)) {
    return cb(badRequest(
      `Ese tipo de archivo no está permitido. Solo se aceptan ${IMAGE_RULES.allowedExtensions.join(', ')}.`,
      { code: 'INVALID_FILE_EXTENSION', details: { image: `Extensión recibida: "${extension || 'ninguna'}".` } }
    ));
  }

  if (!IMAGE_RULES.allowedMimes.includes(mime)) {
    return cb(badRequest(
      'El archivo no parece una imagen JPG, PNG o WEBP.',
      { code: 'INVALID_FILE_TYPE', details: { image: `Tipo recibido: "${mime || 'desconocido'}".` } }
    ));
  }

  // La extensión tiene que corresponderse con el tipo declarado: un archivo
  // que dice ser PNG pero se llama .jpg es sospechoso.
  const tipo = IMAGE_RULES.types.find((t) => t.mime === mime);
  if (!tipo.extensions.includes(extension)) {
    return cb(badRequest(
      `La extensión "${extension}" no corresponde a un archivo ${mime}.`,
      { code: 'EXTENSION_MISMATCH' }
    ));
  }

  return cb(null, true);
}

const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: {
    fileSize: IMAGE_RULES.maxBytes,
    files: 1,          // un solo archivo por pedido
    fields: 5,         // campos de texto que pueden venir al lado
    parts: 10
  }
});

/** Middleware listo para usar: espera un campo de formulario llamado "image". */
const singleImage = upload.single('image');

/**
 * Traduce los errores de multer al formato JSON del proyecto.
 *
 * Sin esto, pasarse de 5 MB devolvería un error 500 con un mensaje en inglés
 * que no le dice nada a nadie.
 */
function handleUploadErrors(err, req, res, next) {
  if (!(err instanceof multer.MulterError)) return next(err);

  const mensajes = {
    LIMIT_FILE_SIZE: `La imagen supera el máximo de ${IMAGE_RULES.maxMb} MB.`,
    LIMIT_FILE_COUNT: 'Se puede subir una sola imagen por vez.',
    LIMIT_UNEXPECTED_FILE: 'El campo del archivo tiene que llamarse "image".',
    LIMIT_PART_COUNT: 'El formulario tiene demasiadas partes.',
    LIMIT_FIELD_COUNT: 'El formulario tiene demasiados campos.'
  };

  return next(badRequest(
    mensajes[err.code] || 'No pudimos procesar el archivo enviado.',
    { code: err.code, details: { image: mensajes[err.code] || 'Archivo inválido.' } }
  ));
}

module.exports = { singleImage, handleUploadErrors };
