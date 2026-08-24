/**
 * imageService.js — guardar, reemplazar y borrar las imágenes de los eventos.
 *
 * Acá vive la barrera de seguridad que no se puede engañar: la comprobación
 * de los primeros bytes del archivo.
 *
 * ¿Por qué hace falta?
 *
 * Un atacante controla dos cosas: cómo se llama el archivo y qué Content-Type
 * declara el navegador. Renombrar "virus.exe" a "foto.jpg" y decir que es
 * image/jpeg toma dos segundos. Lo que NO puede falsificar sin dejar de ser
 * un archivo ejecutable es el contenido: todo JPEG real empieza con los bytes
 * FF D8 FF, todo PNG con 89 50 4E 47... Eso se llama "número mágico" y es lo
 * único que dice la verdad sobre qué es un archivo.
 *
 * Además:
 *   · El nombre del archivo lo inventa el servidor. El que mandó la persona
 *     NUNCA se usa, ni siquiera "limpiado". Así no hay forma de meter "../"
 *     ni caracteres raros en la ruta.
 *   · Se escribe con la bandera 'wx', que falla si el archivo ya existe: es
 *     imposible pisar una imagen de otro evento.
 *   · Antes de borrar cualquier archivo se comprueba que esté realmente
 *     adentro de uploads/, no vaya a ser que una ruta guardada en la base
 *     apunte a otro lado.
 */

const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const config = require('../utils/config');
const { IMAGE_RULES } = require('../utils/constants');
const { badRequest } = require('../utils/httpError');

const UPLOADS_DIR = path.resolve(config.paths.uploads);
const PUBLIC_PREFIX = '/uploads/';

/* -------------------------------------------------------------------------
   Detección real del tipo de archivo
   ------------------------------------------------------------------------- */

/** ¿El buffer empieza con esta secuencia de bytes? */
function startsWith(buffer, firma, desde = 0) {
  if (buffer.length < desde + firma.length) return false;
  return firma.every((byte, i) => buffer[desde + i] === byte);
}

/**
 * Mira los primeros bytes y decide qué es el archivo DE VERDAD.
 * Devuelve el tipo encontrado, o null si no es ninguna de las tres imágenes.
 */
function detectImageType(buffer) {
  for (const tipo of IMAGE_RULES.types) {
    if (!startsWith(buffer, tipo.signature)) continue;

    // WEBP necesita dos comprobaciones: "RIFF" al principio y "WEBP" en el
    // byte 8. Sin la segunda, cualquier archivo RIFF (un .wav, por ejemplo)
    // pasaría por WEBP.
    if (tipo.signatureAt8 && !startsWith(buffer, tipo.signatureAt8, 8)) continue;

    return tipo;
  }
  return null;
}

/* -------------------------------------------------------------------------
   Rutas seguras
   ------------------------------------------------------------------------- */

/** ¿Esta ruta pública corresponde a un archivo subido por el panel? */
function isUploadPath(rutaPublica) {
  return typeof rutaPublica === 'string' && rutaPublica.startsWith(PUBLIC_PREFIX);
}

/**
 * Convierte una ruta pública (/uploads/foto.jpg) en la ruta real del disco,
 * comprobando que no se escape de la carpeta uploads/.
 *
 * Devuelve null si la ruta no es de uploads o si intenta salirse. Ese "salirse"
 * es el ataque llamado path traversal: mandar algo como
 * /uploads/../../../../etc/passwd para leer o borrar archivos del sistema.
 */
function resolveUploadPath(rutaPublica) {
  if (!isUploadPath(rutaPublica)) return null;

  const nombre = rutaPublica.slice(PUBLIC_PREFIX.length);
  if (!nombre || nombre.includes('\0')) return null;

  const completa = path.resolve(UPLOADS_DIR, nombre);

  // La comprobación clave: después de resolver "..", ¿sigue estando adentro?
  if (completa !== UPLOADS_DIR && !completa.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }

  return completa;
}

/* -------------------------------------------------------------------------
   Guardar
   ------------------------------------------------------------------------- */

/**
 * Inventa un nombre de archivo.
 *
 * Formato: ev-12-a3f9c1d02b7e.jpg
 *   · "ev-12" para reconocer a qué evento pertenece al mirar la carpeta.
 *   · 12 caracteres al azar (48 bits) para que no se pueda adivinar ni repetir.
 *   · La extensión sale del tipo DETECTADO, no del nombre que mandó la persona.
 *
 * Nada de esto viene del usuario, así que no hay nada que "limpiar".
 */
function buildFileName(eventId, tipo) {
  const azar = crypto.randomBytes(6).toString('hex');
  return `ev-${eventId}-${azar}${tipo.canonicalExtension}`;
}

/** Se asegura de que exista la carpeta uploads/. */
async function ensureUploadsDir() {
  await fsp.mkdir(UPLOADS_DIR, { recursive: true });
}

