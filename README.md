# El Observatorio Centro Cultural — sitio web

Sitio web full stack para **El Observatorio Centro Cultural** (Santiago del Estero,
Argentina), con foco en su ciclo de cine **Cinema Moloko**.

> Estado del proyecto: **Etapa 3 de 6 completada.**
> El README definitivo se escribe en la Etapa 6.

---

## Tecnologías

| Capa | Herramienta |
|---|---|
| Frontend | HTML5, CSS3, JavaScript vanilla (sin frameworks) |
| Backend | Node.js + Express.js |
| Base de datos | SQLite (paquete `sqlite3`) |
| Autenticación | bcrypt + express-session *(Etapa 4)* |
| Configuración | dotenv |

---

## Requisitos

- **Node.js 18 o superior** (probado con Node 22). Verificalo con `node -v`.
- npm (viene con Node).

---

## Instalación y ejecución

```bash
# 1. Pararse en la carpeta del proyecto
cd webfullstack-cinema-moloko

# 2. Instalar las dependencias
npm install

# 3. Crear tu archivo de variables de entorno a partir del ejemplo
copy .env.example .env      # Windows (CMD)
# cp .env.example .env      # Linux / macOS / Git Bash

# 4. Cargar los datos de ejemplo en la base
npm run db:seed

# 5. Levantar el servidor
npm start
```

Después abrí <http://localhost:3000> en el navegador.

### Scripts disponibles

| Comando | Qué hace |
|---|---|
| `npm start` | Levanta el servidor |
| `npm run dev` | Igual, pero se reinicia solo al guardar un archivo |
| `npm run db:seed` | Repone los eventos de ejemplo, sin tocar lo que hayas cargado vos |
| `npm run db:reset` | Vacía **todas** las tablas y vuelve a cargar los datos de ejemplo |

Para detener el servidor: **Ctrl + C**.

---

## Estructura del proyecto

```
webfullstack-cinema-moloko/
├── package.json          Dependencias y scripts
├── .env.example          Plantilla de variables de entorno
├── .gitignore            Qué NO se sube a git (.env, node_modules, la base)
├── server.js             Punto de entrada: prepara la base y levanta el servidor
├── database/
│   ├── database.js       Conexión a SQLite + run/get/all con promesas + transacciones
│   ├── migrations.js     Actualiza bases creadas con un esquema anterior
│   ├── schema.sql        Las 4 tablas, índices y triggers
│   ├── seed.js           Datos iniciales (eventos de ejemplo + textos del sitio)
│   └── observatorio.db   La base en sí (la crea Node; está ignorada en git)
├── src/
│   ├── app.js            Configuración de Express (middlewares y rutas)
│   ├── routes/
│   │   ├── index.js              Router principal de /api
│   │   ├── eventRoutes.js        Rutas públicas de eventos
│   │   └── reservationRoutes.js  Rutas públicas de reservas
│   ├── controllers/
│   │   ├── eventController.js        Valida y responde /api/events
│   │   └── reservationController.js  Valida y responde /api/reservations
│   ├── services/
│   │   ├── eventService.js       Único archivo que escribe SQL sobre eventos
│   │   └── reservationService.js Reserva atómica y descuento de cupos
│   ├── middleware/
│   │   ├── errorHandler.js   404 y errores
│   │   └── rateLimit.js      Tope de pedidos por IP
│   └── utils/
│       ├── config.js         Lectura del .env
│       ├── constants.js      Categorías, estados y reglas del formulario
│       ├── validators.js     Chequeos de fecha, hora, correo, enteros
│       ├── codes.js          Código público de reserva y ocultado de datos
│       ├── httpError.js      Errores con código HTTP
│       └── asyncHandler.js   Atrapa errores de funciones async
├── public/
│   ├── index.html        Portada
│   ├── eventos.html      Listado con filtros
│   ├── evento.html       Detalle de un evento + formulario de reserva
│   ├── contacto.html     Contacto y ubicación (se completa en Etapa 6)
│   ├── 404.html
│   ├── css/styles.css    Hoja de estilos única
│   ├── js/
│   │   ├── main.js       Común a todas las páginas + utilidades (window.App)
│   │   ├── home.js       Completa "Próxima función" en la portada
│   │   ├── eventos.js    Listado con filtros
│   │   └── evento.js     Detalle, formulario de reserva y confirmación
│   ├── assets/           Imágenes del sitio
│   └── admin/            Panel privado (Etapas 4 y 5)
└── uploads/              Imágenes subidas desde el panel (Etapa 5)
```

### Cómo se relacionan las capas

