/**
 * adminService.js — todo lo que toca la tabla "admins".
 *
 * Regla de oro: de este archivo NUNCA sale un password_hash. Las funciones
 * públicas devuelven el administrador ya "limpio" (toPublicAdmin). La única
 * que ve el hash es verifyCredentials, y lo usa puertas adentro.
 */

const bcrypt = require('bcryptjs');

const db = require('../../database/database');
const config = require('../utils/config');

/**
 * Hash falso pero válido, usado cuando el correo no existe.
 *
 * Sin esto, un login con correo inexistente respondería al instante y uno con
 * correo real tardaría los ~200 ms de bcrypt. Midiendo ese tiempo se podría
 * averiguar qué correos están registrados. Comparando siempre contra algo,
 * los dos casos tardan lo mismo.
 */
// Es el hash de una cadena aleatoria que nadie conoce: ninguna contraseña
// puede coincidir con él.
const DUMMY_HASH = '$2b$12$RdZHafy.upU1Fo1lB40GjeEz4APwSaFDLxdf4ax973qLqICrLuE6e';

/** Quita el hash y cualquier dato que no haga falta afuera. */
function toPublicAdmin(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    lastLoginAt: row.last_login_at || null
  };
}

/** Busca por correo, en minúsculas. Devuelve la fila cruda (con el hash). */
function findRowByEmail(email) {
  return db.get(
    'SELECT * FROM admins WHERE lower(email) = lower(?)',
    [String(email || '').trim()]
  );
}

/** Busca por id y devuelve la versión pública (sin hash). */
async function getById(id) {
  const row = await db.get(
    'SELECT id, name, email, role, is_active, last_login_at FROM admins WHERE id = ?',
    [id]
  );
  if (!row || row.is_active !== 1) return null;
  return toPublicAdmin(row);
}

/**
 * Comprueba correo y contraseña.
 *
 * Devuelve el administrador si todo está bien, o null si no. A propósito NO
 * distingue entre "ese correo no existe" y "la contraseña está mal": contarlo
 * le regalaría a un atacante la lista de correos válidos.
 */
async function verifyCredentials(email, password) {
  const row = await findRowByEmail(email);

  // Siempre se ejecuta bcrypt.compare, exista o no el usuario (ver DUMMY_HASH).
  const hash = row ? row.password_hash : DUMMY_HASH;
  const coincide = await bcrypt.compare(String(password || ''), hash);

  if (!row || !coincide) return null;
  if (row.is_active !== 1) return null;

  return toPublicAdmin(row);
}

/** Deja constancia del último ingreso. */
function markLogin(id) {
  return db.run(
    "UPDATE admins SET last_login_at = datetime('now', 'localtime') WHERE id = ?",
    [id]
  );
}

/** Cuántos administradores activos hay. */
async function countActive() {
  const fila = await db.get('SELECT COUNT(*) AS total FROM admins WHERE is_active = 1');
  return fila.total;
}

/**
 * Crea un administrador.
 *
 * OJO: no existe ninguna ruta HTTP que llame a esta función. Se usa solamente
 * desde scripts/create-admin.js, que se corre a mano en la terminal del
 * servidor. Si mañana hiciera falta crear usuarios desde el panel, esa ruta
 * tendría que estar detrás del inicio de sesión y pedir rol 'admin'.
 */
async function createAdmin({ name, email, password, role = 'admin' }) {
  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);

  const resultado = await db.run(
    `INSERT INTO admins (name, email, password_hash, role)
     VALUES (?, ?, ?, ?)`,
    [name.trim(), email.trim().toLowerCase(), passwordHash, role]
  );

  return getById(resultado.lastID);
}

/** Cambia la contraseña de un administrador existente. */
async function updatePassword(id, password) {
  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  const resultado = await db.run(
    'UPDATE admins SET password_hash = ? WHERE id = ?',
    [passwordHash, id]
  );
  return resultado.changes === 1;
}

/** Lista los administradores (sin hashes). Lo usa el script de terminal. */
async function listAdmins() {
  const filas = await db.all(
    'SELECT id, name, email, role, is_active, last_login_at, created_at FROM admins ORDER BY id'
  );
  return filas.map((f) => ({ ...toPublicAdmin(f), isActive: f.is_active === 1, createdAt: f.created_at }));
}

/** Desactiva un administrador sin borrarlo (queda el registro histórico). */
async function deactivate(id) {
  const resultado = await db.run('UPDATE admins SET is_active = 0 WHERE id = ?', [id]);
  return resultado.changes === 1;
}

module.exports = {
  getById,
  verifyCredentials,
  markLogin,
  countActive,
  createAdmin,
  updatePassword,
  listAdmins,
  deactivate,
  toPublicAdmin
};
