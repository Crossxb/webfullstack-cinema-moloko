/**
 * adminSiteContentController.js — edición del contenido del sitio.
 *
 * Todo lo de acá está detrás de requireAuthApi (ver src/routes/adminRoutes.js),
 * así que si el pedido llegó hasta este archivo es porque hay un administrador
 * con sesión abierta.
 */

const siteContentService = require('../services/siteContentService');
const {
  parseBulkBody, parseSingleBody, parseKeyParam
} = require('../validators/siteContentValidator');
const { notFound } = require('../utils/httpError');

/**
 * GET /api/admin/site-content
 * Todo el contenido, agrupado en secciones, incluidos los campos vacíos y los
 * despublicados: el panel necesita verlos para poder completarlos.
 */
async function listContent(req, res) {
  const { groups, total } = await siteContentService.getAllForAdmin();

  const sinConfirmar = groups
    .flatMap((g) => g.items)
    .filter((i) => !i.isConfirmed && !i.value).length;

  res.json({
    ok: true,
    data: { groups },
    meta: { total, pendingCount: sinConfirmar }
  });
}

/**
 * PUT /api/admin/site-content
 * Guarda varios campos de una vez (el botón "Guardar cambios" del panel).
 *
 * Cuerpo: { items: [ { key, value, isPublished } ] }
 *
 * Es todo o nada: el servicio lo hace dentro de una transacción, así que si
 * un campo falla no se guarda ninguno. Es preferible a quedarse con la mitad
 * de la pantalla guardada sin saber cuál mitad.
 */
async function updateContent(req, res) {
  // Se piden las claves que existen de verdad para que el validador pueda
  // rechazar cualquier clave inventada. No se crean claves nuevas por API.
  const clavesConocidas = await siteContentService.listKeys();
  const cambios = parseBulkBody(req.body, clavesConocidas);

  const actualizadas = await siteContentService.updateMany(cambios);
  const { groups, total } = await siteContentService.getAllForAdmin();

  res.json({
    ok: true,
    data: { groups },
    meta: {
      total,
      updated: actualizadas.length,
      message: actualizadas.length === 1
        ? 'Se guardó 1 campo.'
        : `Se guardaron ${actualizadas.length} campos.`
    }
  });
}

/**
 * PATCH /api/admin/site-content/:key
 * Cambia un solo campo. Útil para el interruptor de publicado/oculto, que no
 * necesita mandar toda la pantalla.
 */
async function patchContent(req, res) {
  const key = parseKeyParam(req.params.key);

  const actual = await siteContentService.getByKey(key);
  if (!actual) {
    throw notFound(`No existe el contenido "${key}".`, { code: 'CONTENT_KEY_NOT_FOUND' });
  }

  const datos = parseSingleBody(key, actual.type, req.body);
  const item = await siteContentService.updateOne(key, datos);

  res.json({
    ok: true,
    data: item,
    meta: { message: `Se actualizó "${item.label}".` }
  });
}

module.exports = { listContent, updateContent, patchContent };
