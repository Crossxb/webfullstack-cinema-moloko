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

  // --- Imagen (Etapa 5) ---
  const inputArchivo = document.getElementById('fImageFile');
  const btnElegir = document.getElementById('pickImageBtn');
  const btnQuitar = document.getElementById('removeImageBtn');
  const preview = document.getElementById('imagePreviewImg');
  const previewVacio = document.getElementById('imageEmpty');
  const infoArchivo = document.getElementById('imageFileInfo');
  const textoReglas = document.getElementById('imageRules');

  const COLUMNAS = 7;
  const PLACEHOLDER = '/assets/evento-placeholder.svg';

  const state = {
    eventos: [],
    categorias: [],
    editandoId: null,
    guardando: false,

    // Reglas de subida. Se piden al servidor para no repetir los números acá.
    imageRules: {
      maxBytes: 5 * 1024 * 1024,
      maxMb: 5,
      allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
      allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp']
    },

    // Archivo elegido pero todavía no enviado.
    imageFile: null,
    // La persona tocó "Quitar imagen" sobre una que ya estaba guardada.
    imageRemoved: false,
    // Ruta de la imagen que el evento tiene HOY en la base.
    currentImagePath: null,
    // URL temporal de la vista previa, para liberarla después.
    previewUrl: null
  };

  /** 184320 -> "180 KB" */
  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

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

    // Miniatura de la imagen actual, para verla sin abrir el formulario.
    const imagen = App.safeUrl(ev.image, PLACEHOLDER);
    const miniatura = `<img class="cell-thumb" src="${App.escape(imagen)}" alt="" loading="lazy">`;

    return `
      <tr data-id="${ev.id}">
        <td>
          <div class="cell-with-thumb">
            ${miniatura}
            <span>
              <span class="cell-title">${App.escape(ev.title)}${marcaEjemplo}</span>
              <span class="cell-sub">${ev.reservationsCount} ${ev.reservationsCount === 1 ? 'reserva' : 'reservas'}${ev.image ? '' : ' · sin imagen'}</span>
            </span>
          </div>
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

  /* ------------------------------------------------------------------ */
  /* Imagen: vista previa y selección                                     */
  /* ------------------------------------------------------------------ */

  /** Muestra una imagen en el recuadro de vista previa (o lo deja vacío). */
  function mostrarPreview(src) {
    if (src) {
      preview.src = src;
      preview.hidden = false;
      previewVacio.hidden = true;
    } else {
      preview.removeAttribute('src');
      preview.hidden = true;
      previewVacio.hidden = false;
    }
  }

  /** Libera la URL temporal que crea el navegador para la vista previa. */
  function liberarPreview() {
    if (state.previewUrl) {
      URL.revokeObjectURL(state.previewUrl);
      state.previewUrl = null;
    }
  }

  /** Deja el bloque de imagen como si no hubiera nada. */
  function resetImagen(rutaActual) {
    liberarPreview();
    state.imageFile = null;
    state.imageRemoved = false;
    state.currentImagePath = rutaActual || null;

    inputArchivo.value = '';
    infoArchivo.hidden = true;
    infoArchivo.textContent = '';

    mostrarPreview(rutaActual ? App.safeUrl(rutaActual, '') : '');
    btnQuitar.hidden = !rutaActual;
    btnElegir.textContent = rutaActual ? 'Cambiar imagen' : 'Elegir archivo';

    const aviso = form.querySelector('[data-error="image"]');
    if (aviso) { aviso.hidden = true; aviso.textContent = ''; }
  }

  /** Muestra un error del bloque de imagen. */
  function errorImagen(mensaje) {
    const aviso = form.querySelector('[data-error="image"]');
    if (!aviso) return;
    aviso.textContent = mensaje || '';
    aviso.hidden = !mensaje;
  }

  /**
   * Revisa el archivo elegido antes de mandarlo.
   *
   * Esto NO reemplaza la validación del servidor: es solo para avisar rápido.
   * El navegador puede mentir sobre el tipo, así que el servidor vuelve a
   * revisar todo, incluidos los primeros bytes del archivo.
   */
  function validarArchivo(file) {
    const reglas = state.imageRules;

    if (!file) return 'Elegí un archivo.';
    if (file.size === 0) return 'El archivo está vacío.';
    if (file.size > reglas.maxBytes) {
      return `La imagen pesa ${formatBytes(file.size)} y el máximo son ${reglas.maxMb} MB.`;
    }
    if (!reglas.allowedMimes.includes(file.type)) {
      return `Solo se aceptan ${reglas.allowedExtensions.join(', ')}. Este archivo es "${file.type || 'de tipo desconocido'}".`;
    }
    return null;
  }

  function alElegirArchivo() {
    const file = inputArchivo.files && inputArchivo.files[0];
    if (!file) return;

    const problema = validarArchivo(file);
    if (problema) {
      errorImagen(problema);
      inputArchivo.value = '';
      return;
    }

    errorImagen('');
    liberarPreview();

    state.imageFile = file;
    state.imageRemoved = false;

    // createObjectURL genera una dirección temporal que apunta al archivo que
    // está en la computadora de la persona. No se sube nada todavía.
    state.previewUrl = URL.createObjectURL(file);
    mostrarPreview(state.previewUrl);

    infoArchivo.textContent = `${file.name} · ${formatBytes(file.size)}`;
    infoArchivo.hidden = false;
    btnQuitar.hidden = false;
    btnElegir.textContent = 'Elegir otro';
  }

  function alQuitarImagen() {
    if (state.imageFile) {
      // Todavía no se subió nada: alcanza con descartar la elección.
      resetImagen(state.currentImagePath);
      return;
    }
    // Había una imagen guardada: se marca para borrar al guardar el evento.
    liberarPreview();
    state.imageRemoved = true;
    state.imageFile = null;
    mostrarPreview('');
    infoArchivo.textContent = 'La imagen se va a quitar al guardar.';
    infoArchivo.hidden = false;
    btnQuitar.hidden = true;
    btnElegir.textContent = 'Elegir archivo';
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
    resetImagen(null);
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

      // La vista previa arranca mostrando lo que el evento tiene hoy.
      resetImagen(ev.imagePath || null);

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
      // --- Paso 1: guardar los datos del evento (JSON) ---
      const respuesta = await Admin.api(url, {
        method: editando ? 'PUT' : 'POST',
        body: JSON.stringify(datos)
      });

      const eventoId = respuesta.data.id;
      let avisoImagen = '';

      // --- Paso 2: la imagen, si hay algo que hacer con ella ---
      //
      // Va en un pedido aparte, después de guardar el evento, por dos motivos:
      // al crear todavía no existe el id al que asociarla, y así los endpoints
      // que ya funcionaban siguen recibiendo JSON común y no multipart.
      if (state.imageFile) {
        Admin.setCargando(form, true, 'Subiendo imagen...');
        try {
          const fd = new FormData();
          fd.append('image', state.imageFile);
          const subida = await Admin.api(`/api/admin/events/${eventoId}/image`, {
            method: 'POST',
            body: fd
          });
          avisoImagen = ` ${subida.meta.message}`;
        } catch (error) {
          // El evento SÍ se guardó: hay que decirlo, o la persona va a creer
          // que perdió todo lo que escribió.
          Admin.cerrarModal('eventModal');
          await cargar();
          Admin.toast(
            `El evento se guardó, pero la imagen no: ${error.message || 'error al subir'}`,
            'error'
          );
          return;
        }
      } else if (state.imageRemoved && state.currentImagePath) {
        try {
          await Admin.api(`/api/admin/events/${eventoId}/image`, { method: 'DELETE' });
          avisoImagen = ' Se quitó la imagen.';
        } catch (error) {
          avisoImagen = ` (la imagen no se pudo quitar: ${error.message})`;
        }
      }

      Admin.cerrarModal('eventModal');
      Admin.toast((respuesta.meta.message || 'Listo.') + avisoImagen);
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

  /** Pide al servidor los límites de subida, para mostrarlos y validar acá. */
  async function cargarReglasImagen() {
    try {
      const { data } = await Admin.api('/api/admin/events/meta/image-rules');
      state.imageRules = { ...state.imageRules, ...data };
      textoReglas.textContent =
        `${data.allowedExtensions.join(', ')}. Hasta ${data.maxMb} MB.`;
    } catch {
      // Se quedan los valores por defecto: el servidor valida igual.
    }
  }

  async function init() {
    Admin.init();

    const admin = await Admin.requireSession();
    if (!admin) return;

    await Promise.all([cargarCategorias(), cargarReglasImagen()]);
    const params = leerFiltrosDeUrl();

    btnNuevo.addEventListener('click', abrirNuevo);
    form.addEventListener('submit', guardar);
    cuerpoTabla.addEventListener('click', manejarClicTabla);

    // --- Imagen ---
    btnElegir.addEventListener('click', () => inputArchivo.click());
    inputArchivo.addEventListener('change', alElegirArchivo);
    btnQuitar.addEventListener('click', alQuitarImagen);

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
