/* ==========================================================================
   contenido.js — pantalla "Contenido del sitio" del panel.

   Qué hace: pide todos los textos editables a /api/admin/site-content, arma
   un formulario agrupado por secciones y guarda solo lo que cambió.

   Tres decisiones que vale la pena explicar:

   1. Se guarda TODO junto, en un solo pedido (PUT). El backend lo hace dentro
      de una transacción, así que o se guardan todos los campos o no se guarda
      ninguno. Es mejor que ir campo por campo: si falla la mitad, nadie sabría
      qué quedó guardado y qué no.

   2. Se manda únicamente lo que cambió. Si tocaste dos campos de veinte, viajan
      dos. Menos datos, y menos riesgo de pisar algo que otra persona editó
      mientras vos tenías la pantalla abierta.

   3. La validación de acá NO reemplaza a la del servidor: la repite. El
      servidor es el que manda (src/validators/siteContentValidator.js). Esta
      copia existe para avisarte antes de mandar el formulario, no para
      confiar en el navegador.
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Estado                                                               */
  /* ------------------------------------------------------------------ */

  // Lo que devolvió el servidor la última vez. Es la referencia contra la que
  // se compara para saber qué cambió.
  let original = new Map();   // key -> { value, isPublished, type, label }
  let guardando = false;

  const form = document.getElementById('contentForm');
  const contenedor = document.getElementById('contentGroups');
  const errorGeneral = document.getElementById('formError');
  const estadoGuardado = document.getElementById('saveStatus');
  const btnGuardar = document.getElementById('saveBtn');
  const btnDescartar = document.getElementById('discardBtn');
  const btnRecargar = document.getElementById('reloadBtn');
  const avisoPendientes = document.getElementById('pendingNotice');

  /* ------------------------------------------------------------------ */
  /* Validación (espejo de la del servidor)                               */
  /* ------------------------------------------------------------------ */

  const MAX_LENGTHS = { text: 200, textarea: 4000, url: 600, email: 120, phone: 40 };

  const PROTOCOLOS_PROHIBIDOS = [
    'javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:'
  ];

  const PHONE_PATTERN = /^[\d\s+()\-.]{6,40}$/;
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function revisarUrl(texto) {
    const enMinusculas = texto.toLowerCase();

    for (const prohibido of PROTOCOLOS_PROHIBIDOS) {
      if (enMinusculas.startsWith(prohibido)) {
        return `No se permiten direcciones "${prohibido}". Usá una que empiece con https://`;
      }
    }

    if (texto.startsWith('/') || texto.startsWith('.') || texto.startsWith('\\')) {
      return 'Tiene que ser una dirección completa que empiece con https://';
    }

    let url;
    try {
      url = new URL(texto);
    } catch {
      return 'Esa dirección no es válida. Tiene que empezar con https://';
    }

    if (url.protocol !== 'https:') {
      return `Solo se aceptan direcciones https. Escribiste "${url.protocol}"`;
    }

    if (!url.hostname || !url.hostname.includes('.')) {
      return 'La dirección no tiene un dominio válido.';
    }

    return null;
  }

  function revisarMapaEmbebido(texto) {
    const problema = revisarUrl(texto);
    if (problema) return problema;

    const url = new URL(texto);
    const dominioOk = url.hostname === 'google.com' || url.hostname.endsWith('.google.com');
    const rutaOk = url.pathname.startsWith('/maps/embed');

    if (!dominioOk || !rutaOk) {
      return 'Solo se acepta el mapa incrustado de Google Maps '
        + '(google.com/maps/embed). En Google Maps: Compartir > Insertar un mapa.';
    }

    return null;
  }

  /** @returns {string|null} mensaje de error, o null si está bien */
  function revisar(key, tipo, valor) {
    const texto = String(valor == null ? '' : valor);

    // Vacío siempre vale: significa "no mostrar este dato".
    if (!texto.trim()) return null;

    const max = MAX_LENGTHS[tipo] || 500;
    if (texto.length > max) {
      return `Es demasiado largo: ${texto.length} caracteres, el máximo es ${max}.`;
    }

    if (tipo !== 'textarea' && /[\r\n]/.test(texto)) {
      return 'Este campo tiene que ser una sola línea.';
    }

    if (tipo === 'url') {
      return key === 'maps_embed_url' ? revisarMapaEmbebido(texto.trim()) : revisarUrl(texto.trim());
    }
    if (tipo === 'email') {
      return EMAIL_PATTERN.test(texto.trim())
        ? null : 'Ese correo no parece válido. Revisá que tenga @ y un dominio.';
    }
    if (tipo === 'phone') {
      return PHONE_PATTERN.test(texto.trim())
        ? null : 'El teléfono solo puede tener números, espacios y los signos + ( ) -';
    }

    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Dibujo del formulario                                                */
  /* ------------------------------------------------------------------ */

  /**
   * Arma el campo de entrada según el tipo.
   * Se construye con createElement en vez de innerHTML para que el valor
   * guardado nunca se interprete como HTML.
   */
  function crearControl(item) {
    const esLargo = item.type === 'textarea';
    const el = document.createElement(esLargo ? 'textarea' : 'input');

    el.className = 'input';
    el.id = `campo-${item.key}`;
    el.name = item.key;
    el.dataset.key = item.key;
    el.dataset.type = item.type;
    el.value = item.value || '';

    if (esLargo) {
      el.rows = 4;
      el.maxLength = MAX_LENGTHS.textarea;
    } else {
      el.maxLength = MAX_LENGTHS[item.type] || 200;
      el.type = item.type === 'email' ? 'email'
        : item.type === 'phone' ? 'tel'
          : item.type === 'url' ? 'url' : 'text';
      if (item.type === 'url') el.placeholder = 'https://...';
      if (item.type === 'email') el.placeholder = 'nombre@correo.com';
    }

    return el;
  }

  /** La vista previa: enlace en el que se puede hacer clic, o el mapa embebido. */
  function crearVistaPrevia(item) {
    const caja = document.createElement('div');
    caja.className = 'content-preview';
    caja.dataset.previewFor = item.key;
    caja.hidden = true;
    return caja;
  }

  function actualizarVistaPrevia(item, valor) {
    const caja = document.querySelector(`[data-preview-for="${item.key}"]`);
    if (!caja) return;

    caja.textContent = '';
    const texto = String(valor || '').trim();

    if (!texto || revisar(item.key, item.type, texto)) {
      caja.hidden = true;
      return;
    }

    // El mapa se muestra de verdad: es la única forma de saber si es el lugar
    // correcto antes de publicarlo.
    if (item.key === 'maps_embed_url') {
      const marco = document.createElement('iframe');
      marco.className = 'content-preview__map';
      marco.setAttribute('src', texto);
      marco.setAttribute('loading', 'lazy');
      marco.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
      marco.setAttribute('title', 'Vista previa del mapa');
      caja.appendChild(etiquetaPrevia('Así se va a ver el mapa en la página de contacto:'));
      caja.appendChild(marco);
      caja.hidden = false;
      return;
    }

    if (item.type === 'url') {
      const enlace = document.createElement('a');
      enlace.href = App.safeUrl(texto, '#');
      enlace.target = '_blank';
      enlace.rel = 'noopener noreferrer';
      enlace.textContent = texto;
      caja.appendChild(etiquetaPrevia('Probá el enlace:'));
      caja.appendChild(enlace);
      caja.hidden = false;
      return;
    }

    if (item.key === 'whatsapp') {
      const numeros = texto.replace(/\D/g, '');
      if (numeros.length < 8) { caja.hidden = true; return; }
      const enlace = document.createElement('a');
      enlace.href = `https://wa.me/${numeros}`;
      enlace.target = '_blank';
      enlace.rel = 'noopener noreferrer';
      enlace.textContent = `https://wa.me/${numeros}`;
      caja.appendChild(etiquetaPrevia('El sitio va a armar este enlace:'));
      caja.appendChild(enlace);
      caja.hidden = false;
      return;
    }

    if (item.type === 'email') {
      const enlace = document.createElement('a');
      enlace.href = `mailto:${texto}`;
      enlace.textContent = `mailto:${texto}`;
      caja.appendChild(etiquetaPrevia('El sitio va a armar este enlace:'));
      caja.appendChild(enlace);
      caja.hidden = false;
      return;
    }

    caja.hidden = true;
  }

  function etiquetaPrevia(texto) {
    const p = document.createElement('p');
    p.className = 'content-preview__label';
    p.textContent = texto;
    return p;
  }

  /** Una fila del formulario: etiqueta, ayuda, campo, error y vista previa. */
  function crearCampo(item) {
    const fila = document.createElement('div');
    fila.className = 'content-item';
    fila.dataset.item = item.key;

    // --- Encabezado: etiqueta + avisos ---
    const cabecera = document.createElement('div');
    cabecera.className = 'content-item__head';

    const etiqueta = document.createElement('label');
    etiqueta.className = 'content-item__label';
    etiqueta.setAttribute('for', `campo-${item.key}`);
    etiqueta.textContent = item.label;
    cabecera.appendChild(etiqueta);

    const marcas = document.createElement('div');
    marcas.className = 'content-item__flags';

    if (!item.isConfirmed) {
      const badge = document.createElement('span');
      badge.className = 'badge badge--muted';
      badge.textContent = 'sin confirmar';
      badge.title = 'Este dato no pudo verificarse en una fuente oficial. '
        + 'Revisalo y corregilo si hace falta.';
      marcas.appendChild(badge);
    }

    // Interruptor publicado / oculto
    const publicar = document.createElement('label');
    publicar.className = 'switch';

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = item.isPublished;
    check.dataset.publishKey = item.key;
    // Sin esto, un lector de pantalla anuncia solo "Visible" y no se entiende
    // de qué campo está hablando.
    check.setAttribute('aria-label', `Mostrar "${item.label}" en el sitio`);

    const pista = document.createElement('span');
    pista.className = 'switch__track';
    pista.setAttribute('aria-hidden', 'true');

    const textoSwitch = document.createElement('span');
    textoSwitch.className = 'switch__text';
    textoSwitch.textContent = item.isPublished ? 'Visible' : 'Oculto';

    publicar.append(check, pista, textoSwitch);
    marcas.appendChild(publicar);
    cabecera.appendChild(marcas);
    fila.appendChild(cabecera);

    // --- Ayuda ---
    if (item.help) {
      const ayuda = document.createElement('p');
      ayuda.className = 'content-item__help';
      ayuda.id = `ayuda-${item.key}`;
      ayuda.textContent = item.help;
      fila.appendChild(ayuda);
    }

    // --- Campo ---
    const control = crearControl(item);
    if (item.help) control.setAttribute('aria-describedby', `ayuda-${item.key}`);
    fila.appendChild(control);

    // --- Contador y clave técnica ---
    const pie = document.createElement('div');
    pie.className = 'content-item__foot';

    const clave = document.createElement('code');
    clave.className = 'content-item__key';
    clave.textContent = item.key;
    pie.appendChild(clave);

    const contador = document.createElement('span');
    contador.className = 'content-item__count';
    contador.dataset.countFor = item.key;
    pie.appendChild(contador);

    fila.appendChild(pie);

    // --- Error ---
    const error = document.createElement('p');
    error.className = 'field__error';
    error.dataset.errorFor = item.key;
    error.hidden = true;
    fila.appendChild(error);

    fila.appendChild(crearVistaPrevia(item));

    return fila;
  }

  function dibujar(groups) {
    contenedor.textContent = '';
    original = new Map();

    if (!groups.length) {
      const vacio = document.createElement('p');
      vacio.className = 'content-loading';
      vacio.textContent = 'No hay contenido cargado todavía.';
      contenedor.appendChild(vacio);
      return;
    }

    groups.forEach((grupo) => {
      const seccion = document.createElement('section');
      seccion.className = 'panel content-group';

      const cabecera = document.createElement('div');
      cabecera.className = 'panel__head';
      const titulo = document.createElement('h2');
      titulo.textContent = grupo.label;
      cabecera.appendChild(titulo);

      const cuenta = document.createElement('span');
      cuenta.className = 'content-group__count';
      cuenta.textContent = grupo.items.length === 1 ? '1 campo' : `${grupo.items.length} campos`;
      cabecera.appendChild(cuenta);

      seccion.appendChild(cabecera);

      grupo.items.forEach((item) => {
        original.set(item.key, {
          value: item.value || '',
          isPublished: Boolean(item.isPublished),
          type: item.type,
          label: item.label,
          key: item.key
        });
        seccion.appendChild(crearCampo(item));
        actualizarVistaPrevia(item, item.value);
        actualizarContador(item.key, item.type, item.value || '');
      });

      contenedor.appendChild(seccion);
    });
  }

  function actualizarContador(key, tipo, valor) {
    const el = document.querySelector(`[data-count-for="${key}"]`);
    if (!el) return;
    const max = MAX_LENGTHS[tipo] || 500;
    const largo = String(valor || '').length;
    el.textContent = largo ? `${largo}/${max}` : 'vacío';
    el.classList.toggle('is-over', largo > max);
  }

  /* ------------------------------------------------------------------ */
  /* Cambios sin guardar                                                  */
  /* ------------------------------------------------------------------ */

  /** Devuelve la lista de campos que difieren de lo que trajo el servidor. */
  function cambios() {
    const lista = [];

    original.forEach((base, key) => {
      const control = document.querySelector(`[data-key="${key}"]`);
      const check = document.querySelector(`[data-publish-key="${key}"]`);
      if (!control || !check) return;

      // El servidor recorta los espacios de los extremos, así que se compara
      // de la misma forma. Si no, dejar un espacio al final marcaría el campo
      // como "cambiado" para siempre.
      const valor = base.type === 'textarea'
        ? control.value.replace(/\r\n/g, '\n').trim()
        : control.value.trim();

      if (valor !== base.value || check.checked !== base.isPublished) {
        lista.push({ key, value: valor, isPublished: check.checked, type: base.type, label: base.label });
      }
    });

    return lista;
  }

  function refrescarBarra() {
    const pendientes = cambios();
    const hay = pendientes.length > 0;

    btnGuardar.disabled = !hay || guardando;
    btnDescartar.disabled = !hay || guardando;

    estadoGuardado.textContent = !hay
      ? 'No hay cambios sin guardar.'
      : pendientes.length === 1
        ? '1 campo con cambios sin guardar.'
        : `${pendientes.length} campos con cambios sin guardar.`;

    estadoGuardado.classList.toggle('is-dirty', hay);

    // Marca visualmente cuáles cambiaron.
    const conCambio = new Set(pendientes.map((c) => c.key));
    document.querySelectorAll('[data-item]').forEach((fila) => {
      fila.classList.toggle('is-dirty', conCambio.has(fila.dataset.item));
    });
  }

  /* ------------------------------------------------------------------ */
  /* Errores                                                              */
  /* ------------------------------------------------------------------ */

  function mostrarError(key, mensaje) {
    const el = document.querySelector(`[data-error-for="${key}"]`);
    const control = document.querySelector(`[data-key="${key}"]`);

    if (el) {
      el.textContent = mensaje || '';
      el.hidden = !mensaje;
    }
    if (control) {
      control.classList.toggle('has-error', Boolean(mensaje));
      control.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
    }
  }

  function limpiarErrores() {
    original.forEach((_, key) => mostrarError(key, ''));
    errorGeneral.hidden = true;
    errorGeneral.textContent = '';
  }

  /* ------------------------------------------------------------------ */
  /* Carga                                                                */
  /* ------------------------------------------------------------------ */

  async function cargar() {
    contenedor.textContent = '';
    const cargando = document.createElement('p');
    cargando.className = 'content-loading';
    cargando.textContent = 'Cargando el contenido...';
    contenedor.appendChild(cargando);

    try {
      const { data, meta } = await Admin.api('/api/admin/site-content');
      dibujar(data.groups || []);
      limpiarErrores();
      refrescarBarra();

      if (meta && meta.pendingCount > 0) {
        avisoPendientes.hidden = false;
        avisoPendientes.textContent = meta.pendingCount === 1
          ? 'Hay 1 campo vacío que no pudo confirmarse en una fuente oficial. '
            + 'Mientras esté vacío, el sitio usa su texto de respaldo o esconde la sección.'
          : `Hay ${meta.pendingCount} campos vacíos que no pudieron confirmarse en una fuente `
            + 'oficial. Mientras estén vacíos, el sitio usa sus textos de respaldo o esconde '
            + 'esas secciones.';
      } else {
        avisoPendientes.hidden = true;
      }
    } catch (error) {
      contenedor.textContent = '';
      const fallo = document.createElement('p');
      fallo.className = 'notice notice--error';
      fallo.textContent = `No se pudo cargar el contenido: ${error.message}`;
      contenedor.appendChild(fallo);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Guardado                                                             */
  /* ------------------------------------------------------------------ */

  async function guardar(evento) {
    evento.preventDefault();

    // Freno al doble envío: si ya hay un guardado en curso, se ignora.
    if (guardando) return;

    const pendientes = cambios();
    if (!pendientes.length) return;

    limpiarErrores();

    // Validación local antes de mandar nada.
    let hayProblemas = false;
    pendientes.forEach((c) => {
      const problema = revisar(c.key, c.type, c.value);
      if (problema) { mostrarError(c.key, problema); hayProblemas = true; }
    });

    if (hayProblemas) {
      errorGeneral.hidden = false;
      errorGeneral.textContent = 'Revisá los campos marcados en rojo. No se guardó nada todavía.';
      const primero = document.querySelector('.has-error');
      if (primero) primero.focus();
      return;
    }

    guardando = true;
    ponerCargando(true);

    try {
      const { data, meta } = await Admin.api('/api/admin/site-content', {
        method: 'PUT',
        body: JSON.stringify({
          items: pendientes.map((c) => ({
            key: c.key, value: c.value, isPublished: c.isPublished
          }))
        })
      });

      // Se vuelve a dibujar con lo que devolvió el servidor: así la pantalla
      // muestra exactamente lo que quedó guardado, no lo que uno escribió.
      dibujar(data.groups || []);
      limpiarErrores();
      Admin.toast((meta && meta.message) || 'Cambios guardados.', 'ok');
    } catch (error) {
      // El servidor manda los errores campo por campo en "details".
      if (error.details && typeof error.details === 'object') {
        Object.entries(error.details).forEach(([key, mensaje]) => {
          if (original.has(key)) mostrarError(key, String(mensaje));
        });
      }
      errorGeneral.hidden = false;
      errorGeneral.textContent = error.message || 'No se pudieron guardar los cambios.';
      Admin.toast(error.message || 'No se pudieron guardar los cambios.', 'error');
    } finally {
      guardando = false;
      ponerCargando(false);
      refrescarBarra();
    }
  }

  function ponerCargando(activo) {
    btnGuardar.disabled = activo;
    btnGuardar.classList.toggle('is-loading', activo);
    const etiqueta = btnGuardar.querySelector('.btn__label');
    if (etiqueta) etiqueta.textContent = activo ? 'Guardando...' : 'Guardar cambios';

    btnDescartar.disabled = activo;
    btnRecargar.disabled = activo;
    contenedor.querySelectorAll('input, textarea').forEach((el) => { el.disabled = activo; });
  }

  /* ------------------------------------------------------------------ */
  /* Eventos                                                              */
  /* ------------------------------------------------------------------ */

  // Un solo listener para todo el formulario (delegación): los campos se crean
  // y se destruyen al redibujar, así que enganchar uno por campo obligaría a
  // volver a engancharlos cada vez.
  contenedor.addEventListener('input', (e) => {
    const control = e.target.closest('[data-key]');
    if (!control) return;

    const key = control.dataset.key;
    const base = original.get(key);
    if (!base) return;

    actualizarContador(key, base.type, control.value);
    actualizarVistaPrevia({ key, type: base.type }, control.value);

    // Si el campo tenía un error marcado y ahora está bien, se limpia solo.
    const problema = revisar(key, base.type, control.value.trim());
    if (!problema) mostrarError(key, '');

    refrescarBarra();
  });

  contenedor.addEventListener('change', (e) => {
    const check = e.target.closest('[data-publish-key]');
    if (!check) return;

    const texto = check.parentElement.querySelector('.switch__text');
    if (texto) texto.textContent = check.checked ? 'Visible' : 'Oculto';
    refrescarBarra();
  });

  // Los campos de una sola línea no aceptan Enter: en un formulario tan largo,
  // Enter enviaría todo sin querer.
  contenedor.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault();
  });

  form.addEventListener('submit', guardar);

  btnDescartar.addEventListener('click', async () => {
    const pendientes = cambios();
    if (!pendientes.length) return;

    const ok = await Admin.confirmar({
      title: '¿Descartar los cambios?',
      message: pendientes.length === 1
        ? 'Se va a perder el cambio que hiciste en 1 campo.'
        : `Se van a perder los cambios que hiciste en ${pendientes.length} campos.`,
      confirmText: 'Descartar',
      danger: true
    });

    if (ok) cargar();
  });

  btnRecargar.addEventListener('click', async () => {
    if (cambios().length) {
      const ok = await Admin.confirmar({
        title: '¿Recargar sin guardar?',
        message: 'Tenés cambios sin guardar. Si recargás, se pierden.',
        confirmText: 'Recargar igual',
        danger: true
      });
      if (!ok) return;
    }
    cargar();
  });

  // Aviso del navegador si se cierra la pestaña con cambios sin guardar.
  window.addEventListener('beforeunload', (e) => {
    if (!guardando && cambios().length) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  document.addEventListener('DOMContentLoaded', async () => {
    Admin.init();
    const admin = await Admin.requireSession();
    if (!admin) return;
    cargar();
  });
})();
