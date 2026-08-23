/**
 * authController.js — iniciar sesión, cerrar sesión y saber si hay sesión.
 *
 * Cómo funciona la autenticación de este proyecto, en tres pasos:
 *
 *   1. La persona manda correo y contraseña a POST /api/auth/login.
 *   2. Si son correctos, el servidor guarda { adminId: 3 } en la sesión y le
 *      manda al navegador una cookie firmada que contiene SOLO un id de sesión
 *      aleatorio (algo como "obs.sid=s%3AabC123..."). Los datos reales quedan
 *      en la tabla sessions del servidor.
 *   3. En cada pedido siguiente el navegador manda esa cookie sola, y el
 *      middleware requireAuth busca la sesión y confirma que el administrador
 *      siga existiendo y activo.
 *
 * Por eso NUNCA hace falta guardar nada en localStorage: la cookie es
 * HttpOnly, así que el JavaScript de la página ni siquiera puede leerla, y por
 * lo tanto un script inyectado tampoco.
 */

const adminService = require('../services/adminService');
const loginThrottle = require('../middleware/loginThrottle');
const { parseLoginBody } = require('../validators/authValidator');
const config = require('../utils/config');

/** Convierte la promesa de req.session.regenerate en algo que se puede await. */
function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => (err ? reject(err) : resolve()));
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => (err ? reject(err) : resolve()));
  });
}

/** POST /api/auth/login */
async function login(req, res) {
  const { email, password } = parseLoginBody(req.body);

  const admin = await adminService.verifyCredentials(email, password);

  if (!admin) {
    const restantes = loginThrottle.registerFailure(req);

    // Un solo mensaje para los dos casos posibles ("ese correo no existe" y
    // "la contraseña está mal"). Distinguirlos le regalaría a un atacante la
    // lista de correos válidos.
    return res.status(401).json({
      ok: false,
      code: 'INVALID_CREDENTIALS',
      error: 'Correo o contraseña incorrectos.',
      meta: { attemptsLeft: restantes }
    });
  }

  loginThrottle.registerSuccess(req);

  // Se genera un id de sesión NUEVO al entrar. Esto evita la "fijación de
  // sesión": si alguien te hizo cargar la página con un id de sesión elegido
  // por él, ese id deja de servir en el momento en que iniciás sesión.
  await regenerateSession(req);

  req.session.adminId = admin.id;
  req.session.loggedInAt = new Date().toISOString();

  // Guardamos a mano antes de responder, así la cookie ya es válida cuando el
  // navegador haga el pedido siguiente.
  await saveSession(req);

  await adminService.markLogin(admin.id);

  // Se devuelve lo mínimo, igual que en /api/auth/me: nombre, correo y rol.
  // El id interno no le sirve de nada al navegador.
  return res.json({
    ok: true,
    data: {
      authenticated: true,
      admin: { name: admin.name, email: admin.email, role: admin.role }
    },
    meta: { message: `Hola, ${admin.name}.` }
  });
}

/** POST /api/auth/logout */
async function logout(req, res) {
  const nombreCookie = config.session.cookieName;

  if (!req.session) {
    return res.json({ ok: true, data: { authenticated: false } });
  }

  await destroySession(req);

  // Borrar la sesión del servidor alcanza, pero además le pedimos al navegador
  // que tire la cookie para no dejar basura.
  res.clearCookie(nombreCookie, { path: '/' });

  return res.json({
    ok: true,
    data: { authenticated: false },
    meta: { message: 'Cerraste sesión.' }
  });
}

/**
 * GET /api/auth/me
 *
 * Responde 200 siempre, con authenticated true o false. No es un error no
 * tener sesión: es justo lo que la página necesita preguntar antes de decidir
 * si muestra el panel o manda al login.
 *
 * Devuelve lo mínimo: nombre, correo y rol. Nada de hashes, ids de sesión ni
 * datos internos.
 */
async function me(req, res) {
  const adminId = req.session && req.session.adminId;

  if (!adminId) {
    return res.json({ ok: true, data: { authenticated: false } });
  }

  const admin = await adminService.getById(adminId);

  if (!admin) {
    // La sesión apunta a alguien que ya no existe o fue desactivado.
    await destroySession(req).catch(() => {});
    return res.json({ ok: true, data: { authenticated: false } });
  }

  return res.json({
    ok: true,
    data: {
      authenticated: true,
      admin: { name: admin.name, email: admin.email, role: admin.role },
      loggedInAt: req.session.loggedInAt || null
    }
  });
}

module.exports = { login, logout, me };
