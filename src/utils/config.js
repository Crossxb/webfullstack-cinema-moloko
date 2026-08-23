/**
 * Centraliza la lectura de variables de entorno.
 *
 * En vez de escribir process.env.LO_QUE_SEA desperdigado por todo el
 * proyecto, lo leemos una sola vez acá. Así, si mañana cambia el nombre de
 * una variable, se toca un solo archivo.
 */

const path = require('path');

const rootDir = path.join(__dirname, '..', '..');

const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 3000,

  // Rutas útiles del proyecto, siempre absolutas para evitar sorpresas
  // según desde qué carpeta se ejecute el comando node.
  paths: {
    root: rootDir,
    public: path.join(rootDir, 'public'),
    uploads: path.join(rootDir, 'uploads'),
    database: path.isAbsolute(process.env.DATABASE_PATH || '')
      ? process.env.DATABASE_PATH
      : path.join(rootDir, process.env.DATABASE_PATH || 'database/observatorio.db')
  },

  // --- Sesiones del panel administrativo (Etapa 4) ---
  session: {
    secret: process.env.SESSION_SECRET || 'clave-insegura-solo-para-desarrollo',
    // Nombre de la cookie. Se cambia el que trae por defecto ("connect.sid")
    // para no anunciar qué tecnología usa el servidor.
    cookieName: process.env.SESSION_COOKIE_NAME || 'obs.sid',
    // Cuánto dura una sesión sin actividad. Por defecto, 8 horas.
    maxAgeMs: Number(process.env.SESSION_MAX_AGE_HOURS || 8) * 60 * 60 * 1000
  },

  // Si el sitio corre detrás de un proxy (Nginx, Render, Railway...), hay que
  // avisarle a Express para que confíe en la cabecera X-Forwarded-Proto. Si no,
  // nunca marcaría la cookie como "secure" y no sabría la IP real de quien
  // se conecta, que es lo que usa el freno anti fuerza bruta.
  trustProxy: process.env.TRUST_PROXY === 'true',

  // Datos del administrador inicial. SOLO los lee scripts/create-admin.js.
  // Nunca hay una contraseña escrita en el código: o se pasa por el .env o se
  // escribe a mano en la terminal.
  bootstrapAdmin: {
    name: process.env.ADMIN_NAME || '',
    email: process.env.ADMIN_EMAIL || '',
    password: process.env.ADMIN_PASSWORD || ''
  },

  // Costo de bcrypt. 12 tarda unos 200 ms por intento en una máquina común:
  // imperceptible al iniciar sesión, carísimo para quien pruebe millones de
  // contraseñas. No lo bajes de 10.
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 12)
};

config.isProduction = config.env === 'production';

module.exports = config;
