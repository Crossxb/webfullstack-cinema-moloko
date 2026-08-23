/**
 * seed.js — carga los datos iniciales de la base.
 *
 * Se ejecuta a mano:
 *     npm run db:seed      -> agrega/repone los datos de ejemplo
 *     npm run db:reset     -> vacía eventos, reservas y textos, y recarga
 *                             los ejemplos. NO toca los administradores.
 *     npm run db:reset -- --include-admins
 *                          -> además borra los usuarios del panel y sus
 *                             sesiones. Después hay que volver a correr
 *                             npm run create-admin.
 *
 * Dos reglas importantes:
 *
 * 1. Los eventos que carga este archivo son INVENTADOS, sirven solo para
 *    probar el sitio. Van marcados con is_sample = 1 y el título empieza con
 *    "[EJEMPLO]", y el frontend los muestra con un cartel de aviso. No hay
 *    forma de confundirlos con la programación real del centro cultural.
 *
 * 2. NO se crea ningún usuario administrador todavía. Eso pasa en la Etapa 4,
 *    donde la contraseña se guarda hasheada con bcrypt. Nunca vamos a escribir
 *    una contraseña en texto plano en la base.
 *
 * Detalle a tener en cuenta: varios eventos de ejemplo arrancan con
 * available_spots menor que capacity (por ejemplo 42 de 60) para poder mostrar
 * la barra de ocupación y el aviso de "últimos lugares". Esa diferencia
 * simula reservas anteriores, pero NO existe una fila en la tabla
 * reservations que las respalde. Es a propósito y solo pasa con los datos de
 * ejemplo: cuando cargues eventos reales desde el panel, cada lugar
 * descontado va a corresponder a una reserva de verdad.
 */

const db = require('./database');
const { today } = require('../src/utils/validators');

/* -------------------------------------------------------------------------
   Ayudante de fechas: devuelve YYYY-MM-DD desplazado N días desde hoy.
   Así los eventos de ejemplo siempre caen cerca de la fecha actual y se ven
   como "próximos" aunque corras el seed dentro de seis meses.
   ------------------------------------------------------------------------- */