/**
 * Valida el archivo recibido y lo escribe en disco.
 *
 * @param {number} eventId
 * @param {{buffer: Buffer, mimetype: string, originalname: string, size: number}} file
 * @returns {Promise<{fileName, publicPath, size, mimeType}>}
 */
async function saveEventImage(eventId, file) {
  if (!file || !file.buffer) {
    throw badRequest('No llegó ningún archivo. Elegí una imagen.', {
      code: 'NO_FILE', details: { image: 'Falta el archivo.' }
    });
  }

  const buffer = file.buffer;

  // Archivo vacío o absurdamente chico: no es una imagen.
  if (buffer.length < IMAGE_RULES.minBytes) {
    throw badRequest('El archivo está vacío o dañado.', {
      code: 'EMPTY_FILE', details: { image: `Pesa ${buffer.length} bytes.` }
    });
  }

  // multer ya cortó por tamaño, pero lo comprobamos igual: nunca está de más.
  if (buffer.length > IMAGE_RULES.maxBytes) {
    throw badRequest(`La imagen supera el máximo de ${IMAGE_RULES.maxMb} MB.`, {
      code: 'FILE_TOO_LARGE'
    });
  }

  // LA comprobación que importa: qué es el archivo realmente.
  const tipo = detectImageType(buffer);

  if (!tipo) {
    throw badRequest(
      'El contenido del archivo no es una imagen JPG, PNG ni WEBP, por más que la extensión lo diga.',
      { code: 'CONTENT_NOT_IMAGE', details: { image: 'El archivo no pasó la comprobación de contenido.' } }
    );
  }

  // Y que además coincida con lo que decía traer. Un PNG renombrado a .jpg
  // funcionaría igual, pero que no coincidan es señal de que algo se está
  // intentando disfrazar.
  if (tipo.mime !== String(file.mimetype).toLowerCase()) {
    throw badRequest(
      `El archivo dice ser ${file.mimetype} pero por dentro es ${tipo.mime}.`,
      { code: 'CONTENT_TYPE_MISMATCH' }
    );
  }

  await ensureUploadsDir();

  // 'wx' = crear y fallar si ya existe. Con 48 bits de azar chocar es
  // prácticamente imposible, pero si pasara preferimos reintentar antes que
  // pisar la imagen de otro evento.
  let ultimoError = null;
  for (let intento = 0; intento < 5; intento += 1) {
    const fileName = buildFileName(eventId, tipo);
    const destino = path.join(UPLOADS_DIR, fileName);

    // Comprobación final de contención. El nombre lo generamos nosotros, así
    // que no debería fallar nunca; está por si alguien toca buildFileName.
    if (!destino.startsWith(UPLOADS_DIR + path.sep)) {
      throw new Error('Ruta de destino fuera de la carpeta uploads.');
    }

    try {
      await fsp.writeFile(destino, buffer, { flag: 'wx', mode: 0o644 });
      return {
        fileName,
        publicPath: `${PUBLIC_PREFIX}${fileName}`,
        size: buffer.length,
        mimeType: tipo.mime
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      ultimoError = error;
    }
  }

  throw ultimoError || new Error('No se pudo guardar la imagen.');
}

/* -------------------------------------------------------------------------
   Borrar
   ------------------------------------------------------------------------- */

/**
 * Borra un archivo de uploads/, si la ruta es válida y el archivo existe.
 *
 * Nunca lanza error: que quede un archivo de más es una molestia menor
 * comparada con romper la operación que lo pidió. Si falla, queda registrado
 * en consola.
 *
 * @returns {Promise<boolean>} true si se borró
 */
async function deleteImageFile(rutaPublica) {
  const completa = resolveUploadPath(rutaPublica);

  if (!completa) {
    // O no era de uploads (por ejemplo /assets/foto.jpg, que es del proyecto
    // y no se toca), o intentaba salirse de la carpeta.
    return false;
  }

  try {
    await fsp.unlink(completa);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;   // ya no estaba
    console.error('[imagen] no se pudo borrar', rutaPublica, ':', error.message);
    return false;
  }
}

/** ¿El archivo de esa ruta pública existe en el disco? */
function imageFileExists(rutaPublica) {
  const completa = resolveUploadPath(rutaPublica);
  return Boolean(completa) && fs.existsSync(completa);
}

/** Lista los archivos que hay en uploads/. Se usa en las pruebas y el mantenimiento. */
async function listUploadedFiles() {
  await ensureUploadsDir();
  const archivos = await fsp.readdir(UPLOADS_DIR);
  return archivos.filter((f) => f !== '.gitkeep');
}

/* -------------------------------------------------------------------------
   Presentación
   ------------------------------------------------------------------------- */

/** 184320 -> "180 KB". Para mostrarle a la persona, no para calcular. */
function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

module.exports = {
  saveEventImage,
  deleteImageFile,
  imageFileExists,
  listUploadedFiles,
  detectImageType,
  isUploadPath,
  resolveUploadPath,
  formatBytes,
  UPLOADS_DIR
};
