/* ==========================================================================
   site-content.js — trae los textos editables y los pone en la página.

   Se carga en las cuatro páginas públicas, después de main.js.

   Cómo funciona: cada lugar del HTML que puede cambiarse desde el panel lleva
   un atributo que dice qué clave le corresponde. Este archivo pide
   /api/site-content una sola vez y los completa todos.

   Atributos disponibles:

     data-content="clave"          -> reemplaza el TEXTO del elemento
     data-content-href="clave"     -> reemplaza el href de un enlace
     data-content-src="clave"      -> reemplaza el src (mapa embebido)
     data-content-title="clave"    -> título de la portada, con la última
                                      palabra resaltada
     data-content-optional         -> si la clave viene vacía, esconde el
                                      elemento (o su [data-content-block])
     data-content-block            -> marca el bloque entero a esconder

   Dos decisiones importantes:

   1. Si una clave viene vacía, NO se borra lo que ya está escrito en el HTML.
      Ese texto queda como respaldo, así que si la API falla o el campo está
      sin completar, la página se ve igual que siempre en vez de quedar con
      huecos.

   2. Todo se escribe con textContent o con setAttribute después de pasar por
      App.safeUrl. Nunca con innerHTML. Así, por más que alguien guarde
      <script> en la descripción desde el panel, en la página se ve como texto.
   ========================================================================== */

window.SiteContent = (function () {
  let datos = {};
  let cargado = false;

  /** Devuelve el valor de una clave, o el respaldo si está vacía. */
  function get(clave, respaldo = '') {
    const valor = datos[clave];
    return (valor === undefined || valor === null || valor === '') ? respaldo : String(valor);
  }

  /* ------------------------------------------------------------------ */
  /* Enlaces                                                              */
  /* ------------------------------------------------------------------ */

  /**
   * Arma un href seguro según la clave.
   *
   * whatsapp -> https://wa.me/<solo los números>
   * email    -> mailto:<correo>
   * el resto -> la URL tal cual, pasada por App.safeUrl (que solo deja
   *             rutas internas y http/https).
   */
  function safeHref(clave, valor) {
    if (!valor) return '';

    if (clave === 'whatsapp') {
      const numeros = valor.replace(/\D/g, '');
      return numeros.length >= 8 ? `https://wa.me/${numeros}` : '';
    }

    if (clave === 'phone') {
      const numeros = valor.replace(/[^\d+]/g, '');
      return numeros.length >= 6 ? `tel:${numeros}` : '';
    }

    if (clave === 'email') {
      // Se comprueba la forma antes de armar el mailto, para no generar un
      // enlace roto si el campo tiene cualquier cosa.
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor) ? `mailto:${valor}` : '';
    }

    return App.safeUrl(valor, '');
  }

  /**
   * El mapa embebido va en el src de un iframe, así que se vuelve a comprobar
   * acá aunque el servidor ya lo haya validado. Nunca está de más: si mañana
   * alguien toca la validación del backend, esta sigue en pie.
   */
  function safeEmbed(valor) {
    if (!valor) return '';
    try {
      const url = new URL(valor);
      const dominioOk = url.protocol === 'https:'
        && (url.hostname === 'google.com' || url.hostname.endsWith('.google.com'));
      const rutaOk = url.pathname.startsWith('/maps/embed');
      return dominioOk && rutaOk ? url.href : '';
    } catch {
      return '';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Escondido de bloques vacíos                                          */
  /* ------------------------------------------------------------------ */

  /**
   * Si el campo es opcional y vino vacío, se esconde para que no quede un
   * título suelto sin nada debajo.
   */
  function ajustarVisibilidad(el, hayValor) {
    if (!el.hasAttribute('data-content-optional')) return;
    const destino = el.closest('[data-content-block]') || el;
    destino.hidden = !hayValor;
  }

  /* ------------------------------------------------------------------ */
  /* Relleno                                                              */
  /* ------------------------------------------------------------------ */

  function aplicar(raiz = document) {
    // --- Textos ---
    raiz.querySelectorAll('[data-content]').forEach((el) => {
      const valor = get(el.dataset.content);
      // textContent, no innerHTML: lo que venga se muestra como texto.
      if (valor) el.textContent = valor;
      ajustarVisibilidad(el, Boolean(valor));
    });

    // --- Enlaces ---
    raiz.querySelectorAll('[data-content-href]').forEach((el) => {
      const clave = el.dataset.contentHref;
      const href = safeHref(clave, get(clave));

      if (href) {
        el.setAttribute('href', href);
        // Si el enlace no tiene texto propio, se le pone el valor.
        if (el.hasAttribute('data-content-text')) el.textContent = get(clave);
      }
      ajustarVisibilidad(el, Boolean(href));
    });

    // --- Mapa embebido ---
    raiz.querySelectorAll('[data-content-src]').forEach((el) => {
      const src = safeEmbed(get(el.dataset.contentSrc));
      if (src) el.setAttribute('src', src);
      ajustarVisibilidad(el, Boolean(src));
    });

    // --- Título de la portada, con una parte resaltada en ámbar ---
    //
    // El administrador puede marcar qué parte se resalta poniendo una barra
    // vertical:  "Un lugar donde el cine | se comparte".
    // Si no pone ninguna, se resalta la última palabra.
    raiz.querySelectorAll('[data-content-title]').forEach((el) => {
      const valor = get(el.dataset.contentTitle);
      if (!valor) return;

      let normal;
      let resaltado;

      if (valor.includes('|')) {
        const partes = valor.split('|');
        normal = partes.shift().trim();
        resaltado = partes.join(' ').trim();
      } else {
        const palabras = valor.trim().split(/\s+/);
        resaltado = palabras.length > 1 ? palabras.pop() : '';
        normal = palabras.join(' ');
      }

      el.textContent = '';
      if (normal) el.appendChild(document.createTextNode(`${normal} `));

      if (resaltado) {
        const destacada = document.createElement('span');
        destacada.textContent = resaltado;
        el.appendChild(destacada);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Carga                                                                */
  /* ------------------------------------------------------------------ */

  async function load() {
    if (cargado) { aplicar(); return datos; }

    try {
      const respuesta = await App.api('/api/site-content');
      datos = respuesta.data || {};
      cargado = true;
      aplicar();
    } catch (error) {
      // Si la API falla, la página se queda con los textos escritos en el
      // HTML. No se muestra ningún cartel de error: para quien visita el
      // sitio, la dirección de siempre sigue estando bien.
      console.warn('[contenido] no se pudo cargar, se usan los textos de respaldo:', error.message);

      // Los bloques opcionales que dependían de la API se esconden, para que
      // no quede un título de sección sin contenido.
      document.querySelectorAll('[data-content-optional]').forEach((el) => {
        ajustarVisibilidad(el, false);
      });
    }

    return datos;
  }

  // Arranca solo apenas se carga el archivo.
  load();

  return { load, get, aplicar, get datos() { return datos; } };
})();
