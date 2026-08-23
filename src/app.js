/**
 * Configuración de la aplicación Express.
 *
 * Acá se arma la "cadena de montaje" por la que pasa cada pedido:
 *   1. Middlewares generales (leer JSON, seguridad básica, logs).
 *   2. Archivos estáticos (HTML, CSS, JS, imágenes).
 *   3. Rutas de la API.
 *   4. Manejo de 404 y errores.
 *
 * El orden importa: Express prueba cada capa de arriba hacia abajo.
 */

const express = require('express');
const path = require('path');

const config = require('./utils/config');
const apiRoutes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

// Express agrega por defecto una cabecera que revela la tecnología usada.
// Quitarla es una medida mínima de seguridad por oscuridad.
app.disable('x-powered-by');

// Permite leer cuerpos JSON y formularios enviados desde el frontend.
// El límite evita que alguien mande un cuerpo enorme para tumbar el server.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Log simple de cada pedido, solo en desarrollo.
if (!config.isProduction) {
  app.use((req, res, next) => {
    const inicio = Date.now();
    res.on('finish', () => {
      console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - inicio}ms)`);
    });
    next();
  });
}

// Archivos estáticos del sitio público y del panel.
// extensions: ['html'] hace que /eventos funcione igual que /eventos.html.
app.use(express.static(config.paths.public, {
  extensions: ['html'],
  maxAge: config.isProduction ? '1h' : 0
}));

// Imágenes subidas desde el panel de administración (se usa desde la Etapa 5).
app.use('/uploads', express.static(config.paths.uploads, { maxAge: '7d' }));

// Rutas de la API (todo lo que cuelga de /api).
app.use('/api', apiRoutes);

// Si llegamos hasta acá, nadie respondió: es un 404.
app.use(notFound);

// Última red de contención para cualquier error.
app.use(errorHandler);

module.exports = app;
