/**
 * Punto de entrada del proyecto.
 *
 * Este archivo hace pocas cosas y a propósito: carga las variables de entorno,
 * prepara la base de datos, pide la aplicación ya configurada a src/app.js y
 * la pone a escuchar. Toda la lógica vive en src/ para que server.js no se
 * convierta en un archivo gigante e imposible de mantener.
 */

require('dotenv').config();

const app = require('./src/app');
const db = require('./database/database');
const config = require('./src/utils/config');

async function start() {
  // La base se prepara ANTES de aceptar pedidos: si el esquema falla, mejor
  // que el servidor no arranque a que responda a medias.
  await db.initialize();

  const server = app.listen(config.port, () => {
    console.log('');
    console.log('  El Observatorio Centro Cultural');
    console.log('  --------------------------------');
    console.log(`  Servidor escuchando en: http://localhost:${config.port}`);
    console.log(`  Entorno: ${config.env}`);
    console.log('');
    console.log('  Para detenerlo: Ctrl + C');
    console.log('');
  });

  // Cierre ordenado: terminamos de atender lo que esté en curso y recién
  // después cerramos la base y salimos.
  async function shutdown(signal) {
    console.log(`\n${signal} recibido. Cerrando el servidor...`);
    server.close(async () => {
      try { await db.close(); } catch { /* ya estaba cerrada */ }
      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((error) => {
  console.error('\n  No se pudo iniciar el servidor:\n', error, '\n');
  process.exit(1);
});
