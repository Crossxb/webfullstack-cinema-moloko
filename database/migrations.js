/**
 * migrations.js — pone al día una base que se creó con un esquema anterior.
 *
 * ¿Por qué hace falta esto?
 *
 * schema.sql usa "CREATE TABLE IF NOT EXISTS". Eso crea las tablas la primera
 * vez, pero NO modifica una tabla que ya existe. Si en la Etapa 2 ya corriste
 * el proyecto, tu archivo observatorio.db tiene la tabla "reservations" vieja
 * (con las columnas people y reservation_code). Este archivo la actualiza a la
 * nueva forma sin que pierdas nada de lo que tengas cargado.
 *
 * Todo lo de acá es idempotente: se puede correr mil veces y el resultado es
 * el mismo. Por eso se ejecuta solo, en cada arranque del servidor.
 */

const db = require('./database');

/** Devuelve la lista de nombres de columna de una tabla. */
async function getColumns(table) {
  // PRAGMA no acepta parámetros (?), así que el nombre de la tabla se
  // interpola. Es seguro porque nunca viene del usuario: son constantes
  // escritas acá abajo, jamás datos de un formulario.
  const rows = await db.all(`PRAGMA table_info(${table})`);
  return rows.map((r) => r.name);
}

/** Migración 1: adaptar "reservations" a lo que necesita la Etapa 3. */
async function migrateReservations(log) {
  const columns = await getColumns('reservations');
  if (!columns.length) return; // la tabla todavía no existe: la crea schema.sql

  // people -> quantity
  if (columns.includes('people') && !columns.includes('quantity')) {
    await db.exec('ALTER TABLE reservations RENAME COLUMN people TO quantity');
    log('reservations: columna "people" renombrada a "quantity"');
  }

  // reservation_code -> public_code
  if (columns.includes('reservation_code') && !columns.includes('public_code')) {
    await db.exec('ALTER TABLE reservations RENAME COLUMN reservation_code TO public_code');
    log('reservations: columna "reservation_code" renombrada a "public_code"');
  }

  // Volvemos a leer, porque los renombres cambiaron la lista.
  const after = await getColumns('reservations');

  // SQLite no deja agregar una columna con NOT NULL sin valor por defecto ni
  // con UNIQUE. Por eso se agregan simples y la unicidad se garantiza después
  // con un índice único, que sí se puede crear sobre una tabla existente.
  if (!after.includes('public_code')) {
    await db.exec('ALTER TABLE reservations ADD COLUMN public_code TEXT');
    log('reservations: columna "public_code" agregada');
  }

  if (!after.includes('idempotency_key')) {
    await db.exec('ALTER TABLE reservations ADD COLUMN idempotency_key TEXT');
    log('reservations: columna "idempotency_key" agregada');
  }

  // En SQLite un índice UNIQUE admite varios NULL, que es justo lo que
  // queremos: idempotency_key es opcional.
  await db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS ux_reservations_public_code
      ON reservations (public_code);
    CREATE UNIQUE INDEX IF NOT EXISTS ux_reservations_idempotency_key
      ON reservations (idempotency_key);
  `);
}

/** Migración 2: columnas nuevas de "site_content" para la Etapa 6. */
async function migrateSiteContent(log) {
  const columns = await getColumns('site_content');
  if (!columns.length) return; // la tabla todavía no existe: la crea schema.sql

  // Las tres se agregan con un valor por defecto constante, que es lo único
  // que SQLite acepta al sumar una columna NOT NULL a una tabla con datos.
  // Los registros que ya estaban quedan publicados y en el grupo "general";
  // el seed les pone el grupo real después, sin pisar sus valores.
  const nuevas = [
    ['is_published', "INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1))"],
    ['group_name', "TEXT NOT NULL DEFAULT 'general'"],
    ['help', "TEXT NOT NULL DEFAULT ''"]
  ];

  for (const [nombre, definicion] of nuevas) {
    if (columns.includes(nombre)) continue;
    await db.exec(`ALTER TABLE site_content ADD COLUMN ${nombre} ${definicion}`);
    log(`site_content: columna "${nombre}" agregada`);
  }

  await db.exec(
    'CREATE INDEX IF NOT EXISTS idx_site_content_group ON site_content (group_name, sort_order);'
  );
}

/**
 * Corre todas las migraciones pendientes.
 * @param {object} [options]
 * @param {boolean} [options.silent] no imprimir nada en consola
 */
async function runMigrations({ silent = false } = {}) {
  const mensajes = [];
  const log = (texto) => mensajes.push(texto);

  await migrateReservations(log);
  await migrateSiteContent(log);

  if (!silent && mensajes.length) {
    console.log('  Migraciones aplicadas:');
    mensajes.forEach((m) => console.log(`    · ${m}`));
  }

  return mensajes;
}

module.exports = { runMigrations };
