/**
 * sessionStore.js — guarda las sesiones de express-session en SQLite.
 *
 * ¿Por qué no usar lo que trae express-session de fábrica?
 *
 * Su almacén por defecto es la memoria del proceso. Eso significa:
 *   · cada reinicio del servidor cierra la sesión de todo el mundo (con
 *     npm run dev, eso pasa cada vez que guardás un archivo),
 *   · el propio paquete avisa en consola que pierde memoria con el tiempo.
 *
 * express-session permite enchufar cualquier almacén propio: alcanza con
 * heredar de Store e implementar get, set, destroy y touch. Eso hacemos acá,
 * usando la base que ya tenemos. Cero dependencias nuevas.
 *
 * IMPORTANTE: acá no se guarda ninguna contraseña. Solo queda el id de sesión,
 * el id del administrador y la fecha de vencimiento.
 */

const { Store } = require('express-session');
const db = require('../../database/database');

class SqliteSessionStore extends Store {
  /**
   * @param {object} [options]
   * @param {number} [options.cleanupIntervalMs] cada cuánto borrar vencidas
   */
  constructor({ cleanupIntervalMs = 15 * 60 * 1000 } = {}) {
    super();

    // Limpieza periódica de sesiones vencidas.
    // unref() evita que este temporizador impida que el proceso termine.
    this.cleaner = setInterval(() => {
      this.clearExpired().catch((err) => {
        console.error('[sessions] no se pudieron borrar las vencidas:', err.message);
      });
    }, cleanupIntervalMs);
    if (this.cleaner.unref) this.cleaner.unref();
  }

  /** Cuándo vence una sesión, en milisegundos desde 1970. */
  static expiryOf(session, fallbackMs = 8 * 60 * 60 * 1000) {
    const cookie = session && session.cookie;
    if (cookie && cookie.expires) return new Date(cookie.expires).getTime();
    if (cookie && cookie.maxAge) return Date.now() + cookie.maxAge;
    return Date.now() + fallbackMs;
  }

  /** Lee una sesión. Si venció, la borra y responde como si no existiera. */
  get(sid, callback) {
    db.get('SELECT data, expires_at FROM sessions WHERE sid = ?', [sid])
      .then(async (row) => {
        if (!row) return callback(null, null);

        if (row.expires_at <= Date.now()) {
          await db.run('DELETE FROM sessions WHERE sid = ?', [sid]);
          return callback(null, null);
        }

        return callback(null, JSON.parse(row.data));
      })
      .catch((err) => callback(err));
  }

  /** Crea o actualiza una sesión. */
  set(sid, session, callback) {
    const data = JSON.stringify(session);
    const expiresAt = SqliteSessionStore.expiryOf(session);

    // ON CONFLICT: si el sid ya existe, actualiza en vez de fallar.
    db.run(
      `INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at`,
      [sid, data, expiresAt]
    )
      .then(() => callback(null))
      .catch((err) => callback(err));
  }

  /** Borra una sesión (esto es lo que pasa al cerrar sesión). */
  destroy(sid, callback) {
    db.run('DELETE FROM sessions WHERE sid = ?', [sid])
      .then(() => callback(null))
      .catch((err) => callback(err));
  }

  /**
   * Renueva el vencimiento sin reescribir los datos.
   * express-session la llama en cada pedido cuando rolling está activado.
   */
  touch(sid, session, callback) {
    db.run('UPDATE sessions SET expires_at = ? WHERE sid = ?', [
      SqliteSessionStore.expiryOf(session), sid
    ])
      .then(() => callback(null))
      .catch((err) => callback(err));
  }

  /** Borra todas las sesiones vencidas. */
  async clearExpired() {
    const res = await db.run('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]);
    return res.changes;
  }

  /** Cierra todas las sesiones de un administrador (por ejemplo, al borrarlo). */
  async destroyByAdminId(adminId) {
    // Los datos se guardan como JSON, así que buscamos por texto. Es una
    // consulta puntual y poco frecuente: no justifica una columna aparte.
    const filas = await db.all('SELECT sid, data FROM sessions');
    let borradas = 0;

    for (const fila of filas) {
      try {
        const datos = JSON.parse(fila.data);
        if (datos.adminId === adminId) {
          await db.run('DELETE FROM sessions WHERE sid = ?', [fila.sid]);
          borradas += 1;
        }
      } catch {
        // Fila corrupta: la sacamos, total no sirve.
        await db.run('DELETE FROM sessions WHERE sid = ?', [fila.sid]);
      }
    }

    return borradas;
  }
}

module.exports = SqliteSessionStore;