function dateFromToday(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  const dia = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mes}-${dia}`;
}

const SAMPLE_LOCATION = 'El Observatorio Centro Cultural — Av. Independencia 1665, Santiago del Estero';

/* -------------------------------------------------------------------------
   Eventos de ejemplo
   ------------------------------------------------------------------------- */
const SAMPLE_EVENTS = [
  {
    title: '[EJEMPLO] Función de Cinema Moloko',
    description: 'Evento de prueba para ver cómo se muestra una función en el sitio. '
      + 'Proyección de una película, cocina abierta durante toda la noche y charla al final para quien se quiera quedar.',
    event_date: dateFromToday(5),
    event_time: '21:30',
    category: 'Cinema Moloko',
    price: 3500,
    capacity: 60,
    available_spots: 42,
    status: 'upcoming',
    extra_info: 'Dato de ejemplo. Reemplazá este evento desde el panel de administración.'
  },
  {
    title: '[EJEMPLO] Ciclo de cine a la gorra',
    description: 'Evento de prueba con entrada libre, para verificar que el precio 0 se muestre como "Entrada libre".',
    event_date: dateFromToday(9),
    event_time: '20:00',
    category: 'Proyección',
    price: 0,
    capacity: 60,
    available_spots: 58,
    status: 'upcoming',
    extra_info: 'Dato de ejemplo.'
  },
  {
    title: '[EJEMPLO] Noche de música en vivo',
    description: 'Evento de prueba con pocos lugares restantes, para verificar el aviso de "últimos lugares".',
    event_date: dateFromToday(14),
    event_time: '22:00',
    category: 'Música',
    price: 6000,
    capacity: 80,
    available_spots: 7,
    status: 'upcoming',
    extra_info: 'Dato de ejemplo.'
  },
  {
    title: '[EJEMPLO] Taller de radio y streaming',
    description: 'Evento de prueba sin lugares disponibles, para verificar el estado "agotado".',
    event_date: dateFromToday(19),
    event_time: '18:00',
    category: 'Taller',
    price: 8000,
    capacity: 20,
    available_spots: 0,
    status: 'upcoming',
    extra_info: 'Dato de ejemplo.'
  },
  {
    title: '[EJEMPLO] Feria de emprendedores',
    description: 'Evento de prueba de categoría Feria, con capacidad amplia y entrada libre.',
    event_date: dateFromToday(26),
    event_time: '17:00',
    category: 'Feria',
    price: 0,
    capacity: 120,
    available_spots: 120,
    status: 'upcoming',
    extra_info: 'Dato de ejemplo.'
  },
  {
    title: '[EJEMPLO] Función anterior de Cinema Moloko',
    description: 'Evento de prueba ya pasado, para verificar cómo se ve el estado "finalizado".',
    event_date: dateFromToday(-8),
    event_time: '21:30',
    category: 'Cinema Moloko',
    price: 3000,
    capacity: 60,
    available_spots: 0,
    status: 'finished',
    extra_info: 'Dato de ejemplo.'
  },
  {
    title: '[EJEMPLO] Actividad cancelada',
    description: 'Evento de prueba cancelado, para verificar que no se pueda reservar en él.',
    event_date: dateFromToday(12),
    event_time: '19:30',
    category: 'Actividad cultural',
    price: 2000,
    capacity: 40,
    available_spots: 40,
    status: 'cancelled',
    extra_info: 'Dato de ejemplo.'
  }
];

/* -------------------------------------------------------------------------
   Contenido editable del sitio
   is_confirmed = 1  -> dato verificado en una fuente pública
   is_confirmed = 0  -> PENDIENTE: hay que completarlo desde el panel
   ------------------------------------------------------------------------- */
const SITE_CONTENT = [
  {
    content_key: 'home_title', label: 'Título principal de la portada', type: 'text',
    value: 'Un lugar donde el cine se comparte', is_confirmed: 0, sort_order: 10
  },
  {
    content_key: 'home_intro', label: 'Texto de presentación de la portada', type: 'textarea',
    value: 'El Observatorio es un espacio cultural independiente y autogestivo que se sostiene '
      + 'con el aporte de sus socios. Programamos ciclos de cine, música en vivo, teatro, danza, '
      + 'talleres y encuentros para juntarnos alrededor de una pantalla, una mesa y una charla.',
    is_confirmed: 0, sort_order: 20
  },
  {
    content_key: 'about_center', label: 'Descripción del centro cultural', type: 'textarea',
    value: 'Somos un centro cultural independiente de Santiago del Estero. No dependemos de una '
      + 'programación oficial: lo que pasa acá lo arma la gente que viene.',
    is_confirmed: 0, sort_order: 30
  },
  {
    content_key: 'about_moloko', label: 'Descripción de Cinema Moloko', type: 'textarea',
    value: 'Cinema Moloko es nuestro ciclo de cine: una noche para ver una película en pantalla '
      + 'grande, comer algo, quedarse charlando y no salir corriendo cuando terminan los créditos.',
    is_confirmed: 0, sort_order: 40
  },
  {
    content_key: 'address', label: 'Dirección', type: 'text',
    value: 'Av. Independencia 1665, Santiago del Estero, Argentina',
    is_confirmed: 1, sort_order: 50
  },
  {
    content_key: 'schedule', label: 'Horarios de atención', type: 'textarea',
    value: '', is_confirmed: 0, sort_order: 60
  },
  {
    content_key: 'phone', label: 'Teléfono / WhatsApp', type: 'phone',
    value: '+54 9 3856 15-1122', is_confirmed: 1, sort_order: 70
  },
  {
    content_key: 'email', label: 'Correo electrónico', type: 'email',
    value: '', is_confirmed: 0, sort_order: 80
  },
  {
    content_key: 'instagram_url', label: 'Instagram de Cinema Moloko', type: 'url',
    value: 'https://www.instagram.com/cinemamoloko/', is_confirmed: 1, sort_order: 90
  },
  {
    content_key: 'instagram_cc_url', label: 'Instagram del centro cultural', type: 'url',
    value: 'https://www.instagram.com/elobservatoriocc/', is_confirmed: 1, sort_order: 100
  },
  {
    content_key: 'facebook_url', label: 'Facebook', type: 'url',
    value: 'https://www.facebook.com/elobservatoriocc', is_confirmed: 1, sort_order: 110
  },
  {
    content_key: 'maps_url', label: 'Enlace de Google Maps', type: 'url',
    value: 'https://www.google.com/maps/place/El+Observatorio+Centro+Cultural/@-27.8042058,-64.2436501,20z',
    is_confirmed: 1, sort_order: 120
  },
  {
    content_key: 'maps_embed_url', label: 'URL del mapa embebido (iframe)', type: 'url',
    value: '', is_confirmed: 0, sort_order: 130
  }
];

/* -------------------------------------------------------------------------
   Ejecución
   ------------------------------------------------------------------------- */

async function insertSampleEvents() {
  // Solo tocamos los eventos de ejemplo: si ya cargaste eventos reales desde
  // el panel, este script no los pisa.
  const borrados = await db.run('DELETE FROM events WHERE is_sample = 1');

  const sql = `
    INSERT INTO events (
      title, description, image_path, image_url, event_date, event_time,
      category, price, capacity, available_spots, status, location,
      extra_info, is_sample
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `;

  for (const ev of SAMPLE_EVENTS) {
    await db.run(sql, [
      ev.title,
      ev.description,
      null,                 // image_path: sin archivo subido
      null,                 // image_url: sin imagen externa
      ev.event_date,
      ev.event_time,
      ev.category,
      ev.price,
      ev.capacity,
      ev.available_spots,
      ev.status,
      SAMPLE_LOCATION,
      ev.extra_info
    ]);
  }

  return { borrados: borrados.changes, insertados: SAMPLE_EVENTS.length };
}

async function insertSiteContent() {
  // INSERT OR IGNORE: si la clave ya existe, la deja como está. Así volver a
  // correr el seed no borra los textos que hayas editado desde el panel.
  const sql = `
    INSERT OR IGNORE INTO site_content
      (content_key, value, label, type, is_confirmed, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `;

  let nuevos = 0;
  for (const item of SITE_CONTENT) {
    const res = await db.run(sql, [
      item.content_key, item.value, item.label,
      item.type, item.is_confirmed, item.sort_order
    ]);
    if (res.changes > 0) nuevos += 1;
  }

  return { nuevos, total: SITE_CONTENT.length };
}

/**
 * Vacía las tablas de contenido.
 *
 * Ojo con lo que NO borra: la tabla admins queda intacta. Si `--reset` se
 * llevara puesto tu usuario, cada vez que quisieras empezar con datos limpios
 * te quedarías afuera del panel y tendrías que volver a crear el
 * administrador. Para borrarlo también hay que pedirlo a propósito con
 * --include-admins.
 */
async function resetTables({ incluirAdmins = false } = {}) {
  console.log('  Modo --reset: vaciando las tablas de contenido...');

  // El orden importa: primero las tablas que dependen de otras.
  await db.run('DELETE FROM reservations');
  await db.run('DELETE FROM events');
  await db.run('DELETE FROM site_content');

  const tablas = ['events', 'reservations', 'site_content'];

  if (incluirAdmins) {
    console.log('  --include-admins: también se borran los administradores y sus sesiones.');
    await db.run('DELETE FROM sessions');
    await db.run('DELETE FROM admins');
    tablas.push('admins');
  } else {
    const admins = await db.get('SELECT COUNT(*) AS n FROM admins');
    console.log(`  Los administradores NO se tocan (${admins.n} guardados).`);
  }

  // Reinicia los contadores de id para que vuelvan a empezar en 1.
  const marcadores = tablas.map(() => '?').join(', ');
  await db.run(`DELETE FROM sqlite_sequence WHERE name IN (${marcadores})`, tablas);
}

async function main() {
  const reset = process.argv.includes('--reset');
  const incluirAdmins = process.argv.includes('--include-admins');

  console.log('');
  console.log('  Cargando datos iniciales');
  console.log('  ------------------------');

  await db.initialize({ silent: true });

  if (reset) await resetTables({ incluirAdmins });

  const eventos = await insertSampleEvents();
  const contenido = await insertSiteContent();

  const totalEventos = await db.get('SELECT COUNT(*) AS n FROM events');
  const totalReservas = await db.get('SELECT COUNT(*) AS n FROM reservations');

  console.log(`  Eventos de ejemplo: ${eventos.insertados} insertados (${eventos.borrados} anteriores reemplazados)`);
  console.log(`  Contenido del sitio: ${contenido.nuevos} claves nuevas de ${contenido.total}`);
  console.log(`  Total en la base: ${totalEventos.n} eventos, ${totalReservas.n} reservas`);
  console.log('');
  console.log('  Los eventos cargados son DATOS DE EJEMPLO (is_sample = 1).');
  console.log('  El usuario administrador se crea en la Etapa 4, con bcrypt.');
  console.log('');

  await db.close();
}

main().catch(async (error) => {
  console.error('\n  No se pudieron cargar los datos iniciales:\n', error.message, '\n');
  try { await db.close(); } catch { /* la conexión ya estaba cerrada */ }
  process.exitCode = 1;
});
