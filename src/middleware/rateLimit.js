/**
 * rateLimit.js — límite simple de pedidos por dirección IP.
 *
 * POST /api/reservations es una ruta pública que escribe en la base. Sin
 * ningún freno, un script podría mandar miles de reservas en segundos y dejar
 * la sala "llena" de reservas falsas. Esto pone un techo razonable.
 *
 * Es un límite en memoria: se reinicia cuando reiniciás el servidor y no sirve
 * si mañana corrés varias copias de la app. Para un centro cultural con un
 * solo servidor alcanza y sobra; si algún día hace falta algo más serio,
 * existe el paquete express-rate-limit.
 */

/**
 * @param {object} options
 * @param {number} options.windowMs  Tamaño de la ventana de tiempo
 * @param {number} options.max       Cuántos pedidos se permiten en esa ventana
 * @param {string} options.message   Qué decirle a la persona si se pasa
 */
function rateLimit({ windowMs = 10 * 60 * 1000, max = 10, message } = {}) {
  // Clave: IP. Valor: { count, resetAt }
  const hits = new Map();

  // Limpieza periódica para que el Map no crezca para siempre.
  // unref() evita que este temporizador mantenga vivo el proceso al cerrar.
  const cleaner = setInterval(() => {
    const ahora = Date.now();
    for (const [ip, dato] of hits) {
      if (dato.resetAt <= ahora) hits.delete(ip);
    }
  }, windowMs);
  if (cleaner.unref) cleaner.unref();

  return function limiter(req, res, next) {
    const ip = req.ip || req.socket.remoteAddress || 'desconocida';
    const ahora = Date.now();

    let dato = hits.get(ip);
    if (!dato || dato.resetAt <= ahora) {
      dato = { count: 0, resetAt: ahora + windowMs };
      hits.set(ip, dato);
    }

    dato.count += 1;

    const restantes = Math.max(max - dato.count, 0);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(restantes));

    if (dato.count > max) {
      const segundos = Math.ceil((dato.resetAt - ahora) / 1000);
      res.setHeader('Retry-After', String(segundos));
      return res.status(429).json({
        ok: false,
        code: 'TOO_MANY_REQUESTS',
        error: message || `Demasiados intentos seguidos. Esperá ${Math.ceil(segundos / 60)} minutos y probá de nuevo.`
      });
    }

    return next();
  };
}

module.exports = rateLimit;
