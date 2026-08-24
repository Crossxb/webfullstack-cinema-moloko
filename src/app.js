/**
 * Configuración de la aplicación Express.
 *
 * Acá se arma la "cadena de montaje" por la que pasa cada pedido:
 *   1. Middlewares generales (leer JSON, seguridad básica, logs).
 *   2. Sesiones (solo en /api y /admin, que son las únicas que las necesitan).
 *   3. Puerta del panel: /admin/*.html exige sesión, salvo el login.
 *   4. Archivos estáticos (HTML, CSS, JS, imágenes).
 *   5. Rutas de la API.
 *   6. Manejo de 404 y errores.
 *
 * El orden importa: Express prueba cada capa de arriba hacia abajo. Que el
 * paso 3 esté ANTES del 4 es lo que impide que express.static entregue una
 * página del panel sin pedir sesión.
 */

const express = require('express');
const session = require('express-session');

const config = require('./utils/config');
const apiRoutes = require('./routes');
const SqliteSessionStore = require('./services/sessionStore');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const {
  requireAuthPage, redirectIfAuthenticated, sendAdminPage
} = require('./middleware/requireAuth');

const app = express();

// Express agrega por defecto una cabecera que revela la tecnología usada.
// Quitarla es una medida mínima de seguridad por oscuridad.
app.disable('x-powered-by');

// Detrás de un proxy (Nginx, Render...), Express necesita permiso para creerle
// a las cabeceras X-Forwarded-*. Sin esto no sabría la IP real de quien se
// conecta —que es lo que usa el freno anti fuerza bruta— ni marcaría la cookie
// como "secure".
if (config.trustProxy) app.set('trust proxy', 1);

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

/* -------------------------------------------------------------------------
   Sesiones
   ------------------------------------------------------------------------- */

if (config.isProduction && config.session.secret.startsWith('cambiar-')) {
  console.warn('\n  ATENCIÓN: SESSION_SECRET sigue con el valor de ejemplo.');
  console.warn('  Generá uno propio antes de publicar el sitio:\n');
  console.warn('    node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"\n');
}

const sessionMiddleware = session({
  name: config.session.cookieName,
  secret: config.session.secret,

  // Sin store propio, express-session guarda todo en memoria: se pierde en
  // cada reinicio y el paquete avisa que además pierde memoria.
  store: new SqliteSessionStore(),

  // No reescribir la sesión si no cambió nada.
  resave: false,

  // No crear sesión para quien todavía no inició sesión. Así una visita
  // anónima no genera filas en la base ni recibe cookie.
  saveUninitialized: false,

  // Renueva el vencimiento en cada pedido: mientras trabajás, no te echa.
  rolling: true,

  cookie: {
    // El JavaScript de la página NO puede leer esta cookie. Por eso no hace
    // falta guardar nada en localStorage, y un script inyectado tampoco puede
    // robarse la sesión.
    httpOnly: true,

    // La cookie no se manda cuando el pedido viene de otro sitio, salvo al
    // navegar. Es la defensa básica contra CSRF.
    sameSite: 'lax',

    // En producción, solo por HTTPS. En desarrollo tiene que ir en false o el
    // navegador no la guardaría en http://localhost.
    secure: config.isProduction,

    maxAge: config.session.maxAgeMs,
    path: '/'
  }
});

app.use('/api', sessionMiddleware);
app.use('/admin', sessionMiddleware);

/* -------------------------------------------------------------------------
   Puerta del panel administrativo
   ------------------------------------------------------------------------- */

const adminPages = express.Router();

// La pantalla de login es pública. Si ya hay sesión abierta, no tiene sentido
// mostrarla: se manda directo al panel.
adminPages.get(['/login', '/login.html'], redirectIfAuthenticated, sendAdminPage('login.html'));

// El CSS y el JS del panel se sirven sin sesión: no contienen datos, solo la
// forma de la pantalla. Los datos siempre vienen de /api/admin, que sí exige
// sesión. next('router') sale de este router y sigue con express.static.
adminPages.use((req, res, next) => {
  if (/\.(css|js|map|png|jpe?g|svg|webp|ico|woff2?)$/i.test(req.path)) return next('router');
  return next();
});

// De acá para abajo, todo exige sesión.
adminPages.use(requireAuthPage);

adminPages.get(['/', '/index', '/index.html'], sendAdminPage('index.html'));
adminPages.get(['/eventos', '/eventos.html'], sendAdminPage('eventos.html'));
adminPages.get(['/reservas', '/reservas.html'], sendAdminPage('reservas.html'));
adminPages.get(['/contenido', '/contenido.html'], sendAdminPage('contenido.html'));

app.use('/admin', adminPages);

/* -------------------------------------------------------------------------
   Archivos estáticos y API
   ------------------------------------------------------------------------- */

// Archivos estáticos del sitio público y recursos del panel.
// extensions: ['html'] hace que /eventos funcione igual que /eventos.html.
app.use(express.static(config.paths.public, {
  extensions: ['html'],
  maxAge: config.isProduction ? '1h' : 0
}));

// Imágenes subidas desde el panel de administración.
//
// Tres cuidados, aunque en uploads/ solo entren archivos ya validados:
//
//   · nosniff: le prohíbe al navegador "adivinar" el tipo de un archivo por
//     su contenido. Sin esto, un archivo servido como imagen pero que por
//     dentro tuviera HTML podría llegar a ejecutarse como página.
//   · Content-Disposition: inline junto con una lista blanca de extensiones:
//     solo se entregan .jpg, .jpeg, .png y .webp. Cualquier otra cosa que
//     apareciera en la carpeta (por ejemplo copiada a mano) no se sirve.
//   · index: false y dotfiles: 'ignore': no se lista el contenido de la
//     carpeta ni se entregan archivos ocultos.
app.use('/uploads', express.static(config.paths.uploads, {
  maxAge: '7d',
  index: false,
  dotfiles: 'ignore',
  extensions: false,
  setHeaders(res, filePath) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    if (!/\.(jpe?g|png|webp)$/i.test(filePath)) {
      // No se puede cortar la respuesta desde acá, pero sí negarle al
      // navegador cualquier interpretación del archivo.
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', 'attachment');
    }
  }
}));

// Rutas de la API (todo lo que cuelga de /api).
app.use('/api', apiRoutes);

// Si llegamos hasta acá, nadie respondió: es un 404.
app.use(notFound);

// Última red de contención para cualquier error.
app.use(errorHandler);

module.exports = app;
