/* ==========================================================================
   eventos.js — llena la página /eventos.html con datos reales de la API.
   Depende de main.js, que define window.App (fetch, formatos y escape).
   ========================================================================== */

(function () {
  const grid = document.getElementById('eventsGrid');
  if (!grid) return; // Este script solo hace algo en la página de eventos.

  const form = document.getElementById('filtersForm');
  const selectCategory = document.getElementById('filterCategory');
  const selectStatus = document.getElementById('filterStatus');
  const inputSearch = document.getElementById('filterSearch');
  const btnClear = document.getElementById('filtersClear');
  const resultsCount = document.getElementById('resultsCount');
  const sampleBanner = document.getElementById('sampleBanner');

  const PLACEHOLDER_IMAGE = '/assets/evento-placeholder.svg';

  const STATUS_BADGE = {
    upcoming: '',                        // lo próximo no necesita aclaración
    finished: '<span class="badge badge--muted">Finalizado</span>',
    cancelled: '<span class="badge badge--velvet">Cancelado</span>'
  };

  /* ---------------------------------------------------------------------
     1. Filtros: se leen de la URL para que un enlace como
        /eventos.html?categoria=Cinema%20Moloko funcione al compartirlo.
     --------------------------------------------------------------------- */

  function readFiltersFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return {
      category: params.get('categoria') || '',
      status: params.get('estado') || '',
      search: params.get('buscar') || ''
    };
  }

  function writeFiltersToUrl(filters) {
    const params = new URLSearchParams();
    if (filters.category) params.set('categoria', filters.category);
    if (filters.status) params.set('estado', filters.status);
    if (filters.search) params.set('buscar', filters.search);

    const query = params.toString();
    const url = query ? `${window.location.pathname}?${query}` : window.location.pathname;
    // replaceState cambia la barra de direcciones sin recargar la página.
    window.history.replaceState({}, '', url);
  }

  /** Traduce los filtros de la interfaz a los que entiende la API. */
  function toApiQuery(filters) {
    const params = new URLSearchParams();
    if (filters.category) params.set('category', filters.category);
    if (filters.status) params.set('status', filters.status);
    if (filters.search) params.set('search', filters.search);
    params.set('limit', '60');
    return params.toString();
  }

  /* ---------------------------------------------------------------------
     2. Dibujo de una tarjeta
     --------------------------------------------------------------------- */

  /** Texto de disponibilidad según el estado del evento. */
  function availabilityText(ev) {
    if (ev.status === 'cancelled') return 'Actividad cancelada';
    if (ev.status === 'finished') return 'Finalizado';
    if (ev.capacity === 0) return 'Cupo sin definir';
    if (ev.isSoldOut) return 'Sin lugares';
    return `${ev.availableSpots} de ${ev.capacity} lugares`;
  }

  function capacityBar(ev) {
    if (ev.capacity === 0 || ev.status !== 'upcoming') return '';
    const ocupado = Math.round((ev.reservedSpots / ev.capacity) * 100);
    const pocos = ev.availableSpots <= Math.max(1, Math.round(ev.capacity * 0.15));
    // La barra muestra cuánto del cupo ya está tomado; se pone roja cuando
    // quedan pocos lugares. aria-hidden porque el dato ya está en texto arriba.
    return `<div class="capacity-bar${pocos ? ' is-low' : ''}" aria-hidden="true"
                 title="${ocupado}% del cupo reservado">
              <span style="width:${ocupado}%"></span>
            </div>`;
  }

  function actionButtons(ev) {
    const verDetalle = `<a class="btn btn--ghost btn--sm" href="/evento.html?id=${ev.id}">Ver detalle</a>`;

    if (ev.canReserve) {
      return verDetalle
        + `<a class="btn btn--primary btn--sm" href="/evento.html?id=${ev.id}#reservar">Reservar</a>`;
    }

    let motivo = 'No disponible';
    if (ev.status === 'cancelled') motivo = 'Cancelado';
    else if (ev.status === 'finished' || ev.isPast) motivo = 'Finalizado';
    else if (ev.isSoldOut) motivo = 'Sin lugares';

    return verDetalle
      + `<button class="btn btn--ghost btn--sm" type="button" disabled>${motivo}</button>`;
  }

  /**
   * Arma el HTML de una tarjeta.
   * TODO lo que viene de la base pasa por App.escape() antes de entrar al DOM.
   */
  function renderCard(ev) {
    const { day, month } = App.dateParts(ev.date);
    const imagen = App.safeUrl(ev.image, PLACEHOLDER_IMAGE);

    const hora = ev.time ? App.formatTime(ev.time) : 'Horario a confirmar';

    const muestra = ev.isSample
      ? '<span class="badge badge--velvet">Dato de ejemplo</span>'
      : '';

    return `
      <article class="card event-card is-${App.escape(ev.status)}">
        <a class="event-card__media" href="/evento.html?id=${ev.id}"
           aria-label="Ver detalle de ${App.escape(ev.title)}">
          <img src="${App.escape(imagen)}" alt="" loading="lazy">
          <span class="event-card__date">
            <span class="event-card__day">${App.escape(day)}</span>
            <span class="event-card__month">${App.escape(month)}</span>
          </span>
          <span class="event-card__tags">
            <span class="badge">${App.escape(ev.category)}</span>
            ${STATUS_BADGE[ev.status] || ''}
            ${muestra}
          </span>
        </a>

        <div class="event-card__body">
          <h3 class="event-card__title">
            <a href="/evento.html?id=${ev.id}">${App.escape(ev.title)}</a>
          </h3>

          <p class="event-card__desc">${App.escape(ev.description)}</p>

          <dl class="event-card__meta">
            <div>
              <dt>Horario</dt>
              <dd>${App.escape(hora)}</dd>
            </div>
            <div>
              <dt>Entrada</dt>
              <dd>${App.escape(App.formatPrice(ev.price))}</dd>
            </div>
            <div style="grid-column:1/-1">
              <dt>Disponibilidad</dt>
              <dd>${App.escape(availabilityText(ev))}</dd>
              ${capacityBar(ev)}
            </div>
          </dl>

          <div class="event-card__actions">${actionButtons(ev)}</div>
        </div>
      </article>
    `;
  }

  /* ---------------------------------------------------------------------
     3. Estados de la pantalla
     --------------------------------------------------------------------- */

  function showLoading() {
    grid.className = 'skeleton-grid';
    grid.innerHTML = '<div class="skeleton"></div>'.repeat(3);
    grid.setAttribute('aria-busy', 'true');
    if (resultsCount) resultsCount.textContent = 'Buscando eventos...';
  }

  function showEmpty(hayFiltros) {
    grid.className = '';
    grid.removeAttribute('aria-busy');
    grid.innerHTML = `
      <div class="state">
        <div class="state__icon" aria-hidden="true">◍</div>
        <h3>${hayFiltros ? 'No hay eventos con esos filtros' : 'Todavía no hay eventos publicados'}</h3>
        <p>${hayFiltros
          ? 'Probá quitando algún filtro o mirá la agenda completa.'
          : 'Cuando se cargue la programación desde el panel, va a aparecer acá. Mientras tanto, seguinos en Instagram para enterarte de las próximas funciones.'}</p>
        <div class="btn-row" style="justify-content:center">
          ${hayFiltros
            ? '<button class="btn btn--ghost" type="button" id="emptyClear">Ver todos los eventos</button>'
            : '<a class="btn btn--ghost" href="https://www.instagram.com/cinemamoloko/" target="_blank" rel="noopener">Ir a Instagram</a>'}
        </div>
      </div>`;

    const btn = document.getElementById('emptyClear');
    if (btn) btn.addEventListener('click', clearFilters);
  }

  function showError(mensaje) {
    grid.className = '';
    grid.removeAttribute('aria-busy');
    grid.innerHTML = `
      <div class="state state--error">
        <div class="state__icon" aria-hidden="true">⚠</div>
        <h3>No pudimos cargar los eventos</h3>
        <p>${App.escape(mensaje)}</p>
        <div class="btn-row" style="justify-content:center">
          <button class="btn btn--primary" type="button" id="retryBtn">Reintentar</button>
        </div>
      </div>`;

    const btn = document.getElementById('retryBtn');
    if (btn) btn.addEventListener('click', () => load());

    if (resultsCount) resultsCount.textContent = '';
  }

  /* ---------------------------------------------------------------------
     4. Carga desde la API
     --------------------------------------------------------------------- */

  async function load() {
    const filters = {
      category: selectCategory ? selectCategory.value : '',
      status: selectStatus ? selectStatus.value : '',
      search: inputSearch ? inputSearch.value.trim() : ''
    };

    writeFiltersToUrl(filters);
    showLoading();

    try {
      const respuesta = await App.api(`/api/events?${toApiQuery(filters)}`);
      const eventos = respuesta.data || [];

      const hayFiltros = Boolean(filters.category || filters.status || filters.search);

      if (!eventos.length) {
        showEmpty(hayFiltros);
        if (resultsCount) resultsCount.textContent = '';
        if (sampleBanner) sampleBanner.hidden = true;
        return;
      }

      grid.className = 'events-grid';
      grid.removeAttribute('aria-busy');
      grid.innerHTML = eventos.map(renderCard).join('');

      if (resultsCount) {
        const n = respuesta.meta.total;
        resultsCount.innerHTML = `<strong>${n}</strong> ${n === 1 ? 'evento' : 'eventos'}`
          + (hayFiltros ? ' con los filtros aplicados' : ' en la agenda');
      }

      // Si aparece al menos un dato de ejemplo, avisamos arriba de la grilla.
      if (sampleBanner) sampleBanner.hidden = !eventos.some((e) => e.isSample);
    } catch (error) {
      showError(error.message || 'Revisá que el servidor esté encendido y volvé a intentar.');
    }
  }

  /* ---------------------------------------------------------------------
     5. Armado de los selectores y enganche de eventos
     --------------------------------------------------------------------- */

  async function fillCategoryOptions(seleccionada) {
    if (!selectCategory) return;
    try {
      const { data } = await App.api('/api/events/meta/options');
      data.categories.forEach((cat) => {
        const option = document.createElement('option');
        option.value = cat;
        option.textContent = cat;
        if (cat === seleccionada) option.selected = true;
        selectCategory.appendChild(option);
      });
    } catch {
      // Si falla, el filtro queda solo con "Todas". No es motivo para romper
      // la página: el listado igual se puede cargar.
    }
  }

  function clearFilters() {
    if (selectCategory) selectCategory.value = '';
    if (selectStatus) selectStatus.value = '';
    if (inputSearch) inputSearch.value = '';
    load();
  }

  async function init() {
    const desdeUrl = readFiltersFromUrl();

    await fillCategoryOptions(desdeUrl.category);
    if (selectStatus) selectStatus.value = desdeUrl.status;
    if (inputSearch) inputSearch.value = desdeUrl.search;

    if (selectCategory) selectCategory.addEventListener('change', load);
    if (selectStatus) selectStatus.addEventListener('change', load);
    if (btnClear) btnClear.addEventListener('click', clearFilters);

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault(); // no recargamos la página: filtramos con fetch
        load();
      });
    }

    load();
  }

  init();
})();
