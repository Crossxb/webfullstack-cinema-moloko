/* ==========================================================================
   main.js — comportamiento común a todas las páginas públicas.
   Se carga en todas: index, eventos, evento y contacto.
   JavaScript vanilla, sin librerías.
   ========================================================================== */

/* --------------------------------------------------------------------------
   1. Menú móvil
   -------------------------------------------------------------------------- */
(function initNav() {
  const toggle = document.getElementById('navToggle');
  const nav = document.getElementById('mainNav');
  if (!toggle || !nav) return;

  toggle.addEventListener('click', () => {
    const abierto = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!abierto));
    toggle.setAttribute('aria-label', abierto ? 'Abrir menú' : 'Cerrar menú');
    nav.classList.toggle('is-open', !abierto);
  });

  // Al tocar un enlace del menú, lo cerramos.
  nav.addEventListener('click', (e) => {
    if (e.target.tagName === 'A') {
      toggle.setAttribute('aria-expanded', 'false');
      nav.classList.remove('is-open');
    }
  });

  // Escape también lo cierra (accesibilidad con teclado).
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) {
      toggle.setAttribute('aria-expanded', 'false');
      nav.classList.remove('is-open');
      toggle.focus();
    }
  });
})();

/* --------------------------------------------------------------------------
   2. Header con borde al hacer scroll
   -------------------------------------------------------------------------- */
(function initHeaderScroll() {
  const header = document.getElementById('siteHeader');
  if (!header) return;

  const actualizar = () => header.classList.toggle('is-scrolled', window.scrollY > 12);
  actualizar();
  window.addEventListener('scroll', actualizar, { passive: true });
})();

/* --------------------------------------------------------------------------
   3. Aparición suave de los bloques al entrar en pantalla
   -------------------------------------------------------------------------- */
(function initReveal() {
  const elementos = document.querySelectorAll('.reveal');
  if (!elementos.length) return;

  // Si el usuario pidió menos animaciones, mostramos todo de una.
  const sinAnimacion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (sinAnimacion || !('IntersectionObserver' in window)) {
    elementos.forEach((el) => { el.style.opacity = '1'; });
    return;
  }

  const observer = new IntersectionObserver((entradas) => {
    entradas.forEach((entrada, i) => {
      if (!entrada.isIntersecting) return;
      // Pequeño escalonado para que no aparezcan todos a la vez.
      entrada.target.style.animationDelay = `${Math.min(i * 70, 280)}ms`;
      entrada.target.classList.add('is-visible');
      observer.unobserve(entrada.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });

  elementos.forEach((el) => observer.observe(el));
})();

/* --------------------------------------------------------------------------
   4. Año actual en el pie de página
   -------------------------------------------------------------------------- */
(function initYear() {
  const el = document.getElementById('year');
  if (el) el.textContent = String(new Date().getFullYear());
})();

/* --------------------------------------------------------------------------
   5. Utilidades compartidas
   Las dejamos en window.App para reutilizarlas en eventos.js y reservas.js
   a partir de la Etapa 2.
   -------------------------------------------------------------------------- */
window.App = {
  /**
   * Pide datos a la API y siempre devuelve un objeto, nunca lanza HTML crudo.
   * @param {string} url
   * @param {RequestInit} [options]
   */
  async api(url, options = {}) {
    // Si el cuerpo es un FormData (subida de archivos), NO hay que poner
    // Content-Type a mano: el navegador tiene que armarlo él, porque incluye
    // un "boundary" aleatorio que separa las partes del formulario. Si lo
    // pisáramos con application/json, el servidor no podría leer el archivo.
    const esFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

    const cabeceras = {
      Accept: 'application/json',
      ...(options.body && !esFormData ? { 'Content-Type': 'application/json' } : {})
    };

    const res = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      // Va después del spread para que no lo pise, pero respetando lo que
      // haya mandado quien llama.
      headers: { ...cabeceras, ...(options.headers || {}) }
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      throw new Error('El servidor respondió algo inesperado. Probá de nuevo.');
    }

    if (!res.ok) {
      throw Object.assign(new Error(data.error || 'Ocurrió un error.'), {
        status: res.status,
        details: data.details
      });
    }

    return data;
  },

  /** Formatea "2026-09-12" como "vie 12 de septiembre". */
  formatDate(iso, opciones) {
    if (!iso) return '';
    const fecha = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(fecha.getTime())) return iso;
    return fecha.toLocaleDateString('es-AR', opciones || {
      weekday: 'short', day: 'numeric', month: 'long'
    });
  },

  /** Formatea "21:30" como "21:30 h". */
  formatTime(hora) {
    return hora ? `${hora.slice(0, 5)} h` : '';
  },

  /** Formatea un precio: 0 o null se muestra como "Entrada libre". */
  formatPrice(valor) {
    if (valor === null || valor === undefined || Number(valor) === 0) return 'Entrada libre';
    return new Intl.NumberFormat('es-AR', {
      style: 'currency', currency: 'ARS', maximumFractionDigits: 0
    }).format(Number(valor));
  },

  /**
   * Escapa texto antes de insertarlo en el DOM.
   *
   * OJO con la trampa que había acá antes: se usaba
   *     div.textContent = texto; return div.innerHTML;
   * Eso escapa &, < y >, pero NO las comillas. Sirve para meter texto entre
   * etiquetas, pero no para meterlo DENTRO de un atributo, que es lo que
   * hacemos todo el tiempo con src="..." y href="...".
   *
   * Con aquel método, una dirección como
   *     https://sitio.com/a.jpg" onerror="alert(1)
   * cerraba el src y agregaba un atributo onerror de verdad. Escapando
   * también las comillas, esa cadena queda entera adentro del src y no puede
   * hacer nada.
   */
  escape(texto) {
    return String(texto == null ? '' : texto)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  /**
   * Devuelve una dirección segura para usar en src o href.
   *
   * Solo deja pasar rutas internas (/algo) y http(s). Cualquier otra cosa
   * —por ejemplo javascript: — se descarta. Importa a partir de la Etapa 5,
   * cuando el panel permita pegar la URL de una imagen externa.
   */
  safeUrl(valor, fallback = '') {
    if (!valor) return fallback;
    const url = String(valor).trim();

    // Ruta interna del propio sitio (/uploads/..., /assets/...).
    // Se descarta "//" porque eso ya es otro dominio.
    if (url.startsWith('/') && !url.startsWith('//')) {
      return url.includes('"') || url.includes("'") ? fallback : url;
    }

    // Dirección externa: se normaliza con el propio analizador del navegador.
    // Eso convierte comillas y espacios en %22 y %20, así que la cadena que
    // sale ya no puede romper un atributo aunque falle el escapado.
    if (/^https?:\/\//i.test(url)) {
      try {
        return new URL(url).href;
      } catch {
        return fallback;
      }
    }

    return fallback;
  },

  /** Devuelve { day: '28', month: 'AGO' } para el chip de fecha de la tarjeta. */
  dateParts(iso) {
    if (!iso) return { day: '--', month: '' };
    const fecha = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(fecha.getTime())) return { day: '--', month: '' };
    return {
      day: String(fecha.getDate()).padStart(2, '0'),
      month: fecha.toLocaleDateString('es-AR', { month: 'short' }).replace('.', '').toUpperCase()
    };
  }
};
