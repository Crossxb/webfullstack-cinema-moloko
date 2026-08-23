/**
 * Conexión a SQLite y utilidades para consultarla con async/await.
 *
 * El paquete "sqlite3" trabaja con callbacks (función que se ejecuta cuando
 * termina la consulta). Eso se vuelve ilegible enseguida. Acá lo envolvemos
 * en promesas una sola vez y el resto del proyecto usa await.
 *
 * IMPORTANTE: todas las funciones reciben los valores por separado (params)
 * y NUNCA se arman consultas pegando strings. Eso es lo que evita la
 * inyección SQL: SQLite trata los params como datos, jamás como código.
 */

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3');

const config = require('../src/utils/config');

let db = null;

/* -------------------------------------------------------------------------
   Conexión
   ------------------------------------------------------------------------- */

/** Abre (o crea) el archivo de base de datos. */
function connect() {
  if (db) return Promise.resolve(db);

  // Si la carpeta database/ no existe todavía, la creamos.
  fs.mkdirSync(path.dirname(config.paths.database), { recursive: true });

  return new Promise((resolve, reject) => {
    const instance = new sqlite3.Database(config.paths.database, (err) => {
      if (err) return reject(err);
      db = instance;
      resolve(db);
    });
  });
}

/** Devuelve la conexión abierta. Falla si todavía no se llamó a initialize(). */
function getDb() {
  if (!db) throw new Error('La base de datos no está inicializada. Llamá a initialize() primero.');
  return db;
}

/* -------------------------------------------------------------------------
   Envoltorios con promesas
   ------------------------------------------------------------------------- */

/**
 * Ejecuta una consulta que NO devuelve filas (INSERT / UPDATE / DELETE).
 * @returns {Promise<{lastID:number, changes:number}>}
 */
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    // Ojo: función normal, no flecha. sqlite3 pone lastID y changes en "this",
    // y una arrow function no tiene su propio "this".
    getDb().run(sql, params, function callback(err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

/** Devuelve la primera fila, o undefined si no hay ninguna. */
function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

/** Devuelve todas las filas como array (array vacío si no hay ninguna). */
function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

/** Ejecuta varias sentencias SQL de una vez (se usa para schema.sql). */
function exec(sql) {
  return new Promise((resolve, reject) => {
    getDb().exec(sql, (err) => (err ? reject(err) : resolve()));
  });
}

/* -------------------------------------------------------------------------
   Transacciones
   ------------------------------------------------------------------------- */

// Cola de transacciones.
//
// Todo el proyecto comparte UNA sola conexión a SQLite. Como las funciones de
// arriba son asincrónicas, entre nuestro BEGIN y nuestro COMMIT el servidor
// puede empezar a atender otro pedido y ese pedido haría un segundo BEGIN
// sobre la misma conexión: SQLite responde "cannot start a transaction within
// a transaction" y las dos operaciones quedan mezcladas.
//
// Esta cadena de promesas hace que las transacciones se ejecuten una detrás de
// otra dentro del proceso. Sumado a BEGIN IMMEDIATE (que protege contra otros
// procesos), dos reservas simultáneas no pueden pisarse.
let transactionQueue = Promise.resolve();

async function runTransaction(work) {
  await run('BEGIN IMMEDIATE');
  try {
    const result = await work();
    await run('COMMIT');
    return result;
  } catch (error) {
    // Si algo falló, deshacemos todo. El rollback nunca debe tapar el error
    // original, así que lo ignoramos si a su vez falla.
    try { await run('ROLLBACK'); } catch { /* sin datos que salvar */ }
    throw error;
  }
}

/**
 * Corre varias operaciones como una sola unidad: o salen todas, o ninguna.
 * Se usa al descontar lugares de un evento y crear la reserva en el mismo
 * movimiento.
 */
function withTransaction(work) {
  const resultado = transactionQueue.then(() => runTransaction(work));

  // La cola tiene que seguir viva aunque esta transacción falle; si no, un
  // error dejaría bloqueadas todas las transacciones siguientes.
  transactionQueue = resultado.then(() => undefined, () => undefined);

  return resultado;
}

/* -------------------------------------------------------------------------
   Arranque y cierre
   ------------------------------------------------------------------------- */

/**
 * Prepara la base para ser usada:
 *   1. abre el archivo,
 *   2. activa las claves foráneas (SQLite las trae apagadas por defecto),
 *   3. actualiza tablas viejas si las hay (migrations.js),
 *   4. aplica schema.sql (que usa IF NOT EXISTS, así que es seguro repetirlo).
 *
 * El paso 3 va ANTES del 4 a propósito: schema.sql crea índices sobre columnas
 * nuevas, así que primero hay que asegurarse de que esas columnas existan.
 */
async function initialize({ silent = false } = {}) {
  await connect();

  // WAL mejora la concurrencia entre lecturas y escrituras.
  await exec('PRAGMA journal_mode = WAL;');
  await exec('PRAGMA foreign_keys = ON;');
  // Si la base está ocupada, esperamos hasta 5 segundos en vez de fallar al toque.
  await exec('PRAGMA busy_timeout = 5000;');

  // Se pide acá adentro y no arriba del archivo para evitar una dependencia
  // circular: migrations.js necesita este mismo módulo.
  const { runMigrations } = require('./migrations');
  await runMigrations({ silent });

  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await exec(schema);

  if (!silent) {
    console.log(`  Base de datos lista: ${config.paths.database}`);
  }

  return db;
}

/** Cierra la conexión (útil en scripts como seed.js). */
function close() {
  if (!db) return Promise.resolve();
  return new Promise((resolve, reject) => {
    db.close((err) => {
      if (err) return reject(err);
      db = null;
      resolve();
    });
  });
}

module.exports = {
  initialize,
  connect,
  getDb,
  run,
  get,
  all,
  exec,
  withTransaction,
  close
};