```
navegador  ->  routes  ->  controllers  ->  services  ->  database  ->  SQLite
             (qué URL)   (valida y      (escribe el    (abre la
                          responde)      SQL)           conexión)
```

Cada capa solo conoce a la de al lado. El controlador nunca escribe SQL y el
servicio nunca sabe que existe una petición HTTP. Si mañana cambiamos de base de
datos, se reescribe `services/` y nada más.

---

## Base de datos

Cuatro tablas, definidas en `database/schema.sql`:

| Tabla | Para qué | Etapa en que se usa |
|---|---|---|
| `admins` | Usuarios del panel privado (solo `password_hash`, nunca la contraseña) | 4 |
| `events` | Eventos y funciones | 2 |
| `reservations` | Reservas del público, con `event_id` apuntando a `events` | 3 |
| `site_content` | Textos y datos editables del sitio (clave / valor) | 6 |

Detalles importantes:

- **`PRAGMA foreign_keys = ON`** se activa al conectar. Sin eso SQLite ignora las
  claves foráneas y el `ON DELETE CASCADE` de `reservations` no funcionaría.
- Los **CHECK** de la tabla repiten las listas de categorías y estados. Es
  redundancia a propósito: la base es la última defensa contra datos inválidos.
- `CHECK (available_spots <= capacity)` impide que queden más lugares libres que
  la capacidad total.
- Cuatro **triggers** actualizan `updated_at` en cada `UPDATE`.
- Los eventos cargados por `seed.js` llevan `is_sample = 1` y el sitio los muestra
  con un cartel de "dato de ejemplo".

### Columnas de `reservations`

| Columna | Para qué |
|---|---|
| `id` | Identificador interno. **Nunca sale por la API.** |
| `public_code` | Código aleatorio tipo `OBS-7K3FQ-9WXM2`. Es lo único con lo que se consulta una reserva desde afuera. |
| `idempotency_key` | Clave que genera el navegador en cada intento. Índice único: impide guardar la misma reserva dos veces. |
| `event_id` | A qué evento pertenece (`ON DELETE CASCADE`). |
| `first_name`, `last_name`, `email`, `phone` | Datos de contacto. El teléfono es opcional. |
| `quantity` | Cuántos lugares (mínimo 1, tope 10 por reserva). |
| `status` | `pending`, `confirmed` o `cancelled`. Toda reserva nueva nace `pending`. |
| `created_at`, `updated_at` | Fechas, `updated_at` lo mantiene un trigger. |

### Migraciones

`schema.sql` usa `CREATE TABLE IF NOT EXISTS`, que crea tablas nuevas pero **no
modifica** las que ya existen. Si venías de la Etapa 2, tu `observatorio.db`
tenía la tabla `reservations` vieja (con `people` y `reservation_code`).

`database/migrations.js` la actualiza sola al arrancar el servidor, sin que
pierdas datos. En la consola vas a ver algo así la primera vez:

```
Migraciones aplicadas:
  · reservations: columna "people" renombrada a "quantity"
  · reservations: columna "reservation_code" renombrada a "public_code"
  · reservations: columna "idempotency_key" agregada
```

Es idempotente: correrlo mil veces da el mismo resultado. **No hace falta que
borres la base ni que corras `npm run db:reset`.**

---

## API REST

### Endpoints públicos

| Método | Ruta | Qué devuelve |
|---|---|---|
| GET | `/api/health` | `{ ok: true }`; sirve para probar que la API responde |
| GET | `/api/events` | Listado de eventos, con filtros opcionales |
| GET | `/api/events/:id` | Un evento por su id |
| GET | `/api/events/meta/options` | Categorías y estados válidos, para armar los filtros |
| POST | `/api/reservations` | Crea una reserva y descuenta los lugares |
| GET | `/api/reservations/:publicCode` | Una reserva, buscada por su **código público** |
| GET | `/api/reservations/meta/rules` | Límites del formulario (tope de personas, largos máximos) |

No existe ninguna ruta pública que liste **todas** las reservas: eso expondría
nombres, correos y teléfonos de todo el mundo. El listado completo va a estar en
`/api/admin/reservations` a partir de la Etapa 5, detrás del inicio de sesión.

### `POST /api/reservations`

Cuerpo esperado:

```json
{
  "eventId": 1,
  "firstName": "Cross",
  "lastName": "Leguizamón",
  "email": "cross@example.com",
  "phone": "385 615 1122",
  "quantity": 2,
  "idempotencyKey": "3f9c1a7e-..."
}
```

