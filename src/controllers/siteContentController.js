/**
 * siteContentController.js — la lectura PÚBLICA del contenido del sitio.
 *
 * Un solo endpoint, de solo lectura, sin sesión. Lo llama el JavaScript de
 * todas las páginas públicas para llenar la dirección, los horarios, los
 * enlaces de redes y los textos.
 *
 * Lo que NO devuelve, a propósito:
 *   · claves despublicadas (is_published = 0),
 *   · claves con el valor vacío,
 *   · cualquier metadata interna: ids, fechas de modificación, si el dato
 *     está confirmado, en qué grupo del panel va.
 *
 * Todo eso vive en /api/admin/site-content, detrás del inicio de sesión.
 */

const siteContentService = require('../services/siteContentService');

/** GET /api/site-content */
async function getPublicContent(req, res) {
  const data = await siteContentService.getPublicContent();

  // Cache con revalidación, no cache a tiempo fijo.
  //
  // La primera versión de esto usaba max-age=60. Funcionaba, pero tenía un
  // efecto feo: alguien guardaba un cambio en el panel, abría el sitio y
  // seguía viendo el texto viejo hasta un minuto después. Muy fácil de
  // confundir con "no se guardó".
  //
  // Con no-cache el navegador igual guarda la respuesta, pero antes de usarla
  // pregunta si cambió. Express manda un ETag, así que si no cambió nada la
  // respuesta es un 304 sin cuerpo: casi el mismo ahorro, y el contenido
  // siempre al día.
  res.setHeader('Cache-Control', 'no-cache');

  res.json({
    ok: true,
    data,
    meta: { count: Object.keys(data).length }
  });
}

module.exports = { getPublicContent };
