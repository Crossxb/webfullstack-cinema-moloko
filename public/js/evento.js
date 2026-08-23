/* ==========================================================================
   evento.js — página de detalle de un evento (/evento.html?id=5).

   Consume:
     GET  /api/events/:id
     GET  /api/reservations/meta/rules
     POST /api/reservations
   ========================================================================== */

(function () {
  const container = document.getElementById('eventDetail');
  if (!container) return;

  const crumb = document.getElementById('crumbTitle');
  const PLACEHOLDER_IMAGE = '/assets/evento-placeholder.svg';

  // Estado de la página. Se guarda acá para poder redibujar la tarjeta lateral
  // (por ejemplo, al bajar los cupos) sin volver a pedir todo a la API.
  const state = {
    event: null,
    rules: { minQuantity: 1, maxQuantity: 10, nameMaxLength: 60, phoneMaxLength: 30 },
    idempotencyKey: null,
    submitting: false
  };

  /* ------------------------------------------------------------------ */
  /* Iconos (SVG en línea, para no depender de ninguna librería)          */
  /* ------------------------------------------------------------------ */
  const ICON = {
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M16.5 5.5a3 3 0 0 1 0 5.6M18 20a5.5 5.5 0 0 0-2-4.3"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 12V4h8l9 9-8 8-9-9z"/><circle cx="7.5" cy="7.5" r="1.3"/></svg>'
  };

  function fact(icon, label, valueHtml, id) {
    return `<div>
              ${icon}
              <div>
                <dt>${App.escape(label)}</dt>
                <dd${id ? ` id="${id}"` : ''}>${valueHtml}</dd>
              </div>
            </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* Validación en el navegador                                           */
  /* Repite las mismas reglas que el servidor. No lo reemplaza: sirve     */
  /* para avisar al toque, sin esperar la respuesta.                      */
  /* ------------------------------------------------------------------ */

  const NAME_PATTERN = /^[\p{L}\p{M}'’.\- ]+$/u;
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const PHONE_PATTERN = /^[\d\s+()\-.]{6,30}$/;

  function validateForm(values, maxQuantity) {
    const errors = {};

    if (!values.firstName) errors.firstName = 'Escribí tu nombre.';
    else if (values.firstName.length < 2) errors.firstName = 'El nombre tiene que tener al menos 2 letras.';
    else if (!NAME_PATTERN.test(values.firstName)) errors.firstName = 'El nombre solo puede tener letras, espacios y guiones.';

    if (!values.lastName) errors.lastName = 'Escribí tu apellido.';
    else if (values.lastName.length < 2) errors.lastName = 'El apellido tiene que tener al menos 2 letras.';
    else if (!NAME_PATTERN.test(values.lastName)) errors.lastName = 'El apellido solo puede tener letras, espacios y guiones.';

    if (!values.email) errors.email = 'Escribí tu correo electrónico.';
    else if (!EMAIL_PATTERN.test(values.email)) errors.email = 'Ese correo no parece válido. Revisá que tenga @ y un dominio.';

    if (values.phone && !PHONE_PATTERN.test(values.phone)) {
      errors.phone = 'El teléfono solo puede tener números, espacios y los signos + ( ) -';
    }

    if (!values.quantity) {
      errors.quantity = 'Indicá cuántas personas van.';
    } else if (!/^\d+$/.test(values.quantity)) {
      errors.quantity = 'La cantidad tiene que ser un número entero.';
    } else {
      const n = Number(values.quantity);
      if (n < 1) errors.quantity = 'Tiene que ser al menos 1.';
      else if (n > maxQuantity) errors.quantity = `Como máximo ${maxQuantity} ${maxQuantity === 1 ? 'lugar' : 'lugares'}.`;
    }

    return errors;
  }

  /** Pinta (o borra) los mensajes de error debajo de cada campo. */
  function paintErrors(form, errors) {
    form.querySelectorAll('[data-error]').forEach((el) => {
      const campo = el.getAttribute('data-error');
      const mensaje = errors[campo];
      el.textContent = mensaje || '';
      el.hidden = !mensaje;

      const input = form.querySelector(`[name="${campo}"]`);
      if (input) {
        input.classList.toggle('has-error', Boolean(mensaje));
        input.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
      }
    });

    // Llevamos el foco al primer campo con problema, para no hacer buscar.
    const primero = Object.keys(errors)[0];
    if (primero) {
      const input = form.querySelector(`[name="${primero}"]`);
      if (input) input.focus();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Formulario de reserva                                                */
  /* ------------------------------------------------------------------ */

  /** Cuántos lugares se pueden pedir de una: lo que quede, con tope propio. */
  function maxSelectable(ev) {
    return Math.max(1, Math.min(ev.availableSpots, state.rules.maxQuantity));
  }

  function reservationFormHtml(ev) {
    const max = maxSelectable(ev);
    const nameMax = state.rules.nameMaxLength;

    return `
      <h3 class="reserve__title">Reservar lugar</h3>

      <form class="reserve-form" id="reservationForm" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="resFirstName">Nombre *</label>
            <input class="input" type="text" id="resFirstName" name="firstName"
                   maxlength="${nameMax}" autocomplete="given-name" required>
            <p class="field__error" data-error="firstName" hidden></p>
          </div>

          <div class="field">
            <label for="resLastName">Apellido *</label>
            <input class="input" type="text" id="resLastName" name="lastName"
                   maxlength="${nameMax}" autocomplete="family-name" required>
            <p class="field__error" data-error="lastName" hidden></p>
          </div>
        </div>

        <div class="field">
          <label for="resEmail">Correo electrónico *</label>
          <input class="input" type="email" id="resEmail" name="email"
                 maxlength="120" autocomplete="email" inputmode="email"
                 placeholder="nombre@correo.com" required>
          <p class="field__error" data-error="email" hidden></p>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="resPhone">Teléfono <span class="field__optional">(opcional)</span></label>
            <input class="input" type="tel" id="resPhone" name="phone"
                   maxlength="${state.rules.phoneMaxLength}" autocomplete="tel"
                   inputmode="tel" placeholder="385 615 1122">
            <p class="field__error" data-error="phone" hidden></p>
          </div>

          <div class="field">
            <label for="resQuantity">Personas *</label>
            <input class="input" type="number" id="resQuantity" name="quantity"
                   min="1" max="${max}" step="1" value="1" inputmode="numeric" required>
            <p class="field__error" data-error="quantity" hidden></p>
          </div>
        </div>

        <p class="notice notice--error" id="formError" role="alert" hidden></p>

        <button class="btn btn--primary btn--block" type="submit" id="submitBtn">
          <span class="btn__spinner" aria-hidden="true"></span>
          <span class="btn__label">Reservar lugar</span>
        </button>

        <p class="reserve__legal">
          Podés reservar hasta ${max} ${max === 1 ? 'lugar' : 'lugares'}.
          La reserva queda <strong>pendiente</strong> hasta que el centro cultural la confirme.
          No enviamos correos automáticos: guardá el código que aparece al terminar.
        </p>
      </form>`;
  }

  /** Bloque que explica por qué no se puede reservar. */
  function blockedHtml(ev) {
    if (ev.status === 'cancelled') {
      return `<div class="notice notice--error">
                <strong>Actividad cancelada.</strong>
                No se pueden hacer reservas para esta fecha.
              </div>`;
    }
    if (ev.status === 'finished' || ev.isPast) {
      return `<div class="notice">
                <strong>Esta función ya terminó.</strong>
                Mirá la agenda para ver las próximas fechas.
              </div>
              <div class="btn-row" style="margin-top:1rem">
                <a class="btn btn--ghost btn--block btn--sm" href="/eventos.html">Ver próximos eventos</a>
              </div>`;
    }
    if (ev.isSoldOut) {
      return `<div class="notice notice--error">
                <strong>No quedan lugares.</strong>
                Escribinos por WhatsApp para quedar en lista de espera.
              </div>
              <div class="btn-row" style="margin-top:1rem">
                <a class="btn btn--ghost btn--block btn--sm" target="_blank" rel="noopener"
                   href="https://wa.me/5493856151122">Escribir por WhatsApp</a>
              </div>`;
    }
    if (ev.capacity === 0) {
      return `<div class="notice">
                <strong>Cupo sin definir.</strong>
                Todavía no se cargó la capacidad de esta actividad. Consultanos por WhatsApp.
              </div>`;
    }
    return `<div class="notice">Por ahora esta actividad no admite reservas.</div>`;
  }

  /** Pantalla de confirmación, con los datos que pidió la persona. */
  function successHtml(reservation, submitted) {
    const lugares = reservation.quantity === 1 ? 'lugar' : 'lugares';

    return `
      <div class="reserve-success" role="status">
        <div class="reserve-success__icon" aria-hidden="true">✓</div>
        <h3>Reserva registrada</h3>
        <p class="reserve-success__lead">
          Guardá este código: es lo que te va a pedir el centro cultural al llegar.
        </p>

        <div class="reserve-code">
          <span id="reservationCode">${App.escape(reservation.publicCode)}</span>
          <button class="btn btn--ghost btn--sm" type="button" id="copyCodeBtn">Copiar</button>
        </div>

        <dl class="reserve-summary">
          <div>
            <dt>Evento</dt>
            <dd>${App.escape(reservation.event.title)}</dd>
          </div>
          <div>
            <dt>Fecha</dt>
            <dd>${App.escape(App.formatDate(reservation.event.date, { weekday: 'long', day: 'numeric', month: 'long' }))}${reservation.event.time ? ` · ${App.escape(App.formatTime(reservation.event.time))}` : ''}</dd>
          </div>
          <div>
            <dt>A nombre de</dt>
            <dd>${App.escape(submitted.firstName)} ${App.escape(submitted.lastName)}</dd>
          </div>
          <div>
            <dt>Lugares</dt>
            <dd>${App.escape(String(reservation.quantity))} ${lugares}</dd>
          </div>
          <div>
            <dt>Estado</dt>
            <dd><span class="badge badge--muted">${App.escape(reservation.statusLabel)}</span></dd>
          </div>
        </dl>

        <p class="reserve__legal">
          La reserva queda <strong>pendiente</strong> hasta que el centro cultural la confirme.
          Podés volver a verla en cualquier momento con tu código.
        </p>

        <div class="btn-row" style="margin-top:1.1rem">
          <a class="btn btn--ghost btn--block btn--sm" href="/eventos.html">Ver otros eventos</a>
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* Tarjeta lateral: se redibuja sola cuando cambian los cupos            */
  /* ------------------------------------------------------------------ */

  function availabilityHtml(ev) {
    if (ev.status === 'cancelled') return 'Actividad cancelada';
    if (ev.status === 'finished' || ev.isPast) return 'Función finalizada';
    if (ev.capacity === 0) return 'Cupo sin definir';
    if (ev.availableSpots === 0) return '<span class="text-low">Sin lugares</span>';

    const ocupado = Math.round((ev.reservedSpots / ev.capacity) * 100);
    const pocos = ev.availableSpots <= Math.max(1, Math.round(ev.capacity * 0.15));

    return `${ev.availableSpots} de ${ev.capacity} lugares
            <div class="capacity-bar${pocos ? ' is-low' : ''}" aria-hidden="true"
                 title="${ocupado}% del cupo reservado">
              <span style="width:${ocupado}%"></span>
            </div>`;
  }

  function asideHtml(ev, slotHtml) {
    const fechaLarga = App.formatDate(ev.date, {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });

    return `
      <div class="detail__price">${App.escape(App.formatPrice(ev.price))}</div>

      <dl class="detail__facts">
        ${fact(ICON.calendar, 'Fecha', App.escape(fechaLarga))}
        ${fact(ICON.clock, 'Hora', App.escape(ev.time ? App.formatTime(ev.time) : 'A confirmar'))}
        ${fact(ICON.pin, 'Lugar', App.escape(ev.location || 'El Observatorio Centro Cultural'))}
        ${fact(ICON.users, 'Disponibilidad', availabilityHtml(ev), 'availabilityValue')}
        ${fact(ICON.tag, 'Categoría', App.escape(ev.category))}
      </dl>

      <div id="reservationSlot">${slotHtml}</div>`;
  }

  /** Vuelve a dibujar la tarjeta lateral y engancha los eventos del formulario. */
  function renderAside(slotHtml) {
    const aside = document.getElementById('reservationAside');
    if (!aside) return;
    aside.innerHTML = asideHtml(state.event, slotHtml);
    attachFormHandlers();
    attachCopyHandler();
  }

  /* ------------------------------------------------------------------ */
  /* Envío del formulario                                                 */
  /* ------------------------------------------------------------------ */

  function setLoading(form, cargando) {
    const boton = form.querySelector('#submitBtn');
    const etiqueta = boton.querySelector('.btn__label');

    boton.disabled = cargando;
    boton.classList.toggle('is-loading', cargando);
    etiqueta.textContent = cargando ? 'Guardando reserva...' : 'Reservar lugar';

    // Los campos también se bloquean: evita que se editen a mitad del envío.
    form.querySelectorAll('input').forEach((i) => { i.disabled = cargando; });
  }

  function showFormError(form, mensaje) {
    const caja = form.querySelector('#formError');
    if (!caja) return;
    caja.innerHTML = mensaje ? App.escape(mensaje) : '';
    caja.hidden = !mensaje;
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const form = event.currentTarget;

    // Primera barrera contra el doble envío: una bandera en memoria. Es más
    // confiable que el atributo disabled, que se puede sacar desde la consola.
    if (state.submitting) return;

    const datos = new FormData(form);
    const values = {
      firstName: String(datos.get('firstName') || '').trim(),
      lastName: String(datos.get('lastName') || '').trim(),
      email: String(datos.get('email') || '').trim(),
      phone: String(datos.get('phone') || '').trim(),
      quantity: String(datos.get('quantity') || '').trim()
    };

    const errores = validateForm(values, maxSelectable(state.event));
    paintErrors(form, errores);
    showFormError(form, '');

    if (Object.keys(errores).length > 0) return;

    state.submitting = true;
    setLoading(form, true);

    try {
      const respuesta = await App.api('/api/reservations', {
        method: 'POST',
        body: JSON.stringify({
          eventId: state.event.id,
          firstName: values.firstName,
          lastName: values.lastName,
          email: values.email,
          phone: values.phone || null,
          quantity: Number(values.quantity),
          // Segunda barrera, esta sí a prueba de todo: aunque lleguen diez
          // pedidos, el servidor reconoce la clave y guarda una sola reserva.
          idempotencyKey: state.idempotencyKey
        })
      });

      const reserva = respuesta.data;

      // Actualizamos los cupos en pantalla sin recargar la página.
      state.event.availableSpots = reserva.event.availableSpots;
      state.event.reservedSpots = state.event.capacity - state.event.availableSpots;
      state.event.isSoldOut = state.event.capacity > 0 && state.event.availableSpots === 0;

      renderAside(successHtml(reserva, values));

      // Clave nueva por si la persona quiere hacer otra reserva más tarde.
      state.idempotencyKey = newIdempotencyKey();

      // Llevamos la vista a la confirmación (importante en celular).
      const aside = document.getElementById('reservationAside');
      if (aside) aside.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (error) {
      setLoading(form, false);

      // El servidor puede devolver un error por campo: lo mostramos ahí.
      if (error.details && typeof error.details === 'object') {
        paintErrors(form, error.details);
      }

      showFormError(form, error.message || 'No pudimos guardar la reserva. Probá de nuevo.');

      // Si el rechazo fue por falta de cupo, los números en pantalla quedaron
      // viejos: los volvemos a pedir para mostrar la realidad.
      if (error.status === 409) await refreshAvailability();
    } finally {
      state.submitting = false;
    }
  }

  /** Vuelve a pedir el evento y actualiza solo el bloque de disponibilidad. */
  async function refreshAvailability() {
    try {
      const { data } = await App.api(`/api/events/${state.event.id}`);
      state.event = data;

      const dd = document.getElementById('availabilityValue');
      if (dd) dd.innerHTML = availabilityHtml(data);

      // Si mientras tanto se agotó o se canceló, cambiamos el formulario por
      // el mensaje que corresponda.
      if (!data.canReserve) {
        const slot = document.getElementById('reservationSlot');
        if (slot) slot.innerHTML = blockedHtml(data);
      } else {
        const input = document.getElementById('resQuantity');
        if (input) input.max = String(maxSelectable(data));
      }
    } catch {
      // Si falla, dejamos los números como estaban: no vale la pena romper
      // la pantalla por no poder refrescar un dato.
    }
  }

  function attachFormHandlers() {
    const form = document.getElementById('reservationForm');
    if (!form) return;

    form.addEventListener('submit', handleSubmit);

    // Al corregir un campo, borramos su error para que no quede colgado.
    form.querySelectorAll('input').forEach((input) => {
      input.addEventListener('input', () => {
        const aviso = form.querySelector(`[data-error="${input.name}"]`);
        if (aviso && !aviso.hidden) {
          aviso.hidden = true;
          aviso.textContent = '';
          input.classList.remove('has-error');
          input.setAttribute('aria-invalid', 'false');
        }
      });
    });
  }

  function attachCopyHandler() {
    const boton = document.getElementById('copyCodeBtn');
    if (!boton) return;

    boton.addEventListener('click', async () => {
      const codigo = document.getElementById('reservationCode');
      if (!codigo) return;

      try {
        await navigator.clipboard.writeText(codigo.textContent.trim());
        boton.textContent = 'Copiado';
      } catch {
        // El portapapeles no está disponible en todos los navegadores ni en
        // conexiones sin HTTPS. En ese caso seleccionamos el texto para que
        // la persona pueda copiarlo a mano.
        const rango = document.createRange();
        rango.selectNodeContents(codigo);
        const seleccion = window.getSelection();
        seleccion.removeAllRanges();
        seleccion.addRange(rango);
        boton.textContent = 'Copialo a mano';
      }
      setTimeout(() => { boton.textContent = 'Copiar'; }, 2500);
    });
  }

  /** Clave única por intento de reserva. */
  function newIdempotencyKey() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    // Reserva para navegadores viejos que no tienen randomUUID.
    const azar = window.crypto && window.crypto.getRandomValues
      ? Array.from(window.crypto.getRandomValues(new Uint8Array(12)))
        .map((b) => b.toString(16).padStart(2, '0')).join('')
      : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    return `res-${Date.now().toString(36)}-${azar}`;
  }

  /* ------------------------------------------------------------------ */
  /* Estados de error de la página                                        */
  /* ------------------------------------------------------------------ */

  function showState({ icon, title, message, actionHtml }) {
    container.removeAttribute('aria-busy');
    container.innerHTML = `
      <div class="state${icon === '⚠' ? ' state--error' : ''}">
        <div class="state__icon" aria-hidden="true">${icon}</div>
        <h2>${App.escape(title)}</h2>
        <p>${App.escape(message)}</p>
        <div class="btn-row" style="justify-content:center">
          ${actionHtml || '<a class="btn btn--primary" href="/eventos.html">Ver todos los eventos</a>'}
        </div>
      </div>`;
    if (crumb) crumb.textContent = title;
  }

  /* ------------------------------------------------------------------ */
  /* Dibujo del detalle completo                                          */
  /* ------------------------------------------------------------------ */

  function render(ev) {
    const imagen = App.safeUrl(ev.image, PLACEHOLDER_IMAGE);

    const badgeEstado = ev.status === 'upcoming'
      ? ''
      : `<span class="badge ${ev.status === 'cancelled' ? 'badge--velvet' : 'badge--muted'}">${App.escape(ev.statusLabel)}</span>`;

    const badgeEjemplo = ev.isSample
      ? '<span class="badge badge--velvet">Dato de ejemplo</span>'
      : '';

    const avisoEjemplo = ev.isSample
      ? `<div class="sample-banner">
           <span aria-hidden="true">●</span>
           <span><strong>Este es un evento de ejemplo.</strong>
           Fue cargado con <code>npm run db:seed</code> para probar el sitio y no
           corresponde a la programación real de El Observatorio.</span>
         </div>`
      : '';

    const extra = ev.extraInfo
      ? `<div class="detail__extra">
           <h3>Información adicional</h3>
           <p>${App.escape(ev.extraInfo)}</p>
         </div>`
      : '';

    const slot = ev.canReserve ? reservationFormHtml(ev) : blockedHtml(ev);

    container.removeAttribute('aria-busy');
    container.innerHTML = `
      ${avisoEjemplo}

      <div class="detail__tags">
        <span class="badge">${App.escape(ev.category)}</span>
        ${badgeEstado}
        ${badgeEjemplo}
      </div>

      <h1 class="title-lg" style="max-width:20ch">${App.escape(ev.title)}</h1>

      <div class="detail" style="margin-top:2rem">
        <div>
          <div class="detail__media">
            <img src="${App.escape(imagen)}" alt="${App.escape(ev.title)}">
          </div>

          <div style="margin-top:1.75rem">
            <p class="detail__description">${App.escape(ev.description)}</p>
          </div>

          ${extra}
        </div>

        <aside class="detail__aside" id="reservationAside">
          ${asideHtml(ev, slot)}
        </aside>
      </div>

      <div class="btn-row">
        <a class="btn btn--ghost" href="/eventos.html">Volver a los eventos</a>
      </div>
    `;

    attachFormHandlers();

    document.title = `${ev.title} — El Observatorio Centro Cultural`;
    if (crumb) crumb.textContent = ev.title;
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  /** Pide al servidor los límites del formulario. Si falla, usa los de fábrica. */
  async function loadRules() {
    try {
      const { data } = await App.api('/api/reservations/meta/rules');
      state.rules = { ...state.rules, ...data };
    } catch {
      // Los valores por defecto de state.rules alcanzan para dibujar el form.
    }
  }

  async function init() {
    const id = new URLSearchParams(window.location.search).get('id');

    // Validamos el id acá también, para no hacer un pedido que ya sabemos malo.
    if (!id || !/^\d+$/.test(id)) {
      showState({
        icon: '◍',
        title: 'Falta indicar el evento',
        message: 'La dirección tiene que incluir el número de evento, por ejemplo /evento.html?id=1.'
      });
      return;
    }

    state.idempotencyKey = newIdempotencyKey();

    try {
      // Las dos consultas salen juntas: no hay motivo para esperar una y
      // después la otra.
      const [respuesta] = await Promise.all([
        App.api(`/api/events/${id}`),
        loadRules()
      ]);

      state.event = respuesta.data;
      render(state.event);
    } catch (error) {
      if (error.status === 404) {
        showState({
          icon: '◍',
          title: 'No encontramos ese evento',
          message: 'Puede que haya sido dado de baja o que el enlace esté mal.'
        });
        return;
      }
      showState({
        icon: '⚠',
        title: 'No pudimos cargar el evento',
        message: error.message || 'Revisá que el servidor esté encendido y volvé a intentar.',
        actionHtml: '<button class="btn btn--primary" type="button" id="retryBtn">Reintentar</button>'
      });
      const btn = document.getElementById('retryBtn');
      if (btn) btn.addEventListener('click', init);
    }
  }

  init();
})();