`phone` es opcional. `idempotencyKey` la genera el navegador con
`crypto.randomUUID()` y sirve para que un doble clic no cree dos reservas.

Respuestas:

- **201** — se creó la reserva (`meta.duplicated: false`).
- **200** — esa `idempotencyKey` ya se había usado: devuelve la reserva que ya
  existía, sin descontar lugares de nuevo (`meta.duplicated: true`).
- **400** — datos inválidos; `details` trae el error de cada campo.
- **409** — no se pudo reservar: evento cancelado, finalizado, agotado o sin
  lugares suficientes. **La base no se modifica.**
- **429** — demasiados intentos desde la misma conexión.

### `GET /api/reservations/:publicCode`

La consulta se hace con el código, no con el id numérico. Y la respuesta
**oculta datos personales**: no incluye el teléfono, el apellido sale como
inicial y el correo va enmascarado.

```json
{
  "ok": true,
  "data": {
    "publicCode": "OBS-HNYF5-N48J7",
    "status": "pending",
    "statusLabel": "Pendiente",
    "quantity": 2,
    "firstName": "Cross",
    "lastNameInitial": "L.",
    "emailMasked": "cro•••@example.com",
    "createdAt": "2026-08-23 18:36:43",
    "event": { "id": 1, "title": "...", "date": "2026-08-28", "availableSpots": 40 }
  }
}
```

### Filtros de `GET /api/events`

| Parámetro | Ejemplo | Notas |
|---|---|---|
| `category` | `?category=Cinema Moloko` | Tiene que ser una categoría válida, si no da 400 |
| `status` | `?status=upcoming` | `upcoming`, `finished` o `cancelled` |
| `date` | `?date=2026-09-12` | Fecha exacta, formato `AAAA-MM-DD` |
| `from` / `to` | `?from=2026-09-01&to=2026-09-30` | Rango de fechas |
| `search` | `?search=taller` | Busca en título y descripción |
| `limit` / `offset` | `?limit=10&offset=10` | Paginación; `limit` máximo 100 |

### Forma de las respuestas

Éxito de un listado:

```json
{
  "ok": true,
  "data": [ { "id": 1, "title": "...", "date": "2026-08-28", "...": "..." } ],
  "meta": { "total": 7, "count": 7, "limit": 24, "offset": 0, "hasMore": false, "filters": {} }
}
```

Error:

```json
{
  "ok": false,
  "error": "La categoría \"Cumbia\" no existe.",
  "code": "BAD_REQUEST",
  "details": { "category": "Valores válidos: Cinema Moloko, Proyección, ..." }
}
```

> El campo `stack` solo aparece cuando `NODE_ENV=development`. En producción
> nunca se filtran detalles técnicos.

### Endpoints previstos para etapas siguientes

```
Etapa 4   POST   /api/auth/login · POST /api/auth/logout · GET /api/auth/me
Etapa 5   POST   /api/admin/events · PUT /api/admin/events/:id · DELETE /api/admin/events/:id
          GET    /api/admin/reservations · PUT /api/admin/reservations/:id
Etapa 6   GET    /api/site-content · PUT /api/admin/site-content
```

---

## Cómo verificar que todo funciona

**1. La base existe**

Después de `npm run db:seed` tiene que aparecer el archivo
`database/observatorio.db`. La consola muestra cuántos eventos cargó.

**2. La API responde** — pegá estas direcciones en el navegador:

```
http://localhost:3000/api/health
http://localhost:3000/api/events
http://localhost:3000/api/events/1
http://localhost:3000/api/events?status=upcoming
http://localhost:3000/api/events?category=Cinema%20Moloko
```

**3. Los errores se manejan bien** — estas tienen que dar error, no romperse:

```
http://localhost:3000/api/events?category=Cumbia      -> 400
http://localhost:3000/api/events?date=2026-13-40      -> 400
http://localhost:3000/api/events/abc                  -> 400
http://localhost:3000/api/events/9999                 -> 404
```

**4. El sitio muestra los datos**

```
http://localhost:3000/eventos.html
http://localhost:3000/evento.html?id=1
```

Probá los filtros: la dirección del navegador se actualiza sola
(`?categoria=Cinema+Moloko`), así podés compartir un listado filtrado.

**5. Con el servidor apagado**, recargá `/eventos.html`: tiene que aparecer el
cartel "No pudimos cargar los eventos" con un botón de reintentar, no una
página en blanco.

**6. Las reservas funcionan** — entrá a `http://localhost:3000/evento.html?id=1`,
completá el formulario y reservá. Fijate que:

