/* ==========================================================================
   admin-core.js — lo que comparten todas las pantallas del panel.

   Se carga después de /js/main.js, así que puede usar window.App
   (escape, formatDate, formatPrice, safeUrl...).

   Ojo con algo importante: acá NO se guarda nada del administrador. Ni el
   correo, ni un token, ni "estoy logueado" en localStorage. La única prueba
   de que hay sesión es la cookie HttpOnly, que el JavaScript ni siquiera
   puede leer, y la respuesta de /api/auth/me. Si guardáramos un "logueado:
   true" en localStorage, cualquiera lo escribiría a mano desde la consola.
   ========================================================================== */

window.Admin = (function () {
  const LOGIN_URL = '/admin/login.html';

  /* ------------------------------------------------------------------ */
  /* 1. Pedidos a la API                                                  */
  /* ------------------------------------------------------------------ */

  /**
   * Igual que App.api, pero si el servidor responde 401 manda al login.
   * Eso pasa, por ejemplo, cuando la sesión venció mientras la pestaña
   * estaba abierta.
   */
  async function api(url, options = {}) {
    try {
      return await App.api(url, options);
    } catch (error) {
      if (error.status === 401) {
        const destino = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.href = `${LOGIN_URL}?next=${destino}&expirada=1`;
      }
      throw error;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 2. Sesión                                                            */
  /* ------------------------------------------------------------------ */

  /**
   * Confirma que haya sesión antes de dibujar la pantalla.
   *
   * El servidor ya protege la página (requireAuthPage) y la API (401), así
   * que esto NO es la seguridad: es comodidad, para no mostrar una pantalla
   * vacía si la sesión venció con la pestaña abierta.
   */
  async function requireSession() {
    const { data } = await App.api('/api/auth/me');

    if (!data.authenticated) {
      window.location.href = LOGIN_URL;
      return null;
    }

    pintarUsuario(data.admin);
    return data.admin;
  }

  function pintarUsuario(admin) {
    const nombre = document.querySelector('[data-admin-name]');
    const correo = document.querySelector('[data-admin-email]');
    const inicial = document.querySelector('[data-admin-initial]');

    if (nombre) nombre.textContent = admin.name;
    if (correo) correo.textContent = admin.email;
    if (inicial) inicial.textContent = (admin.name || '?').trim().charAt(0).toUpperCase();
  }

  async function logout(boton) {
    if (boton) { boton.disabled = true; boton.textContent = 'Saliendo...'; }
    try {
      await App.api('/api/auth/logout', { method: 'POST' });
    } catch {
      // Aunque falle, mandamos al login: la sesión del servidor puede haberse
      // caído igual y no tiene sentido dejar a la persona atrapada acá.
    }
    window.location.href = LOGIN_URL;
  }

  /* ------------------------------------------------------------------ */
  /* 3. Avisos flotantes                                                  */
  /* ------------------------------------------------------------------ */

  function contenedorToasts() {
    let stack = document.getElementById('toastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toastStack';
      stack.className = 'toast-stack';
      stack.setAttribute('role', 'status');
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(mensaje, tipo = 'ok') {
    const stack = contenedorToasts();
    const el = document.createElement('div');
    el.className = `toast toast--${tipo}`;
    el.innerHTML = `<span class="toast__icon" aria-hidden="true">${tipo === 'ok' ? '✓' : '!'}</span>
                    <span>${App.escape(mensaje)}</span>`;
    stack.appendChild(el);

    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity .3s';
      setTimeout(() => el.remove(), 320);
    }, tipo === 'error' ? 6000 : 3800);
  }

  /* ------------------------------------------------------------------ */
  /* 4. Modales                                                           */
  /* ------------------------------------------------------------------ */

  let ultimoFoco = null;

  function abrirModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;

    ultimoFoco = document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';

    // Llevamos el foco al primer campo o botón, para poder usarlo con teclado.
    const primero = modal.querySelector('input, select, textarea, button');
    if (primero) primero.focus();
  }

  function cerrarModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;

    modal.hidden = true;
    document.body.style.overflow = '';
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  }

  /** Engancha el cierre por botón X, por clic afuera y por tecla Escape. */
  function initModales() {
    document.querySelectorAll('.modal').forEach((modal) => {
      modal.addEventListener('click', (e) => {
        // Clic en el fondo oscuro (no en la caja): cierra.
        if (e.target === modal) cerrarModal(modal.id);
        if (e.target.closest('[data-close-modal]')) cerrarModal(modal.id);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const abierto = document.querySelector('.modal:not([hidden])');
      if (abierto) cerrarModal(abierto.id);
    });
  }

  /**
   * Pregunta antes de una acción delicada.
   *
   * Usa un modal propio en vez de window.confirm() porque el diálogo del
   * navegador congela la página entera y no se puede darle estilo.
   *
   * @returns {Promise<boolean>}
   */
  function confirmar({ title, message, confirmText = 'Confirmar', danger = false }) {
    return new Promise((resolve) => {
      const modal = document.getElementById('confirmModal');
      if (!modal) { resolve(false); return; }

      modal.querySelector('[data-confirm-title]').textContent = title;
      modal.querySelector('[data-confirm-message]').textContent = message;

      const aceptar = modal.querySelector('[data-confirm-accept]');
      const cancelar = modal.querySelector('[data-confirm-cancel]');

      aceptar.textContent = confirmText;
      aceptar.className = `btn ${danger ? 'btn--velvet' : 'btn--primary'}`;

      // Se reemplazan los botones por clones para borrar los listeners de la
      // vez anterior. Si no, cada uso apilaría uno más.
      const nuevoAceptar = aceptar.cloneNode(true);
      const nuevoCancelar = cancelar.cloneNode(true);
      aceptar.replaceWith(nuevoAceptar);
      cancelar.replaceWith(nuevoCancelar);

      const cerrar = (valor) => { cerrarModal('confirmModal'); resolve(valor); };
      nuevoAceptar.addEventListener('click', () => cerrar(true));
      nuevoCancelar.addEventListener('click', () => cerrar(false));

      abrirModal('confirmModal');
    });
  }

  /* ------------------------------------------------------------------ */
  /* 5. Barra lateral en pantallas chicas                                 */
  /* ------------------------------------------------------------------ */

  function initSidebar() {
    const sidebar = document.getElementById('adminSidebar');
    const toggle = document.getElementById('sidebarToggle');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (!sidebar || !toggle) return;

    const abrir = (si) => {
      sidebar.classList.toggle('is-open', si);
      toggle.setAttribute('aria-expanded', String(si));
      if (backdrop) backdrop.hidden = !si;
    };

    toggle.addEventListener('click', () => abrir(!sidebar.classList.contains('is-open')));
    if (backdrop) backdrop.addEventListener('click', () => abrir(false));
    sidebar.addEventListener('click', (e) => { if (e.target.tagName === 'A') abrir(false); });
  }

  /* ------------------------------------------------------------------ */
  /* 6. Ayudas para formularios                                           */
  /* ------------------------------------------------------------------ */

  /** Marca los errores que devolvió el servidor, campo por campo. */
  function pintarErrores(form, errores = {}) {
    form.querySelectorAll('[data-error]').forEach((el) => {
      const campo = el.getAttribute('data-error');
      const mensaje = errores[campo];
      el.textContent = mensaje || '';
      el.hidden = !mensaje;

      const input = form.querySelector(`[name="${campo}"]`);
      if (input) {
        input.classList.toggle('has-error', Boolean(mensaje));
        input.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
      }
    });

    const primero = Object.keys(errores)[0];
    if (primero) {
      const input = form.querySelector(`[name="${primero}"]`);
      if (input) input.focus();
    }
  }

  /** Bloquea el formulario mientras se guarda. Evita el doble envío. */
  function setCargando(form, cargando, textoCargando = 'Guardando...') {
    const boton = form.querySelector('[type="submit"]');
    if (boton) {
      const etiqueta = boton.querySelector('.btn__label');
      if (!boton.dataset.textoOriginal && etiqueta) {
        boton.dataset.textoOriginal = etiqueta.textContent;
      }
      boton.disabled = cargando;
      boton.classList.toggle('is-loading', cargando);
      if (etiqueta) {
        etiqueta.textContent = cargando ? textoCargando : boton.dataset.textoOriginal;
      }
    }
    form.querySelectorAll('input, select, textarea').forEach((i) => { i.disabled = cargando; });
  }

  /** Fila de "cargando..." o "no hay nada", para las tablas. */
  function filaEstado(colspan, contenido) {
    return `<tr><td colspan="${colspan}" style="padding:2.5rem 1rem;text-align:center;color:var(--text-dim)">${contenido}</td></tr>`;
  }

  /** Etiqueta de color según el estado. */
  function badgeEstado(status, label) {
    const clase = status === 'cancelled' ? 'badge--velvet'
      : (status === 'finished' || status === 'pending') ? 'badge--muted'
        : '';
    return `<span class="badge ${clase}">${App.escape(label)}</span>`;
  }

  /* ------------------------------------------------------------------ */
  /* 7. Arranque común                                                    */
  /* ------------------------------------------------------------------ */

  function init() {
    initSidebar();
    initModales();

    const salir = document.getElementById('logoutBtn');
    if (salir) salir.addEventListener('click', () => logout(salir));

    const salirMovil = document.getElementById('logoutBtnMobile');
    if (salirMovil) salirMovil.addEventListener('click', () => logout(salirMovil));
  }

  return {
    api,
    requireSession,
    logout,
    toast,
    abrirModal,
    cerrarModal,
    confirmar,
    pintarErrores,
    setCargando,
    filaEstado,
    badgeEstado,
    init
  };
})();
