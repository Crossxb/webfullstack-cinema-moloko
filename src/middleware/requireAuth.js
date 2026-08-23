/**
 * requireAuth.js — la puerta del panel.
 *
 * Hay dos versiones porque hay dos tipos de pedido:
 *
 *   requireAuthApi   -> para /api/admin/*. Responde 401 en JSON.
 *   requireAuthPage  -> para /admin/*.html. Manda a la pantalla de login.
 *
 * Las dos miran lo mismo: si en la sesión guardada en el servidor hay un
 * adminId. El navegador solo tiene una cookie firmada con un id de sesión;
 * los datos del administrador nunca viajan ni se guardan del lado del cliente.
 */

const path = require('path');

const adminService = require('../services/adminService');
const config = require('../utils/config');

/**
 * Confirma que la sesión apunta a un administrador que todavía existe y está
 * activo. Se comprueba contra la base en cada pedido: si mañana desactivás a
 * alguien, su sesión abierta deja de servir al instante.
 */
async function resolveAdmin(req) {
  const adminId = req.session && req.session.adminId;
  if (!adminId) return null;

  const admin = await adminService.getById(adminId);

  if (!admin) {
    // La sesión apunta a alguien que ya no está: la tiramos.
    req.session.destroy(() => {});
    return null;
  }

  return admin;
}

/** Protege las rutas de la API administrativa. */
async function requireAuthApi(req, res, next) {
  try {
    const admin = await resolveAdmin(req);

    if (!admin) {
      return res.status(401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Necesitás iniciar sesión para hacer esto.'
      });
    }

    // Queda disponible para los controladores, sin volver a consultar la base.
    req.admin = admin;
    return next();
  } catch (error) {
    return next(error);
  }
}

/** Protege las páginas HTML del panel. */
async function requireAuthPage(req, res, next) {
  try {
    const admin = await resolveAdmin(req);

    if (!admin) {
      // Guardamos a dónde quería ir para devolverlo ahí después de entrar.
      const destino = encodeURIComponent(req.originalUrl);
      return res.redirect(`/admin/login.html?next=${destino}`);
    }

    req.admin = admin;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Si ya hay sesión abierta, la pantalla de login no tiene sentido: mandamos
 * directo al panel.
 */
async function redirectIfAuthenticated(req, res, next) {
  try {
    const admin = await resolveAdmin(req);
    if (admin) return res.redirect('/admin/index.html');
    return next();
  } catch {
    return next();
  }
}

/**
 * Sirve una página del panel ya autenticada.
 * Se usa para que /admin/eventos.html no lo entregue express.static sin pasar
 * por el control de sesión.
 */
function sendAdminPage(nombreArchivo) {
  return (req, res, next) => {
    res.sendFile(path.join(config.paths.public, 'admin', nombreArchivo), (err) => {
      if (err) next(err);
    });
  };
}

module.exports = {
  requireAuthApi,
  requireAuthPage,
  redirectIfAuthenticated,
  sendAdminPage,
  resolveAdmin
};
