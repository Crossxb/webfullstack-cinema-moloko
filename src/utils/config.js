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

  // Se usan a partir de la Etapa 4 (autenticación).
  sessionSecret: process.env.SESSION_SECRET || 'clave-insegura-solo-para-desarrollo',
  admin: {
    email: process.env.ADMIN_EMAIL || 'admin@elobservatorio.local',
    password: process.env.ADMIN_PASSWORD || ''
  }
};

config.isProduction = config.env === 'production';

module.exports = config;
