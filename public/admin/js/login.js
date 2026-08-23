/* ==========================================================================
   login.js — pantalla de ingreso al panel.
   ========================================================================== */

(function () {
  const form = document.getElementById('loginForm');
  if (!form) return;

  const cajaError = document.getElementById('loginError');
  const avisoVencida = document.getElementById('expiredNotice');

  let enviando = false;

  // Si llegamos acá porque venció la sesión, lo avisamos.
  const params = new URLSearchParams(window.location.search);
  if (params.get('expirada') === '1' && avisoVencida) avisoVencida.hidden = false;

  /** A dónde ir después de entrar. */
  function destino() {
    const next = params.get('next');
    // Solo se aceptan rutas internas del panel. Sin esto, alguien podría
    // mandar un enlace con ?next=https://sitio-falso.com y usarnos de trampolín.
    if (next && /^\/admin\/[\w.\-/]*$/.test(next)) return next;
    return '/admin/index.html';
  }

  function mostrarError(mensaje) {
    if (!cajaError) return;
    cajaError.textContent = mensaje || '';
    cajaError.hidden = !mensaje;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (enviando) return;

    const datos = new FormData(form);
    const email = String(datos.get('email') || '').trim();
    const password = String(datos.get('password') || '');

    // Validación rápida del lado del navegador. El servidor la repite igual.
    const errores = {};
    if (!email) errores.email = 'Escribí tu correo.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errores.email = 'Ese correo no parece válido.';
    if (!password) errores.password = 'Escribí tu contraseña.';

    Admin.pintarErrores(form, errores);
    mostrarError('');
    if (Object.keys(errores).length) return;

    enviando = true;
    Admin.setCargando(form, true, 'Ingresando...');

    try {
      await App.api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });

      // No guardamos NADA en localStorage. La prueba de la sesión es la cookie
      // HttpOnly que acaba de mandar el servidor.
      window.location.href = destino();
    } catch (error) {
      Admin.setCargando(form, false);
      enviando = false;

      if (error.details) Admin.pintarErrores(form, error.details);
      mostrarError(error.message || 'No pudimos ingresar. Probá de nuevo.');

      // Por las dudas, vaciamos la contraseña para que no quede escrita.
      const campo = document.getElementById('loginPassword');
      if (campo) { campo.value = ''; campo.focus(); }
    }
  });
})();
