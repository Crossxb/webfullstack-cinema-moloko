/**
 * authValidator.js — revisa los datos del formulario de inicio de sesión.
 *
 * Es una validación de forma, no de identidad: acá solo se comprueba que
 * vengan un correo con pinta de correo y una contraseña no vacía. Si las
 * credenciales son correctas o no lo decide adminService.verifyCredentials.
 */

const { badRequest } = require('../utils/httpError');
const { cleanText, isValidEmail } = require('../utils/validators');

function parseLoginBody(body = {}) {
  const errors = {};

  const email = cleanText(body.email, 120);
  if (!email) {
    errors.email = 'Escribí tu correo.';
  } else if (!isValidEmail(email)) {
    errors.email = 'Ese correo no parece válido.';
  }

  // La contraseña no se recorta ni se limpia: los espacios pueden ser parte
  // de ella. Solo se comprueba que exista y que no sea absurdamente larga
  // (bcrypt trabaja con los primeros 72 bytes, más allá de eso no aporta).
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password) {
    errors.password = 'Escribí tu contraseña.';
  } else if (password.length > 200) {
    errors.password = 'La contraseña es demasiado larga.';
  }

  if (Object.keys(errors).length > 0) {
    throw badRequest('Revisá los datos ingresados.', {
      code: 'VALIDATION_ERROR',
      details: errors
    });
  }

  return { email: email.toLowerCase(), password };
}

module.exports = { parseLoginBody };
