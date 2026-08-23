/* ==========================================================================
   reservas.js (panel) — consulta y moderación de reservas.

   Consume:
     GET   /api/admin/reservations
     GET   /api/admin/reservations/:id
     PATCH /api/admin/reservations/:id/status
     GET   /api/admin/events   (para llenar el filtro de eventos)
   ========================================================================== */

(function () {
  const cuerpoTabla = document.getElementById('reservationsBody');
  if (!cuerpoTabla) return;

  const filtros = document.getElementById('filtersForm');
  const selEvento = document.getElementById('filterEvent');
  const selEstado = document.getElementById('filterStatus');
  const inpBuscar = document.getElementById('filterSearch');
  const btnLimpiar = document.getElementById('filtersClear');
  const contador = document.getElementById('resultsCount');

  const paginacion = document.getElementById('pagination');
  const infoPagina = document.getElementById('paginationInfo');
  const btnPrev = document.getElementById('prevPage');
  const btnNext = document.getElementById('nextPage');

  const COLUMNAS = 6;
  const POR_PAGINA = 25;

  const state = {
    reservas: [],
    offset: 0,
    total: 0,
    procesando: false
  };

  /* ------------------------------------------------------------------ */
  /* Tabla                                                                */
  /* ------------------------------------------------------------------ */

  function fila(r) {
    const fecha = App.formatDate(r.event.date, { day: '2-digit', month: 'short' });

    // Según el estado actual, qué acciones tienen sentido.
    const acciones = [];
    if (r.status !== 'confirmed') {
      acciones.push(`<button class="btn btn--ghost btn--icon" type="button" data-accion="confirmed" data-id="${r.id}">Confirmar</button>`);
    }
    if (r.status !== 'cancelled') {
      acciones.push(`<button class="btn btn--velvet btn--icon" type="button" data-accion="cancelled" data-id="${r.id}">Cancelar</button>`);
    }
    if (r.status === 'cancelled') {
      acciones.push(`<button class="btn btn--ghost btn--icon" type="button" data-accion="pending" data-id="${r.id}">Reactivar</button>`);
    }
    acciones.push(`<button class="btn btn--ghost btn--icon" type="button" data-accion="ver" data-id="${r.id}">Ver</button>`);

    return `
      <tr data-id="${r.id}">
        <td>
          <span class="cell-title">${App.escape(r.fullName)}</span>
          <span class="cell-sub">${App.escape(r.email)}</span>
        </td>
        <td>
          <span>${App.escape(r.event.title)}</span>
          <span class="cell-sub">${App.escape(fecha)} · ${App.escape(r.event.category)}</span>
        </td>
        <td class="cell-num">${r.quantity}</td>
        <td><code style="font-size:.82rem">${App.escape(r.publicCode)}</code></td>
        <td>${Admin.badgeEstado(r.status, r.statusLabel)}</td>
        <td class="cell-actions"><div class="row-actions">${acciones.join('')}</div></td>
      </tr>`;
  }

  /* ------------------------------------------------------------------ */
  /* Carga                                                                */
  /* ------------------------------------------------------------------ */

  function armarQuery() {
    const params = new URLSearchParams();
    if (selEvento.value) params.set('eventId', selEvento.value);
    if (selEstado.value) params.set('status', selEstado.value);
    const buscar = inpBuscar.value.trim();
    if (buscar) params.set('search', buscar);
    params.set('limit', String(POR_PAGINA));
    params.set('offset', String(state.offset));
    return params.toString();
  }

  function guardarFiltrosEnUrl() {
    const params = new URLSearchParams();
    if (selEvento.value) params.set('evento', selEvento.value);
    if (selEstado.value) params.set('estado', selEstado.value);
    if (inpBuscar.value.trim()) params.set('buscar', inpBuscar.value.trim());
    const query = params.toString();
    window.history.replaceState({}, '', query ? `?${query}` : window.location.pathname);
  }

  async function cargar() {
    cuerpoTabla.innerHTML = Admin.filaEstado(COLUMNAS, 'Cargando reservas...');
    guardarFiltrosEnUrl();

    try {
      const respuesta = await Admin.api(`/api/admin/reservations?${armarQuery()}`);
      state.reservas = respuesta.data;
      state.total = respuesta.meta.total;

      if (!state.reservas.length) {
        cuerpoTabla.innerHTML = Admin.filaEstado(COLUMNAS, 'No hay reservas con esos filtros.');
        contador.textContent = '';
        paginacion.hidden = true;
        return;
      }

      cuerpoTabla.innerHTML = state.reservas.map(fila).join('');

      const n = respuesta.meta.total;
      contador.innerHTML = `<strong>${n}</strong> ${n === 1 ? 'reserva' : 'reservas'}`;

      // Paginación
      const { page, pages } = respuesta.meta;
      paginacion.hidden = pages <= 1;
      infoPagina.textContent = `Página ${page} de ${pages}`;
      btnPrev.disabled = state.offset === 0;
      btnNext.disabled = !respuesta.meta.hasMore;
    } catch (error) {
      cuerpoTabla.innerHTML = Admin.filaEstado(
        COLUMNAS,
        `<span style="color:#ffb3ad">${App.escape(error.message || 'No pudimos cargar las reservas.')}</span>`
      );
      paginacion.hidden = true;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Cambios de estado                                                    */
  /* ------------------------------------------------------------------ */

  const TEXTOS = {
    confirmed: {
      title: 'Confirmar la reserva',
      message: 'La persona queda con el lugar asegurado. Los cupos no cambian: ya estaban descontados desde que reservó.',
      confirmText: 'Confirmar',
      danger: false
    },
    cancelled: {
      title: 'Cancelar la reserva',
      message: 'Los lugares vuelven a quedar disponibles para otras personas. Acordate de avisarle por correo o WhatsApp.',
      confirmText: 'Cancelar la reserva',
      danger: true
    },
    pending: {
      title: 'Reactivar la reserva',
      message: 'Vuelve a quedar pendiente y se descuentan otra vez los lugares del evento. Si ya no hay lugar, la operación se rechaza.',
      confirmText: 'Reactivar',
      danger: false
    }
  };

  async function cambiarEstado(id, estado) {
    // Bandera en memoria: evita que un doble clic mande dos pedidos.
    if (state.procesando) return;

    const ok = await Admin.confirmar(TEXTOS[estado]);
    if (!ok) return;

    state.procesando = true;
    // Bloqueamos los botones de esa fila mientras se procesa.
    const filaDom = cuerpoTabla.querySelector(`tr[data-id="${id}"]`);
    if (filaDom) filaDom.querySelectorAll('button').forEach((b) => { b.disabled = true; });

    try {
      const respuesta = await Admin.api(`/api/admin/reservations/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: estado })
      });

      Admin.toast(respuesta.meta.message || 'Estado actualizado.');
      Admin.cerrarModal('reservationModal');
      await cargar();
    } catch (error) {
      Admin.toast(error.message || 'No pudimos cambiar el estado.', 'error');
      if (filaDom) filaDom.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      // Recargamos igual: el rechazo suele venir de que los datos cambiaron.
      await cargar();
    } finally {
      state.procesando = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Detalle                                                              */
  /* ------------------------------------------------------------------ */

  function dato(etiqueta, valorHtml) {
    return `<div><dt>${App.escape(etiqueta)}</dt><dd>${valorHtml}</dd></div>`;
  }

  async function verDetalle(id) {
    const contenedor = document.getElementById('reservationDetail');
    const pista = document.getElementById('reservationHint');
    const acciones = document.getElementById('reservationActions');

    contenedor.innerHTML = '<p class="text-muted">Cargando...</p>';
    pista.hidden = true;
    acciones.innerHTML = '';
    Admin.abrirModal('reservationModal');

    try {
      const { data: r } = await Admin.api(`/api/admin/reservations/${id}`);

      document.getElementById('reservationModalSub').textContent =
        `Código ${r.publicCode} · creada el ${r.createdAt}`;

      const fecha = App.formatDate(r.event.date, {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
      });

      contenedor.innerHTML = [
        dato('Estado', Admin.badgeEstado(r.status, r.statusLabel)),
        dato('Nombre', App.escape(r.fullName)),
        dato('Correo', `<a href="mailto:${App.escape(r.email)}">${App.escape(r.email)}</a>`),
        dato('Teléfono', r.phone
          ? `<a href="https://wa.me/${App.escape(r.phone.replace(/\D/g, ''))}" target="_blank" rel="noopener">${App.escape(r.phone)}</a>`
          : '<span class="text-muted">no lo dejó</span>'),
        dato('Lugares', `${r.quantity} ${r.quantity === 1 ? 'lugar' : 'lugares'}`),
        dato('Evento', App.escape(r.event.title)),
        dato('Fecha', App.escape(fecha + (r.event.time ? ` · ${App.formatTime(r.event.time)}` : ''))),
        dato('Disponibles', `${r.event.availableSpots} de ${r.event.capacity}`),
        dato('Código', `<code>${App.escape(r.publicCode)}</code>`)
      ].join('');

      pista.textContent = r.status === 'pending'
        ? 'Esta reserva todavía está pendiente. Confirmala cuando hayas hablado con la persona.'
        : r.status === 'cancelled'
          ? 'Está cancelada: sus lugares ya volvieron al evento.'
          : 'Está confirmada. Los lugares siguen descontados del evento.';
      pista.hidden = false;

      const botones = [];
      if (r.status !== 'confirmed') {
        botones.push(`<button class="btn btn--primary" type="button" data-accion="confirmed" data-id="${r.id}">Confirmar</button>`);
      }
      if (r.status !== 'cancelled') {
        botones.push(`<button class="btn btn--velvet" type="button" data-accion="cancelled" data-id="${r.id}">Cancelar</button>`);
      } else {
        botones.push(`<button class="btn btn--ghost" type="button" data-accion="pending" data-id="${r.id}">Reactivar</button>`);
      }
      botones.push('<button class="btn btn--ghost" type="button" data-close-modal>Cerrar</button>');
      acciones.innerHTML = botones.join('');
    } catch (error) {
      contenedor.innerHTML = `<p class="notice notice--error">${App.escape(error.message || 'No pudimos cargar la reserva.')}</p>`;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Clics                                                                */
  /* ------------------------------------------------------------------ */

  function manejarClic(e) {
    const boton = e.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;

    const id = Number(boton.dataset.id);
    const accion = boton.dataset.accion;

    if (accion === 'ver') verDetalle(id);
    else cambiarEstado(id, accion);
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  async function cargarEventos() {
    try {
      const { data } = await Admin.api('/api/admin/events?limit=100');
      data.forEach((ev) => {
        const op = document.createElement('option');
        op.value = ev.id;
        op.textContent = `${ev.title} — ${App.formatDate(ev.date, { day: '2-digit', month: 'short' })}`;
        selEvento.appendChild(op);
      });
    } catch {
      // El filtro queda solo con "Todos": el listado igual funciona.
    }
  }

  function leerFiltrosDeUrl() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('evento')) selEvento.value = params.get('evento');
    if (params.get('estado')) selEstado.value = params.get('estado');
    if (params.get('buscar')) inpBuscar.value = params.get('buscar');
  }

  function reiniciarPagina() {
    state.offset = 0;
    cargar();
  }

  async function init() {
    Admin.init();

    const admin = await Admin.requireSession();
    if (!admin) return;

    await cargarEventos();
    leerFiltrosDeUrl();

    cuerpoTabla.addEventListener('click', manejarClic);
    document.getElementById('reservationActions').addEventListener('click', manejarClic);

    filtros.addEventListener('submit', (e) => { e.preventDefault(); reiniciarPagina(); });
    selEvento.addEventListener('change', reiniciarPagina);
    selEstado.addEventListener('change', reiniciarPagina);
    btnLimpiar.addEventListener('click', () => {
      selEvento.value = ''; selEstado.value = ''; inpBuscar.value = '';
      reiniciarPagina();
    });

    btnPrev.addEventListener('click', () => {
      state.offset = Math.max(0, state.offset - POR_PAGINA);
      cargar();
    });
    btnNext.addEventListener('click', () => {
      state.offset += POR_PAGINA;
      cargar();
    });

    await cargar();
  }

  init();
})();
