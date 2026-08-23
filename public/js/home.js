/* ==========================================================================
   home.js — completa el bloque "Próxima función" de la portada.

   Regla de esta etapa: NO cambiar el diseño de la página de inicio.
   Por eso este script reutiliza exactamente las mismas clases CSS que ya
   tenía el bloque estático, y si la API falla o no hay eventos próximos,
   deja el contenido original tal cual estaba. En el peor caso, la portada
   se ve igual que antes.
   ========================================================================== */

(function () {
  const slot = document.getElementById('featuredEvent');
  if (!slot) return;

  const PLACEHOLDER_IMAGE = '/assets/evento-placeholder.svg';

  function render(ev) {
    const imagen = App.safeUrl(ev.image, PLACEHOLDER_IMAGE);

    const fecha = App.formatDate(ev.date, { day: 'numeric', month: 'long' });
    const hora = ev.time ? App.formatTime(ev.time) : 'A confirmar';

    const disponibilidad = ev.capacity === 0
      ? 'Cupo sin definir'
      : (ev.isSoldOut ? 'Sin lugares' : `${ev.availableSpots} lugares`);

    const badgeEjemplo = ev.isSample
      ? '<span class="badge badge--velvet" style="margin-left:.4rem">Dato de ejemplo</span>'
      : '';

    const botonReserva = ev.canReserve
      ? `<a class="btn btn--primary btn--sm" href="/evento.html?id=${ev.id}#reservar">Reservar lugar</a>`
      : '';

    slot.innerHTML = `
      <div class="featured">
        <div class="featured__media">
          <img src="${App.escape(imagen)}" alt="" loading="lazy">
        </div>
        <div class="featured__body">
          <span class="badge">${App.escape(ev.category)}</span>${badgeEjemplo}

          <div class="featured__date" style="margin-top:.9rem">
            ${App.escape(fecha)} <small>${App.escape(hora)}</small>
          </div>

          <h3 class="title-lg" style="font-size:1.8rem">
            <a href="/evento.html?id=${ev.id}" style="color:inherit">${App.escape(ev.title)}</a>
          </h3>

          <p class="text-muted">${App.escape(ev.description)}</p>

          <div class="data-row">
            <div>
              <span class="label">Entrada</span>
              <span class="value">${App.escape(App.formatPrice(ev.price))}</span>
            </div>
            <div>
              <span class="label">Disponibilidad</span>
              <span class="value">${App.escape(disponibilidad)}</span>
            </div>
          </div>

          <div class="btn-row" style="margin-top:1.25rem">
            <a class="btn btn--ghost btn--sm" href="/evento.html?id=${ev.id}">Ver detalle</a>
            ${botonReserva}
          </div>
        </div>
      </div>`;
  }

  async function init() {
    try {
      const { data } = await App.api('/api/events?status=upcoming&limit=1');
      if (data && data.length) render(data[0]);
      // Si no hay eventos próximos no tocamos nada: queda el texto de
      // "Agenda en preparación" que ya estaba escrito en el HTML.
    } catch {
      // Silencio a propósito. Un error de red no debe romper la portada.
    }
  }

  init();
})();