- Aparece la confirmación con el código `OBS-XXXXX-XXXXX`.
- El número de "Disponibilidad" baja solo, sin recargar la página.
- Copiando el código en `http://localhost:3000/api/reservations/OBS-XXXXX-XXXXX`
  se ve la reserva, sin teléfono y con el correo tapado.

**7. Las reservas imposibles se rechazan** — probá reservar en:

```
/evento.html?id=4   -> agotado    (no muestra formulario)
/evento.html?id=6   -> finalizado (no muestra formulario)
/evento.html?id=7   -> cancelado  (no muestra formulario)
```

Y con la API directamente, para saltear el navegador:

```bash
curl -X POST http://localhost:3000/api/reservations ^
  -H "Content-Type: application/json" ^
  -d "{\"eventId\":7,\"firstName\":\"Ana\",\"lastName\":\"Perez\",\"email\":\"ana@example.com\",\"quantity\":1}"
```

(en Linux/macOS/Git Bash, cambiá `^` por `\`). Tiene que devolver **409** con
`EVENT_CANCELLED`, y los cupos del evento 7 quedar iguales.

**8. Los cupos no se pueden sobrevender** — el evento 3 tiene 7 lugares. Si
mandás 14 pedidos a la vez, tienen que entrar exactamente 7.

---

## Seguridad aplicada

- **Consultas parametrizadas** en todo el proyecto: los valores viajan aparte del
  texto SQL, así que un título con comillas o un `'; DROP TABLE` se guarda como
  texto, no como código.
- **Escapado en el frontend**: todo lo que sale de la base pasa por
  `App.escape()` antes de entrar al DOM. Un evento titulado
  `<img src=x onerror=alert(1)>` se muestra como texto literal.
- **`App.safeUrl()`** filtra las direcciones de imagen: solo deja pasar rutas
  internas y `http(s)`.
- **Validación en las dos puntas**: el navegador valida para dar una respuesta
  rápida, el servidor valida de nuevo porque el navegador se puede saltear.
- **Sin contraseñas en texto plano**: `seed.js` no crea ningún administrador.
  Eso se hace en la Etapa 4, guardando solo el hash de bcrypt.
- **Códigos impredecibles**: la reserva se consulta con `public_code`, no con el
  id. Son 10 caracteres de un alfabeto de 30 (unas 5,9 × 10^14 combinaciones),
  generados con `crypto.randomInt`, que es un generador criptográfico y sin
  sesgo. Con ids correlativos, cualquiera podría probar 1, 2, 3 y leer datos
  ajenos.
- **Menos datos expuestos**: la respuesta pública nunca incluye el teléfono, el
  apellido sale como inicial y el correo enmascarado.
- **Reserva atómica**: comprobar disponibilidad y descontarla es una sola
  sentencia SQL dentro de `BEGIN IMMEDIATE`. No hay ventana entre "mirar" y
  "restar", así que dos personas no pueden llevarse el mismo asiento.
- **Idempotencia**: cada intento manda una clave única. Si llega dos veces, el
  servidor devuelve la reserva que ya existe. Deshabilitar el botón no alcanza,
  porque se puede volver a habilitar desde la consola del navegador.
- **Tope de pedidos por IP**: 20 intentos de reserva cada 10 minutos
  (`src/middleware/rateLimit.js`). Es un agregado que no estaba pedido, pero
  `POST /api/reservations` es una ruta pública que escribe en la base y sin
  freno un script podría llenarla de reservas falsas. Si molesta mientras
  probás, subí `max` en `src/routes/reservationRoutes.js`.

### Cómo se evita la sobreventa

Lo **incorrecto** sería:

```
1. SELECT available_spots        -> "hay 3, alcanza"
2. INSERT de la reserva
3. UPDATE available_spots = available_spots - 2
```

Entre el paso 1 y el 3 puede colarse otro pedido que lea los mismos 3 lugares y
también crea que alcanza: se venden 4 lugares de 3.

Lo que hace `reservationService.createReservation()`:

```sql
UPDATE events
   SET available_spots = available_spots - ?
 WHERE id = ?
   AND status = 'upcoming'
   AND event_date >= ?
   AND capacity > 0
   AND available_spots >= ?
```

Comprobar y restar son la **misma** operación. Si el `UPDATE` no tocó ninguna
fila (`changes === 0`), la condición no se cumplió: ahí recién se averigua el
motivo exacto y se lanza el error, que dispara el `ROLLBACK` y deja la base
igual que antes.

Además, `database.js` **encola** las transacciones. Todo el proyecto comparte
una sola conexión a SQLite, y como las funciones son asincrónicas, entre nuestro
`BEGIN` y nuestro `COMMIT` el servidor podría empezar a atender otro pedido que
haga un segundo `BEGIN` sobre la misma conexión — SQLite responde *"cannot start
a transaction within a transaction"*. La cola de promesas hace que las
transacciones corran una detrás de otra.

---

## Datos del centro cultural

### Confirmados por fuentes públicas

| Dato | Valor | Fuente |
|---|---|---|
| Nombre | El Observatorio Centro Cultural | Google Maps / redes |
| Dirección | Av. Independencia 1665, Santiago del Estero | El Liberal, 03/2024 |
| Coordenadas | -27.8041762, -64.2437229 | Google Maps |
| WhatsApp | +54 9 3856 15-1122 | El Liberal, 03/2024 |
| Instagram | [@cinemamoloko](https://www.instagram.com/cinemamoloko/) · [@elobservatoriocc](https://www.instagram.com/elobservatoriocc/) | redes |
| Facebook | [/elobservatoriocc](https://www.facebook.com/elobservatoriocc) · [/cinemamoloko](https://www.facebook.com/cinemamoloko/) | redes |
| Naturaleza | Espacio cultural independiente y autogestivo, sostenido por sus socios | El Liberal, 03/2024 |
| Actividades | Ciclos de cine, música en vivo, teatro y danza, café literario, biblioteca, talleres | El Liberal, 03/2024 |
| Membresía | "Club Cultural del Obse", con beneficios para socios | El Liberal, 03/2024 |
| Precios | "Aranceles accesibles y precios populares" | El Liberal, 03/2024 |

Estos valores ya están cargados en la tabla `site_content` con
`is_confirmed = 1`.

### Pendientes de confirmar

Cargados en `site_content` con `is_confirmed = 0`, editables desde el panel en
la Etapa 6:

- Horarios de atención *(vacío)*.
- Correo electrónico de contacto *(vacío)*.
- URL del mapa embebido *(vacío)*.
- Textos oficiales de presentación del centro y de Cinema Moloko.
- Fotos reales (hoy hay ilustraciones de ejemplo en `public/assets/`).

> **Nota sobre Cinema Moloko:** una nota de El Liberal describe el ciclo "Moloko"
> creado por Marcelo Hoyoz y Gerónimo Martínez, que se proyectaba los miércoles y
> jueves en las salas Hércules y Adatise. Esa nota **no** lo vincula explícitamente
> con El Observatorio, así que el sitio no afirma esa relación: los textos sobre
> Moloko son genéricos y editables.

---

## Datos de ejemplo

`npm run db:seed` carga **7 eventos inventados** para poder probar el sitio.
Están pensados para cubrir todos los casos: entrada paga, entrada libre, pocos
lugares, agotado, finalizado y cancelado.

Cómo se distinguen de un evento real:

1. El título empieza con `[EJEMPLO]`.
2. En la base tienen `is_sample = 1`.
3. El sitio les pone una etiqueta roja **"Dato de ejemplo"** y muestra un cartel
   de aviso arriba del listado.

Para borrarlos cuando cargues eventos reales:

```sql
DELETE FROM events WHERE is_sample = 1;
```

o directamente `npm run db:reset` para empezar de cero.

> Un detalle: varios eventos de ejemplo arrancan con menos lugares disponibles
> que capacidad (por ejemplo 42 de 60) para poder mostrar la barra de ocupación
> y el aviso de "últimos lugares". Esa diferencia **simula** reservas
> anteriores, pero no hay filas en `reservations` que las respalden. Solo pasa
> con los datos de ejemplo; con eventos reales cada lugar descontado
> corresponde a una reserva de verdad.

---

## Imágenes de ejemplo

Los archivos de `public/assets/` (`moloko-placeholder.svg`, `evento-placeholder.svg`)
son ilustraciones generadas para este proyecto y llevan la leyenda
"IMAGEN DE EJEMPLO — REEMPLAZAR". Cambialos por fotos oficiales autorizadas
antes de publicar el sitio.

---

## Plan de etapas

- [x] **Etapa 1** — Estructura, Express, archivos estáticos y página de inicio.
- [x] **Etapa 2** — SQLite, tablas, datos iniciales, API de eventos y listado en el frontend.
- [x] **Etapa 3** — Sistema de reservas con validaciones y control de capacidad.
- [ ] **Etapa 4** — Autenticación de administrador (bcrypt + express-session).
- [ ] **Etapa 5** — Panel administrativo: CRUD de eventos y gestión de reservas.
- [ ] **Etapa 6** — Edición del contenido general, responsive final y README completo.
