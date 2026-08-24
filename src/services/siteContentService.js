/**
 * siteContentService.js — todo lo que toca la tabla "site_content".
 *
 * La tabla guarda pares clave/valor: una fila por cada texto editable del
 * sitio (la dirección, los horarios, el mensaje de la portada...). Así el
 * centro cultural puede cambiar esa información desde el panel sin que nadie
 * tenga que abrir un archivo HTML.
 *
 * Hay DOS lecturas distintas y la diferencia importa:
 *
 *   getPublicContent()  -> lo que ve cualquiera. Solo claves publicadas y con
 *                          valor, y devuelve nada más que { clave: valor }.
 *   getAllForAdmin()    -> lo que ve el panel. Incluye los campos vacíos, los
 *                          despublicados y toda la metadata (tipo, ayuda,
 *                          grupo, si el dato está confirmado).
 */

const db = require('../../database/database');
const { notFound } = require('../utils/httpError');

// Nombre lindo de cada sección del panel, y en qué orden van.
const GROUPS = [
  { key: 'identidad', label: 'Identidad y portada', order: 1 },
  { key: 'textos', label: 'Textos del sitio', order: 2 },
  { key: 'contacto', label: 'Contacto', order: 3 },
  { key: 'redes', label: 'Redes sociales', order: 4 },
  { key: 'ubicacion', label: 'Ubicación y mapa', order: 5 },
  { key: 'general', label: 'Otros', order: 9 }
];

const COLUMNS = `
  content_key, value, label, type, is_confirmed, is_published,
  group_name, help, sort_order, updated_at
`;

/* -------------------------------------------------------------------------
   Lectura pública
   ------------------------------------------------------------------------- */

/**
 * Devuelve un objeto simple { clave: valor } con lo que se muestra en el sitio.
 *
 * Se filtran dos cosas:
 *   · is_published = 0  -> el administrador lo escribió pero no quiere
 *     mostrarlo todavía.
 *   · valor vacío       -> no tiene sentido mandar claves sin contenido; el
 *     frontend ya tiene su propio texto de respaldo escrito en el HTML.
 *
 * No sale NADA más: ni ids, ni fechas de modificación, ni si el dato está
 * confirmado. Todo eso es información interna del panel.
 */
async function getPublicContent() {
  const filas = await db.all(
    `SELECT content_key, value FROM site_content
      WHERE is_published = 1 AND trim(value) != ''
      ORDER BY group_name, sort_order`
  );

  const contenido = {};
  filas.forEach((f) => { contenido[f.content_key] = f.value; });
  return contenido;
}

/* -------------------------------------------------------------------------
   Lectura del panel
   ------------------------------------------------------------------------- */

function mapItem(row) {
  return {
    key: row.content_key,
    value: row.value,
    label: row.label,
    type: row.type,
    help: row.help || '',
    group: row.group_name,
    isConfirmed: row.is_confirmed === 1,
    isPublished: row.is_published === 1,
    sortOrder: row.sort_order,
    updatedAt: row.updated_at
  };
}

/** Todo el contenido, ordenado y agrupado en secciones para el panel. */
async function getAllForAdmin() {
  const filas = await db.all(
    `SELECT ${COLUMNS} FROM site_content ORDER BY group_name, sort_order, id`
  );

  const items = filas.map(mapItem);

  // Se arman los grupos en el orden definido arriba; los que no estén en la
  // lista van al final, para que una clave nueva nunca quede invisible.
  const porGrupo = new Map();
  items.forEach((item) => {
    if (!porGrupo.has(item.group)) porGrupo.set(item.group, []);
    porGrupo.get(item.group).push(item);
  });

  const grupos = [...porGrupo.entries()]
    .map(([key, lista]) => {
      const conocido = GROUPS.find((g) => g.key === key);
      return {
        key,
        label: conocido ? conocido.label : key,
        order: conocido ? conocido.order : 99,
        items: lista
      };
    })
    .sort((a, b) => a.order - b.order);

  return { groups: grupos, items, total: items.length };
}

/** Una sola clave, con toda su metadata. null si no existe. */
async function getByKey(key) {
  const row = await db.get(
    `SELECT ${COLUMNS} FROM site_content WHERE content_key = ?`, [key]
  );
  return row ? mapItem(row) : null;
}

/** Las claves que existen hoy. Lo usa el validador para rechazar inventadas. */
async function listKeys() {
  const filas = await db.all('SELECT content_key, type FROM site_content');
  return filas.map((f) => ({ key: f.content_key, type: f.type }));
}

/* -------------------------------------------------------------------------
   Escritura
   ------------------------------------------------------------------------- */

/**
 * Actualiza una clave.
 *
 * Fijate que solo se pueden tocar dos columnas: `value` e `is_published`. La
 * etiqueta, el tipo y el grupo los define el código en seed.js, no el
 * formulario: si el panel pudiera cambiar el tipo, alguien podría convertir un
 * campo "url" en "text" y saltearse la validación de direcciones.
 *
 * No existe forma de CREAR claves nuevas desde la API. Solo se modifican las
 * que ya están en la tabla.
 */
async function updateOne(key, { value, isPublished }) {
  const actual = await db.get('SELECT content_key FROM site_content WHERE content_key = ?', [key]);
  if (!actual) {
    throw notFound(`No existe el contenido "${key}".`, { code: 'CONTENT_KEY_NOT_FOUND' });
  }

  const sets = [];
  const valores = [];

  if (value !== undefined) { sets.push('value = ?'); valores.push(value); }
  if (isPublished !== undefined) { sets.push('is_published = ?'); valores.push(isPublished ? 1 : 0); }

  if (!sets.length) return getByKey(key);

  // updated_at se toca a mano porque site_content no tiene trigger propio.
  sets.push("updated_at = datetime('now', 'localtime')");
  valores.push(key);

  await db.run(`UPDATE site_content SET ${sets.join(', ')} WHERE content_key = ?`, valores);
  return getByKey(key);
}

/**
 * Actualiza varias claves de una sola vez (el botón "Guardar todo").
 *
 * Va dentro de una transacción: si una sola falla, no se guarda ninguna. Es
 * lo que evita quedarse con media pantalla guardada y media no, sin saber
 * cuál es cuál.
 */
async function updateMany(cambios) {
  return db.withTransaction(async () => {
    const actualizadas = [];

    for (const { key, value, isPublished } of cambios) {
      const existe = await db.get(
        'SELECT content_key FROM site_content WHERE content_key = ?', [key]
      );
      if (!existe) {
        throw notFound(`No existe el contenido "${key}".`, { code: 'CONTENT_KEY_NOT_FOUND' });
      }

      await db.run(
        `UPDATE site_content
            SET value = ?, is_published = ?, updated_at = datetime('now', 'localtime')
          WHERE content_key = ?`,
        [value, isPublished ? 1 : 0, key]
      );
      actualizadas.push(key);
    }

    return actualizadas;
  });
}

module.exports = {
  getPublicContent,
  getAllForAdmin,
  getByKey,
  listKeys,
  updateOne,
  updateMany,
  GROUPS
};
