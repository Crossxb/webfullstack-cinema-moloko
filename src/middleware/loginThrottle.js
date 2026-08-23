/**
 * loginThrottle.js — freno contra ataques de fuerza bruta en el login.
 *
 * Un ataque de fuerza bruta es simplemente probar contraseñas hasta acertar.
 * Una computadora puede probar miles por segundo, así que la defensa no es una
 * contraseña más larga: es que el servidor deje de contestar.
 *
 * Tres capas:
 *   1. bcrypt con costo 12: cada intento cuesta ~200 ms de CPU, no microsegundos.
 *   2. Este freno: después de N fallos, la puerta se cierra por un rato.
 *   3. Mensajes iguales para "correo inexistente" y "contraseña mala", así el
 *      atacante no puede ni averiguar qué correos existen.
 *
 * Se cuenta por dos vías al mismo tiempo:
 *   · por IP    -> frena a quien prueba muchos correos distintos,
 *   · por correo-> frena a quien ataca una cuenta desde muchas IP.
 *
 * El conteo vive en memoria: se borra al reiniciar el servidor. Para un centro
 * cultural con un solo servidor alcanza. Si algún día hay varias copias de la
 * app, esto habría que llevarlo a la base o a Redis.
 */

const MAX_ATTEMPTS = 5;              // fallos permitidos antes de bloquear
const WINDOW_MS = 15 * 60 * 1000;    // ventana en la que se cuentan los fallos
const BLOCK_MS = 15 * 60 * 1000;     // cuánto dura el bloqueo

const buckets = new Map(); // clave -> { fails, firstFailAt, blockedUntil }

// Limpieza periódica para que el Map no crezca sin control.
const cleaner = setInterval(() => {
  const ahora = Date.now();
  for (const [clave, dato] of buckets) {
    const vencido = (dato.blockedUntil || 0) <= ahora
      && (ahora - dato.firstFailAt) > WINDOW_MS;
    if (vencido) buckets.delete(clave);
  }
}, WINDOW_MS);
if (cleaner.unref) cleaner.unref();

function keysFor(req) {
  const ip = req.ip || req.socket.remoteAddress || 'ip-desconocida';
  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  const claves = [`ip:${ip}`];
  if (email) claves.push(`email:${email}`);
  return claves;
}

/** Segundos que faltan para que se levante el bloqueo, o 0 si no hay bloqueo. */
function blockedSeconds(claves) {
  const ahora = Date.now();
  let restante = 0;

  for (const clave of claves) {
    const dato = buckets.get(clave);
    if (dato && dato.blockedUntil && dato.blockedUntil > ahora) {
      restante = Math.max(restante, Math.ceil((dato.blockedUntil - ahora) / 1000));
    }
  }

  return restante;
}

/** Middleware: corta el pedido si la combinación está bloqueada. */
function guard(req, res, next) {
  const segundos = blockedSeconds(keysFor(req));

  if (segundos > 0) {
    const minutos = Math.max(1, Math.ceil(segundos / 60));
    res.setHeader('Retry-After', String(segundos));
    return res.status(429).json({
      ok: false,
      code: 'TOO_MANY_LOGIN_ATTEMPTS',
      error: `Demasiados intentos fallidos. Volvé a probar en ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`
    });
  }

  return next();
}

/** Registra un intento fallido. Devuelve cuántos quedan antes del bloqueo. */
function registerFailure(req) {
  const ahora = Date.now();
  let restantes = MAX_ATTEMPTS;

  for (const clave of keysFor(req)) {
    let dato = buckets.get(clave);

    // Si el último fallo fue hace mucho, empezamos a contar de nuevo.
    if (!dato || (ahora - dato.firstFailAt) > WINDOW_MS) {
      dato = { fails: 0, firstFailAt: ahora, blockedUntil: 0 };
    }

    dato.fails += 1;
    if (dato.fails >= MAX_ATTEMPTS) dato.blockedUntil = ahora + BLOCK_MS;

    buckets.set(clave, dato);
    restantes = Math.min(restantes, Math.max(MAX_ATTEMPTS - dato.fails, 0));
  }

  return restantes;
}

/** Borra el conteo. Se llama cuando alguien entra bien. */
function registerSuccess(req) {
  for (const clave of keysFor(req)) buckets.delete(clave);
}

/** Solo para las pruebas: vacía todos los contadores. */
function reset() {
  buckets.clear();
}

module.exports = {
  guard,
  registerFailure,
  registerSuccess,
  reset,
  MAX_ATTEMPTS
};
