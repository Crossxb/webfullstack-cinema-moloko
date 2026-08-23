/* ==========================================================================
   dashboard.js — pantalla de resumen del panel.
   Consume GET /api/admin/summary.
   ========================================================================== */

(function () {
  const statGrid = document.getElementById('statGrid');
  const upcomingList = document.getElementById('upcomingList');
  const recentList = document.getElementById('recentList');
  const lowList = document.getElementById('lowList');

  function stat(label, valor, clase, pista) {
    return `<div class="stat">
              <span class="stat__label">${App.escape(label)}</span>
              <span class="stat__value ${clase || ''}">${App.escape(String(valor))}</span>
              ${pista ? `<span class="stat__hint">${App.escape(pista)}</span>` : ''}
            </div>`;
  }

  function vacio(mensaje) {
    return `<li style="justify-content:center;color:var(--text-dim)">${App.escape(mensaje)}</li>`;
  }

  function renderStats(data) {
    const ev = data.events;
    const re = data.reservations;

    const lugaresTomados = re.spotsByStatus.pending + re.spotsByStatus.confirmed;

    statGrid.innerHTML = [
      stat('Eventos', ev.total, '', `${ev.byStatus.upcoming} próximos`),
      stat('Próximos', ev.byStatus.upcoming, 'is-amber', `${ev.byStatus.finished} finalizados`),
      stat('Reservas', re.total, '', `${lugaresTomados} lugares tomados`),
      stat('Pendientes', re.byStatus.pending, re.byStatus.pending > 0 ? 'is-amber' : '', 'esperan confirmación'),
      stat('Poca disponibilidad', ev.lowAvailability.length, ev.lowAvailability.length ? 'is-low' : '', 'eventos casi llenos')
    ].join('');
  }

  function itemEvento(ev) {
    const fecha = App.formatDate(ev.date, { weekday: 'short', day: 'numeric', month: 'short' });
    const hora = ev.time ? ` · ${App.formatTime(ev.time)}` : '';
    const cupo = ev.capacity === 0
      ? 'sin cupo definido'
      : `${ev.availableSpots} de ${ev.capacity} libres`;

    return `<li>
              <span class="mini-list__main">
                <a class="mini-list__title" href="/admin/eventos.html?id=${ev.id}">${App.escape(ev.title)}</a>
                <span class="mini-list__sub">${App.escape(fecha + hora)} · ${App.escape(ev.category)}</span>
              </span>
              <span class="mini-list__sub">${App.escape(cupo)}</span>
            </li>`;
  }

  function itemReserva(r) {
    const fecha = App.formatDate(r.event.date, { day: 'numeric', month: 'short' });
    return `<li>
              <span class="mini-list__main">
                <a class="mini-list__title" href="/admin/reservas.html?buscar=${encodeURIComponent(r.publicCode)}">${App.escape(r.fullName)}</a>
                <span class="mini-list__sub">${App.escape(r.event.title)} · ${App.escape(fecha)} · ${r.quantity} ${r.quantity === 1 ? 'lugar' : 'lugares'}</span>
              </span>
              ${Admin.badgeEstado(r.status, r.statusLabel)}
            </li>`;
  }

  async function init() {
    Admin.init();

    const admin = await Admin.requireSession();
    if (!admin) return;

    try {
      const { data } = await Admin.api('/api/admin/summary');

      renderStats(data);

      upcomingList.innerHTML = data.events.upcoming.length
        ? data.events.upcoming.map(itemEvento).join('')
        : vacio('No hay eventos próximos cargados.');

      recentList.innerHTML = data.reservations.recent.length
        ? data.reservations.recent.map(itemReserva).join('')
        : vacio('Todavía no hay reservas.');

      lowList.innerHTML = data.events.lowAvailability.length
        ? data.events.lowAvailability.map(itemEvento).join('')
        : vacio('Ningún evento próximo está por llenarse.');
    } catch (error) {
      statGrid.innerHTML = `<div class="notice notice--error" style="grid-column:1/-1">
        ${App.escape(error.message || 'No pudimos cargar el resumen.')}</div>`;
      [upcomingList, recentList, lowList].forEach((l) => { if (l) l.innerHTML = vacio('Sin datos.'); });
    }
  }

  init();
})();
