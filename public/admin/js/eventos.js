/* ==========================================================================
   eventos.js (panel) — alta, baja y modificación de eventos.

   Consume:
     GET    /api/admin/events
     GET    /api/admin/events/:id
     POST   /api/admin/events
     PUT    /api/admin/events/:id
     DELETE /api/admin/events/:id
     GET    /api/admin/meta/options
   ========================================================================== */

(function () {
  const cuerpoTabla = document.getElementById('eventsBody');
  if (!cuerpoTabla) return;

  const form = document.getElementById('eventForm');
  const formError = document.getElementById('eventFormError');
  const filtros = document.getElementById('filtersForm');
  const selEstado = document.getElementById('filterStatus');
  const selCategoria = document.getElementById('filterCategory');
  const inpBuscar = document.getElementById('filterSearch');
  const btnLimpiar = document.getElementById('filtersClear');
  const btnNuevo = document.getElementById('newEventBtn');
  const contador = document.getElementById('resultsCount');

  const COLUMNAS = 7;

  const state = {
    eventos: [],
    categorias: [],
    editandoId: null,
    guardando: false
  };

  /* ------------------------------------------------------------------ */
  /* Dibujo de la tabla                                                   */
  /* ------------------------------------------------------------------ */

  function textoCupos(ev) {
    if (ev.capacity === 0) return '<span class="text-muted">sin definir</span>';
    const pocos = ev.availableSpots <= Math.max(1, Math.round(ev.capacity * 0.15));
    const clase = ev.availableSpots === 0 || pocos ? 'text-low' : '';
    return `<span class="cell-num ${clase}">${ev.availableSpots}</span>
            <span class="cell-sub">de ${ev.capacity} · ${ev.reservedSpots} tomados</span>`;
  }

  /** "28 ago 2026" — corto, para que la columna no se parta en tres líneas. */
  function fechaCorta(iso) {
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    const mes = d.toLocaleDateString('es-AR', { month: 'short' }).replace('.', '');
    return `${String(d.getDate()).padStart(2, '0')} ${mes} ${d.getFullYear()}`;
  }

  function fila(ev) {
    const fecha = fechaCorta(ev.date);
    const hora = ev.time ? App.formatTime(ev.time) : 'sin hora';

    const marcaEjemplo = ev.isSample
      ? ' <span class="badge badge--velvet" style="font-size:.6rem">Ejemplo</span>'
      : '';

    // Un evento con reservas no se puede borrar: se avisa en el mismo botón.
    const puedeBorrar = ev.reservationsCount === 0;

    return `
      <tr data-id="${ev.id}">
        <td>
          <span class="cell-title">${App.escape(ev.title)}${marcaEjemplo}</span>
          <span class="cell-sub">${ev.reservationsCount} ${ev.reservationsCount === 1 ? 'reserva' : 'reservas'}</span>
        </td>
        <td>
          <span class="cell-num">${App.escape(fecha)}</span>
          <span class="cell-sub">${App.escape(hora)}</span>
        </td>
        <td>${App.escape(ev.category)}</td>
        <td class="cell-num">${App.escape(App.formatPrice(ev.price))}</td>
        <td>${textoCupos(ev)}</td>
        <td>${Admin.badgeEstado(ev.status, ev.statusLabel)}</td>
        <td class="cell-actions">
          <div class="row-actions">
            <button class="btn btn--ghost btn--icon" type="button" data-accion="editar" data-id="${ev.id}">Editar</button>
            ${ev.status !== 'cancelled'
              ? `<button class="btn btn--velvet btn--icon" type="button" data-accion="cancelar" data-id="${ev.id}">Cancelar</button>`
              : `<button class="btn btn--ghost btn--icon" type="button" data-accion="reactivar" data-id="${ev.id}">Reactivar</button>`}
            <button class="btn btn--ghost btn--icon" type="button" data-accion="borrar" data-id="${ev.id}"
                    ${puedeBorrar ? '' : 'disabled title="Tiene reservas: cancelalo en vez de borrarlo"'}>Borrar</button>
          </div>
        </td>
      </tr>`;
  }

  /* ------------------------------------------------------------------ */
  /* Carga del listado                                                    */
  /* ------------------------------------------------------------------ */

  function armarQuery() {
    const params = new URLSearchParams();
    if (selEstado.value) params.set('status', selEstado.value);
    if (selCategoria.value) params.set('category', selCategoria.value);
    const buscar = inpBuscar.value.trim();
    if (buscar) params.set('search', buscar);
    params.set('limit', '100');
    return params.toString();
  }

  function guardarFiltrosEnUrl() {
    const params = new URLSearchParams();
    if (selEstado.value) params.set('estado', selEstado.value);
    if (selCategoria.value) params.set('categoria', selCategoria.value);
    if (inpBuscar.value.trim()) params.set('buscar', inpBuscar.value.trim());
    const query = params.toString();
    window.history.replaceState({}, '', query ? `?${query}` : window.location.pathname);
  }

  async function cargar() {
    cuerpoTabla.innerHTML = Admin.filaEstado(COLUMNAS, 'Cargando eventos...');
    guardarFiltrosEnUrl();

    try {
      const respuesta = await Admin.api(`/api/admin/events?${armarQuery()}`);
      state.eventos = respuesta.data;

      if (!state.eventos.length) {
        cuerpoTabla.innerHTML = Admin.filaEstado(
          COLUMNAS,
          'No hay eventos con esos filtros. <br><br>'
          + '<button class="btn btn--ghost btn--sm" type="button" id="emptyNew">Crear el primero</button>'
        );
        const btn = document.getElementById('emptyNew');
        if (btn) btn.addEventListener('click', abrirNuevo);
        contador.textContent = '';
        return;
      }

      cuerpoTabla.innerHTML = state.eventos.map(fila).join('');
      const n = respuesta.meta.total;
      contador.innerHTML = `<strong>${n}</strong> ${n === 1 ? 'evento' : 'eventos'}`;
    } catch (error) {
      cuerpoTabla.innerHTML = Admin.filaEstado(
        COLUMNAS,
        `<span style="color:#ffb3ad">${App.escape(error.message || 'No pudimos cargar los eventos.')}</span>`
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* Formulario                                                           */
  /* ------------------------------------------------------------------ */

  function limpiarFormulario() {
    form.reset();
    document.getElementById('eventId').value = '';
    document.getElementById('fPrice').value = '0';
    document.getElementById('fCapacity').value = '0';
    Admin.pintarErrores(form, {});
    formError.hidden = true;
    document.getElementById('capacityHint').textContent = 'Cantidad total de lugares.';
  }

  function abrirNuevo() {
    state.editandoId = null;
    limpiarFormulario();
    document.getElementById('eventModalTitle').textContent = 'Nuevo evento';
    document.getElementById('eventModalSub').textContent = 'Los campos con * son obligatorios.';
    Admin.abrirModal('eventModal');
  }

  async function abrirEditar(id) {
    state.editandoId = id;
    limpiarFormulario();

    document.getElementById('eventModalTitle').textContent = 'Editar evento';
    Admin.abrirModal('eventModal');

    try {
      const { data: ev } = await Admin.api(`/api/admin/events/${id}`);

      document.getElementById('eventId').value = ev.id;
      document.getElementById('fTitle').value = ev.title;
      document.getElementById('fDescription').value = ev.description || '';
      document.getElementById('fDate').value = ev.date;
      document.getElementById('fTime').value = ev.time || '';
      document.getElementById('fCategory').value = ev.category;
      document.getElementById('fStatus').value = ev.status;
      document.getElementById('fPrice').value = ev.price;
      document.getElementById('fCapacity').value = ev.capacity;
      document.getElementById('fLocation').value = ev.location || '';
      document.getElementById('fImageUrl').value = ev.imageUrl || '';
      document.getElementById('fImagePath').value = ev.imagePath || '';
      document.getElementById('fExtra').value = ev.extraInfo || '';

      document.getElementById('eventModalSub').textContent =
        `${ev.reservationsCount} ${ev.reservationsCount === 1 ? 'reserva' : 'reservas'} · ${ev.reservedSpots} lugares tomados`;

      // Avisamos hasta dónde se puede bajar la capacidad, antes de que el
      // servidor rechace el cambio.
      const minimo = ev.reservedSpots;
      const campo = document.getElementById('fCapacity');
      campo.min = String(minimo);
      document.getElementById('capacityHint').textContent = minimo > 0
        ? `Cantidad total de lugares. No puede bajar de ${minimo}: ya están tomados.`
        : 'Cantidad total de lugares.';
    } catch (error) {
      formError.textContent = error.message || 'No pudimos cargar el evento.';
      formError.hidden = false;
    }
  }

  /** Arma el objeto que se manda a la API a partir del formulario. */
  function leerFormulario() {
    const datos = new FormData(form);
    const valor = (k) => String(datos.get(k) || '').trim();

    return {
      title: valor('title'),
      description: valor('description'),
      eventDate: valor('eventDate'),
      eventTime: valor('eventTime'),   // vacío = borrar la hora
      category: valor('category'),
      status: valor('status'),
      price: valor('price') === '' ? 0 : Number(valor('price')),
      capacity: valor('capacity') === '' ? 0 : Number(valor('capacity')),
      location: valor('location'),
      imageUrl: valor('imageUrl'),
      imagePath: valor('imagePath'),
      extraInfo: valor('extraInfo')
    };
  }

  /** Validación rápida en el navegador. El servidor la repite igual. */
  function validar(datos) {
    const errores = {};
    if (!datos.title || datos.title.length < 3) errores.title = 'Escribí un título de al menos 3 caracteres.';
    if (!datos.eventDate) errores.eventDate = 'Elegí una fecha.';
    if (!datos.category) errores.category = 'Elegí una categoría.';
    if (!Number.isFinite(datos.price) || datos.price < 0) errores.price = 'El precio no puede ser negativo.';
    if (!Number.isInteger(datos.capacity) || datos.capacity < 0) errores.capacity = 'La capacidad tiene que ser un número entero.';
    return errores;
  }

  async function guardar(e) {
    e.preventDefault();
    if (state.guardando) return;

    const datos = leerFormulario();
    const errores = validar(datos);

    Admin.pintarErrores(form, errores);
    formError.hidden = true;
    if (Object.keys(errores).length) return;

    state.guardando = true;
    Admin.setCargando(form, true);

    const editando = Boolean(state.editandoId);
    const url = editando ? `/api/admin/events/${state.editandoId}` : '/api/admin/events';

    try {
      const respuesta = await Admin.api(url, {
        method: editando ? 'PUT' : 'POST',
        body: JSON.stringify(datos)
      });

      Admin.cerrarModal('eventModal');
      Admin.toast(respuesta.meta.message || 'Listo.');
      await cargar();
    } catch (error) {
      if (error.details) Admin.pintarErrores(form, error.details);
      formError.textContent = error.message || 'No pudimos guardar el evento.';
      formError.hidden = false;
    } finally {
      state.guardando = false;
      Admin.setCargando(form, false);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Acciones de cada fila                                                */
  /* ------------------------------------------------------------------ */

  async function cambiarEstado(id, estado, textoConfirmacion) {
    const ok = await Admin.confirmar(textoConfirmacion);
    if (!ok) return;

    try {
      await Admin.api(`/api/admin/events/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: estado })
      });
      Admin.toast(estado === 'cancelled' ? 'Evento cancelado.' : 'Evento reactivado.');
      await cargar();
    } catch (error) {
      Admin.toast(error.message || 'No pudimos cambiar el estado.', 'error');
    }
  }

  async function borrar(id) {
    const ev = state.eventos.find((x) => x.id === id);

    const ok = await Admin.confirmar({
      title: 'Borrar el evento',
      message: `Se va a borrar "${ev ? ev.title : 'este evento'}" para siempre. Esta acción no se puede deshacer.`,
      confirmText: 'Borrar',
      danger: true
    });
    if (!ok) return;

    try {
      const respuesta = await Admin.api(`/api/admin/events/${id}`, { method: 'DELETE' });
      Admin.toast(respuesta.meta.message || 'Evento borrado.');
      await cargar();
    } catch (error) {
      // El caso típico: el evento tiene reservas. El mensaje del servidor ya
      // explica qué hacer, así que lo mostramos tal cual.
      Admin.toast(error.message || 'No pudimos borrar el evento.', 'error');
    }
  }

  function manejarClicTabla(e) {
    const boton = e.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;

    const id = Number(boton.dataset.id);
    const ev = state.eventos.find((x) => x.id === id);
    const titulo = ev ? ev.title : 'este evento';

    switch (boton.dataset.accion) {
      case 'editar':
        abrirEditar(id);
        break;
      case 'cancelar':
        cambiarEstado(id, 'cancelled', {
          title: 'Cancelar el evento',
          message: `"${titulo}" va a dejar de aceptar reservas. Las reservas que ya existen se conservan; avisales vos a las personas.`,
          confirmText: 'Cancelar el evento',
          danger: true
        });
        break;
      case 'reactivar':
        cambiarEstado(id, 'upcoming', {
          title: 'Reactivar el evento',
          message: `"${titulo}" va a volver a aparecer como próximo y a aceptar reservas.`,
          confirmText: 'Reactivar'
        });
        break;
      case 'borrar':
        borrar(id);
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Arranque                                                             */
  /* ------------------------------------------------------------------ */

  async function cargarCategorias() {
    try {
      const { data } = await Admin.api('/api/admin/meta/options');
      state.categorias = data.categories;

      data.categories.forEach((cat) => {
        const a = document.createElement('option');
        a.value = cat; a.textContent = cat;
        selCategoria.appendChild(a);

        const b = document.createElement('option');
        b.value = cat; b.textContent = cat;
        document.getElementById('fCategory').appendChild(b);
      });
    } catch {
      // Sin las categorías el filtro queda con "Todas" y el formulario vacío;
      // no vale la pena romper toda la pantalla por eso.
    }
  }

  function leerFiltrosDeUrl() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('estado')) selEstado.value = params.get('estado');
    if (params.get('categoria')) selCategoria.value = params.get('categoria');
    if (params.get('buscar')) inpBuscar.value = params.get('buscar');
    return params;
  }

  async function init() {
    Admin.init();

    const admin = await Admin.requireSession();
    if (!admin) return;

    await cargarCategorias();
    const params = leerFiltrosDeUrl();

    btnNuevo.addEventListener('click', abrirNuevo);
    form.addEventListener('submit', guardar);
    cuerpoTabla.addEventListener('click', manejarClicTabla);

    filtros.addEventListener('submit', (e) => { e.preventDefault(); cargar(); });
    selEstado.addEventListener('change', cargar);
    selCategoria.addEventListener('change', cargar);
    btnLimpiar.addEventListener('click', () => {
      selEstado.value = ''; selCategoria.value = ''; inpBuscar.value = '';
      cargar();
    });

    await cargar();

    // Enlaces con acción directa: ?nuevo=1 abre el formulario, ?id=5 edita.
    if (params.get('nuevo') === '1') abrirNuevo();
    else if (params.get('id')) abrirEditar(Number(params.get('id')));
  }

  init();
})();
