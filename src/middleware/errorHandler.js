/**
 * Manejo centralizado de errores.
 *
 * notFound  -> se ejecuta cuando ninguna ruta anterior respondió.
 * errorHandler -> se ejecuta cuando algo lanzó un error.
 *
 * Ambos distinguen entre pedidos a la API (responden JSON) y pedidos del
 * navegador a una página (responden HTML), para que el usuario nunca vea
 * un volcado técnico feo en pantalla.
 */

const path = require('path');
const config = require('../utils/config');

function wantsJson(req) {
  return req.originalUrl.startsWith('/api') || req.accepts(['html', 'json']) === 'json';
}

function notFound(req, res, next) {
  if (wantsJson(req)) {
    return res.status(404).json({
      ok: false,
      error: 'No encontramos lo que buscabas.',
      code: 'NOT_FOUND'
    });
  }

  return res.status(404).sendFile(path.join(config.paths.public, '404.html'), (err) => {
    if (err) next(err);
  });
}

// eslint-disable-next-line no-unused-vars -- Express detecta el middleware de
// error justamente por tener 4 parámetros, así que "next" no se puede quitar.
function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;

  // Los errores 500 se registran en consola; los 4xx son errores esperables
  // del usuario y no ensucian el log.
  if (status >= 500) {
    console.error('[ERROR]', req.method, req.originalUrl, '\n', err);
  }

  const message = status >= 500
    ? 'Ocurrió un error en el servidor. Probá de nuevo en unos minutos.'
    : err.message;

  if (wantsJson(req)) {
    return res.status(status).json({
      ok: false,
      error: message,
      code: err.code || 'ERROR',
      // "details" trae el error de cada campo del formulario, para que el
      // frontend pueda marcarlos uno por uno. Solo se manda en errores 4xx:
      // en un 500 no hay nada útil que contarle a la persona.
      ...(err.details && status < 500 ? { details: err.details } : {}),
      // Los detalles técnicos solo se exponen en desarrollo.
      ...(config.isProduction ? {} : { stack: err.stack })
    });
  }

  return res.status(status).type('html').send(
    `<!doctype html><html lang="es"><meta charset="utf-8">
     <title>Error ${status}</title>
     <body style="background:#0e0c12;color:#f4efe9;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center">
       <div><h1 style="font-size:3rem;margin:0">${status}</h1>
       <p style="color:#a79fb0">${message}</p>
       <a href="/" style="color:#f0a92b">Volver al inicio</a></div>
     </body></html>`
  );
}

module.exports = { notFound, errorHandler };
