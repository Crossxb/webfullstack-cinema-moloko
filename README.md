# El Observatorio Centro Cultural — sitio web

Sitio web full stack para **El Observatorio Centro Cultural** (Santiago del Estero,
Argentina), con foco en su ciclo de cine **Cinema Moloko**.

> Estado del proyecto: **las seis etapas están completas.**

El sitio muestra la programación del centro cultural, permite reservar lugar en
las funciones y tiene un panel privado desde donde se cargan los eventos, se
moderan las reservas y se editan los textos, teléfonos y enlaces que aparecen
en las páginas públicas. Todo con HTML, CSS y JavaScript sin frameworks del
lado del navegador, y Node + Express + SQLite del lado del servidor.

---

## Tecnologías

| Capa | Herramienta |
|---|---|
| Frontend | HTML5, CSS3, JavaScript vanilla (sin frameworks) |
| Backend | Node.js + Express.js |
| Base de datos | SQLite (paquete `sqlite3`) |
| Autenticación | `bcryptjs` + `express-session` |
| Subida de archivos | `multer` |
| Configuración | dotenv |

> **Por qué `bcryptjs` y no `bcrypt`:** los dos hacen exactamente lo mismo y el
> hash es intercambiable. `bcrypt` se compila con código nativo, lo que en
> Windows suele pedir herramientas de compilación que no vienen instaladas.
> `bcryptjs` es JavaScript puro: `npm install` y listo. Es un poco más lento,
> pero en un login que se usa unas pocas veces por día no se nota.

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

# 5. Crear el usuario del panel administrativo
npm run create-admin

# 6. Levantar el servidor
npm start
```

Después abrí <http://localhost:3000> en el navegador, y el panel en
<http://localhost:3000/admin/login.html>.

### Scripts disponibles

| Comando | Qué hace |
|---|---|
| `npm start` | Levanta el servidor |
| `npm run dev` | Igual, pero se reinicia solo al guardar un archivo |
| `npm run db:seed` | Repone los eventos de ejemplo, sin tocar lo que hayas cargado vos |
| `npm run db:reset` | Vacía eventos, reservas y textos, y recarga los ejemplos. **No borra los administradores.** |
| `npm run db:reset -- --include-admins` | Además borra los usuarios del panel y sus sesiones |
| `npm run db:seed -- --restore-content` | Devuelve los textos del sitio a los valores de fábrica |
| `npm run create-admin` | Crea un usuario del panel (pregunta por la terminal) |

Para detener el servidor: **Ctrl + C**.

---

## Estructura del proyecto

```
webfullstack-cinema-moloko/
├── package.json          Dependencias y scripts
├── .env.example          Plantilla de variables de entorno
├── .gitignore            Qué NO se sube a git (.env, node_modules, la base)
├── server.js             Punto de entrada: prepara la base y levanta el servidor
├── scripts/
│   └── create-admin.js   Crea usuarios del panel desde la terminal
├── database/
│   ├── database.js       Conexión a SQLite + run/get/all con promesas + transacciones
│   ├── migrations.js     Actualiza bases creadas con un esquema anterior
│   ├── schema.sql        Las 5 tablas, índices y triggers
│   ├── seed.js           Datos iniciales (eventos de ejemplo + textos del sitio)
│   └── observatorio.db   La base en sí (la crea Node; está ignorada en git)
├── src/
│   ├── app.js            Configuración de Express (middlewares, sesión y rutas)
│   ├── routes/
│   │   ├── index.js              Router principal de /api
│   │   ├── eventRoutes.js        Rutas públicas de eventos
│   │   ├── reservationRoutes.js  Rutas públicas de reservas
│   │   ├── authRoutes.js         Login, logout y "¿hay sesión?"
│   │   ├── siteContentRoutes.js  Lectura pública del contenido del sitio
│   │   └── adminRoutes.js        Todo /api/admin, detrás del candado
│   ├── controllers/
│   │   ├── eventController.js            /api/events
│   │   ├── reservationController.js      /api/reservations
│   │   ├── authController.js             /api/auth
│   │   ├── adminController.js            Resumen del panel
│   │   ├── adminEventController.js       CRUD de eventos
│   │   ├── adminReservationController.js Moderación de reservas
│   │   ├── siteContentController.js      Lectura pública del contenido
│   │   └── adminSiteContentController.js Edición del contenido
│   ├── services/
│   │   ├── eventService.js       Único archivo que escribe SQL sobre eventos
│   │   ├── reservationService.js Reserva atómica y descuento de cupos
│   │   ├── adminService.js       Usuarios del panel (bcrypt vive acá)
│   │   ├── sessionStore.js       Guarda las sesiones en SQLite
│   │   ├── imageService.js       Guarda, reemplaza y borra las imágenes
│   │   └── siteContentService.js Textos editables del sitio
│   ├── validators/
│   │   ├── authValidator.js         Datos del login
│   │   ├── eventValidator.js        Datos de un evento
│   │   ├── reservationValidator.js  Datos de una reserva
│   │   └── siteContentValidator.js  Textos, teléfonos y URLs del sitio
│   ├── middleware/
│   │   ├── errorHandler.js   404 y errores
│   │   ├── rateLimit.js      Tope de pedidos por IP
│   │   ├── requireAuth.js    El candado del panel
│   │   ├── loginThrottle.js  Freno anti fuerza bruta
│   │   └── upload.js         Recepción de archivos con multer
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
│   ├── contacto.html     Contacto, redes, horarios y mapa embebido
│   ├── 404.html
│   ├── css/styles.css    Hoja de estilos del sitio público
│   ├── js/
│   │   ├── main.js       Común a todas las páginas + utilidades (window.App)
│   │   ├── home.js       Completa "Próxima función" en la portada
│   │   ├── eventos.js    Listado con filtros
│   │   ├── evento.js     Detalle, formulario de reserva y confirmación
│   │   └── site-content.js  Completa los textos editables en las 4 páginas
│   ├── assets/           Imágenes del sitio
│   └── admin/            Panel privado
│       ├── login.html    Pantalla de ingreso
│       ├── index.html    Resumen
│       ├── eventos.html  Alta, baja y modificación de eventos
│       ├── reservas.html Consulta y moderación de reservas
│       ├── contenido.html Edición de los textos del sitio
│       ├── css/admin.css Estilos del panel (reutiliza las variables de styles.css)
│       └── js/
│           ├── admin-core.js  Sesión, avisos, modales, formularios
│           ├── login.js
│           ├── dashboard.js
│           ├── eventos.js
│           ├── reservas.js
│           └── contenido.js
└── uploads/              Imágenes subidas desde el panel (ignorada por git)
```

### Cómo se relacionan las capas

```
navegador -> routes -> [middleware] -> controllers -> [validators] -> services -> database -> SQLite
           (qué URL)   (¿hay sesión?) (coordina)     (¿los datos     (escribe    (abre la
                                                      sirven?)        el SQL)     conexión)
```

Cada capa solo conoce a la de al lado. El controlador nunca escribe SQL ni
valida a mano, y el servicio nunca sabe que existe una petición HTTP. Si mañana
cambiamos de base de datos, se reescribe `services/` y nada más.

---

## Base de datos

Cinco tablas, definidas en `database/schema.sql`:

| Tabla | Para qué | Etapa en que se usa |
|---|---|---|
| `admins` | Usuarios del panel privado (solo `password_hash`, nunca la contraseña) | 4 |
| `events` | Eventos y funciones | 2 |
| `reservations` | Reservas del público, con `event_id` apuntando a `events` | 3 |
| `site_content` | Textos y datos editables del sitio (clave / valor) | 6 |
| `sessions` | Sesiones abiertas del panel (solo el id de sesión y a qué admin corresponde) | 4 |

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
| GET | `/api/site-content` | Los textos, teléfonos y enlaces editables del sitio |

No existe ninguna ruta pública que liste **todas** las reservas: eso expondría
nombres, correos y teléfonos de todo el mundo. El listado completo está en
`/api/admin/reservations`, detrás del inicio de sesión.

### Autenticación

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/api/auth/login` | Recibe correo y contraseña; si son correctos, abre la sesión |
| POST | `/api/auth/logout` | Cierra la sesión y borra la cookie |
| GET | `/api/auth/me` | Responde `{ authenticated: true/false }` y, si hay sesión, nombre, correo y rol |

`/api/auth/me` devuelve **200 siempre**, con `authenticated` en true o false. No
tener sesión no es un error: es justo lo que la página necesita preguntar antes
de decidir si muestra el panel o manda al login.

**No hay ninguna ruta para registrar administradores.** Si existiera un
`/api/auth/register`, cualquiera podría darse de alta y entrar. Los usuarios se
crean desde la terminal con `npm run create-admin`.

### Panel administrativo (todas exigen sesión)

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/api/admin/summary` | Números del resumen |
| GET | `/api/admin/meta/options` | Categorías y estados válidos |
| GET | `/api/admin/events` | Listado con cantidad de reservas de cada evento |
| POST | `/api/admin/events` | Crea un evento |
| GET | `/api/admin/events/:id` | Un evento con su cantidad de reservas |
| PUT | `/api/admin/events/:id` | Modifica un evento |
| DELETE | `/api/admin/events/:id` | Borra un evento **solo si no tiene reservas** |
| POST | `/api/admin/events/:id/image` | Sube o reemplaza la imagen (`multipart/form-data`, campo `image`) |
| DELETE | `/api/admin/events/:id/image` | Le saca la imagen al evento y borra el archivo |
| GET | `/api/admin/events/meta/image-rules` | Formatos y tamaño máximo permitidos |
| GET | `/api/admin/reservations` | Listado paginado, con filtros por evento, estado y búsqueda |
| GET | `/api/admin/reservations/:id` | Una reserva con todos sus datos |
| PATCH | `/api/admin/reservations/:id/status` | Cambia el estado y ajusta los cupos |
| GET | `/api/admin/site-content` | Todo el contenido editable, agrupado y con su metadata |
| PUT | `/api/admin/site-content` | Guarda varios campos de una vez, dentro de una transacción |
| PATCH | `/api/admin/site-content/:key` | Cambia un solo campo (por ejemplo, publicarlo u ocultarlo) |

Sin sesión, todas responden **401** con `{ ok: false, code: "UNAUTHORIZED" }`.

Las páginas del panel (`/admin/index.html`, `/admin/eventos.html`,
`/admin/reservas.html`) responden **302** hacia
`/admin/login.html?next=...` cuando no hay sesión. Solo `/admin/login.html` es
pública.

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

---

## Imágenes de eventos

### `image_path` vs `image_url`

Son dos columnas distintas y no se pisan:

| Columna | Qué guarda | Quién la escribe |
|---|---|---|
| `image_path` | Ruta de un archivo **propio**, ej. `/uploads/ev-8-a3f9c1d02b7e.jpg` | La subida del panel (o, a mano, una ruta `/assets/...`) |
| `image_url` | Dirección **externa**, ej. una foto alojada en otro sitio | Se escribe a mano en el formulario |

Cuando están las dos, **gana `image_path`**: el archivo propio siempre está,
la dirección externa puede desaparecer sin aviso. La API expone las dos por
separado más un campo `image` ya resuelto, que es el que usa el frontend:

```js
image: row.image_path || row.image_url || null
```

Si no hay ninguna, `image` viene en `null` y el frontend pone
`/assets/evento-placeholder.svg`.

**No hizo falta ninguna migración**: las dos columnas existen desde la Etapa 2.

### Cómo se guardan los archivos

- Van a `uploads/`, que está ignorada por git salvo el `.gitkeep`.
- El nombre lo **inventa el servidor**: `ev-<id>-<12 caracteres al azar><ext>`.
  El nombre que mandó la persona no se usa nunca, ni siquiera "limpiado".
- Se escriben con la bandera `wx`, que falla si el archivo ya existe: es
  imposible pisar la imagen de otro evento.
- Al reemplazar, la anterior se borra **después** de confirmar que la nueva
  quedó guardada y que ningún otro evento la está usando.
- Al borrar un evento, su imagen se borra solo si ningún otro evento apunta al
  mismo archivo.

---

## Contenido editable del sitio

Los datos del centro cultural cambian: un teléfono nuevo, otro horario, una red
social distinta. Si esos textos estuvieran escritos dentro del HTML, cada
cambio necesitaría abrir el código y volver a subir el sitio. Por eso viven en
la tabla `site_content` y se editan desde **Panel → Contenido**.

### Qué se puede editar

| Sección del panel | Campos |
|---|---|
| Identidad y portada | Nombre del espacio, título principal, mensaje de la portada |
| Textos del sitio | Descripción del centro cultural, presentación de Cinema Moloko |
| Contacto | Dirección, horarios, teléfono, WhatsApp, correo, información adicional |
| Redes sociales | Instagram de Cinema Moloko, Instagram del centro, Facebook, otra red |
| Ubicación y mapa | Enlace de Google Maps, mapa embebido |

Cada campo tiene además un interruptor **Visible / Oculto**. Ocultar no borra:
el valor queda guardado y deja de viajar al sitio. Sirve, por ejemplo, para
sacar un teléfono mientras esté fuera de servicio sin tener que volver a
escribirlo después.

El panel marca con una etiqueta **"sin confirmar"** los datos que no pudieron
verificarse en una fuente pública. Ver [Datos del centro cultural](#datos-del-centro-cultural).

### Cómo llega al HTML

Cada lugar editable de las páginas públicas lleva un atributo que dice qué
clave le corresponde. `public/js/site-content.js` pide `/api/site-content` una
sola vez por página y los completa todos.

| Atributo | Qué hace |
|---|---|
| `data-content="clave"` | Reemplaza el **texto** del elemento |
| `data-content-href="clave"` | Reemplaza el `href` de un enlace |
| `data-content-src="clave"` | Reemplaza el `src` (solo el mapa embebido) |
| `data-content-title="clave"` | Título de la portada, con una parte resaltada |
| `data-content-optional` | Si la clave viene vacía, esconde el elemento |
| `data-content-block` | Marca el bloque entero que hay que esconder |

Ejemplo real, sacado de `contacto.html`:

```html
<p data-content-block>
  <a href="https://wa.me/5493856151122" target="_blank" rel="noopener"
     data-content-href="whatsapp" data-content-optional>Escribinos por WhatsApp</a>
</p>
```

Dos detalles que valen la pena:

- **El texto escrito en el HTML es el respaldo.** Si la API no responde, o si
  el campo quedó vacío, la página se ve con ese texto en lugar de quedar con un
  hueco. Por eso conviene dejar ahí algo razonable y no un `<p></p>` vacío.
- **Todo se escribe con `textContent`, nunca con `innerHTML`.** Si alguien
  guardara `<script>alert(1)</script>` desde el panel, en la página se ve como
  texto, no se ejecuta.

En el título de la portada podés marcar con una barra `|` qué parte se resalta
en ámbar:

```
Un lugar donde el cine | se comparte
```

Si no ponés ninguna, se resalta la última palabra.

### Qué NO devuelve el endpoint público

`GET /api/site-content` devuelve un objeto plano `{ clave: valor }` y nada más:

```json
{ "ok": true, "data": { "address": "...", "phone": "..." }, "meta": { "count": 12 } }
```

Quedan afuera a propósito las claves ocultas, las que están vacías, y toda la
metadata interna: etiquetas del panel, textos de ayuda, grupos, fechas de
modificación y si el dato está confirmado. Eso solo se ve desde
`/api/admin/site-content`, con sesión abierta.

La respuesta va con `Cache-Control: no-cache` más un ETag. El navegador guarda
una copia, pero antes de usarla pregunta si cambió, así que un cambio guardado
en el panel se ve enseguida y aun así casi no hay tráfico repetido.

### Validaciones

Un texto común se guarda tal cual y se escapa al mostrarlo. Las direcciones web
son otra cosa, porque terminan en un `href` o en el `src` de un `<iframe>`:

- **Solo `https`.** Se rechazan `javascript:`, `data:`, `file:`, `vbscript:`,
  `blob:`, `about:`, las rutas locales (`/etc/passwd`, `./algo`, `C:\...`),
  `http://` y las direcciones sin protocolo.
- **El mapa embebido acepta una sola cosa:** una dirección de
  `google.com/maps/embed`. Cualquier otro dominio o cualquier otra ruta se
  rechaza. Meter un `<iframe>` es meter una página entera de otro sitio adentro
  del nuestro; no es lugar para aceptar lo que sea.
- El correo tiene que tener forma de correo; el teléfono, solo números y los
  signos `+ ( ) - .`; los campos de una línea no aceptan saltos de línea.
- **No se pueden crear claves nuevas desde la API.** Solo se modifican las que
  ya existen. Tampoco se puede cambiar el *tipo* de un campo: si se pudiera,
  alguien convertiría un campo `url` en `text` y se saltearía la validación.

Las mismas reglas están escritas dos veces, en
`src/validators/siteContentValidator.js` (el que manda) y en
`public/admin/js/contenido.js` (para avisarte antes de enviar el formulario).
La del navegador es comodidad; la del servidor es la que protege.

### Volver a los textos de fábrica

```bash
npm run db:seed -- --restore-content
```

Devuelve los textos del sitio a los valores originales **sin tocar eventos ni
reservas**. Hay que pedirlo a propósito: un `npm run db:seed` común nunca pisa
lo que escribiste desde el panel.

---

## El panel administrativo

### El primer administrador

No se crea solo, ni hay una contraseña por defecto escrita en el código. Se crea
a mano, desde la terminal del servidor:

```bash
npm run create-admin
```

Pregunta nombre, correo y contraseña. **La contraseña se escribe tapada** (se ven
asteriscos), se pide dos veces para evitar errores de tipeo, y no queda en
ningún archivo: lo único que se guarda en la base es su hash de bcrypt.

Requisitos de la contraseña: al menos 10 caracteres, con alguna letra y algún
número.

Otras variantes del mismo script:

```bash
# Tomar los datos del .env (ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD)
npm run create-admin -- --from-env

# Ver quiénes existen (nunca muestra contraseñas)
npm run create-admin -- --list

# Cambiar la contraseña de alguien (cierra sus sesiones abiertas)
npm run create-admin -- --reset-password correo@ejemplo.com

# Sacarle el acceso sin borrar el registro
npm run create-admin -- --deactivate correo@ejemplo.com
```

> Si usás `--from-env`, **borrá las tres variables del `.env` después de crear
> el usuario**. Una contraseña escrita en un archivo es una contraseña que
> alguien puede leer.

Para cambiar las credenciales de prueba: `--reset-password` para la contraseña,
`--deactivate` + `create-admin` para cambiar de cuenta. El script no deja
desactivar al último administrador activo, así que no hay forma de quedarse
afuera por accidente.

### Cómo funciona la sesión

```
1. POST /api/auth/login con correo y contraseña
2. bcrypt compara la contraseña con el hash guardado
3. Si coincide -> el servidor guarda { adminId: 1 } en la tabla sessions
                  y manda una cookie con SOLO un id de sesión aleatorio
4. En cada pedido siguiente, el navegador manda esa cookie sola
5. requireAuth busca la sesión y confirma que el admin siga activo
```

Lo importante: en el navegador **no queda nada**. Ni el correo, ni un token, ni
un `logueado: true`. La cookie es `HttpOnly`, así que el JavaScript de la página
ni siquiera puede leerla — y por lo tanto un script inyectado tampoco.

Podés comprobarlo: abrí el panel, entrá a la consola del navegador y escribí
`localStorage` (vacío) y `document.cookie` (cadena vacía).

Las sesiones se guardan en la tabla `sessions` de SQLite, no en la memoria del
proceso. Por eso reiniciar el servidor **no** te cierra la sesión, que es lo que
pasaría con la configuración por defecto de `express-session` (que además avisa
en consola que pierde memoria con el tiempo).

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

**8b. Las imágenes** — entrá a `/admin/eventos.html`, tocá **Nuevo evento** o
**Editar**, y usá el bloque "Imagen del evento":

- **Elegir archivo** con un JPG, PNG o WEBP: aparece la vista previa con el
  nombre y el peso, antes de enviar nada.
- Probá con un SVG, un HTML o algo de más de 5 MB: lo rechaza en el momento,
  sin llegar al servidor.
- Guardá: la miniatura aparece en la tabla y la imagen se ve en el sitio
  público (`/eventos.html`, `/evento.html?id=N` y la portada).
- Volvé a editar y subí otra: la anterior desaparece de `uploads/`.
- Tocá **Quitar imagen** y guardá: vuelve el placeholder.

Y con la API, para saltear el navegador:

```bash
curl -X POST http://localhost:3000/api/admin/events/1/image -F "image=@foto.jpg"
```

Sin cookie de sesión tiene que devolver **401**, no importa qué archivo mandes.

**9. El panel exige sesión** — con el navegador cerrado (o en ventana privada),
entrá a:

```
http://localhost:3000/admin/index.html    -> te manda al login
http://localhost:3000/admin/eventos.html  -> te manda al login
http://localhost:3000/api/admin/events    -> 401 en JSON
```

Solo `/admin/login.html` se abre sin sesión.

**10. Login y logout** — entrá con tu usuario en
`http://localhost:3000/admin/login.html`. Después:

- Probá una contraseña incorrecta: tiene que decir *"Correo o contraseña
  incorrectos"* — el mismo mensaje que con un correo inexistente.
- Repetí 5 veces con la contraseña mal: al sexto intento te bloquea 15 minutos,
  **incluso si escribís la contraseña correcta**. Para desbloquear mientras
  probás, reiniciá el servidor: el conteo vive en memoria.
- Ya adentro, tocá **Cerrar sesión** y volvé a `/admin/index.html`: te manda al
  login otra vez.

**11. Crear, editar y cancelar eventos** — en `/admin/eventos.html`:

- **Nuevo evento** abre el formulario. Probá guardar con el título vacío: marca
  los campos que faltan.
- **Editar** un evento con reservas y bajarle la capacidad por debajo de los
  lugares ya tomados: lo rechaza y dice cuál es el mínimo posible.
- **Cancelar** un evento: deja de aceptar reservas, pero las que existen se
  conservan (mirá `/admin/reservas.html`).
- **Borrar** un evento con reservas: el botón aparece deshabilitado, y si lo
  forzás por API responde 409 explicando que hay que cancelarlo.

**12. Confirmar y cancelar reservas** — en `/admin/reservas.html`:

- **Confirmar** una reserva: los cupos del evento **no** cambian (ya estaban
  descontados desde que la persona reservó).
- **Cancelar**: los cupos vuelven. Anotá el número antes y después.
- Volvé a cancelar la misma reserva: responde *"La reserva ya está en estado
  Cancelada"* y **los cupos no se devuelven de nuevo**.
- **Reactivar** una reserva cancelada: vuelve a descontar. Si el evento se llenó
  mientras tanto, lo rechaza y la reserva queda como estaba.

**13. Editar el contenido del sitio** — en `/admin/contenido.html`:

- Cambiá el **teléfono** y guardá. Abrí `/contacto.html` en otra pestaña: el
  número nuevo aparece, y el enlace `tel:` también cambió.
- Borrá los **horarios** (dejá el campo vacío) y guardá. En `/contacto.html`
  desaparece la tarjeta entera de Horarios, sin dejar un título suelto.
- Volvé a escribirlos: la tarjeta reaparece.
- Poné en el **Instagram** una dirección que empiece con `javascript:`,
  `data:`, `file:` o `http://`. El panel la marca en rojo y **no envía nada**:
  ni siquiera los otros campos que hayas tocado.
- Pegá en el **mapa embebido** una dirección de otro sitio: no aparece la vista
  previa y no deja guardar. Pegá una de `google.com/maps/embed`: aparece el
  mapa ahí mismo, antes de guardar.
- Tocá el interruptor **Visible / Oculto** de Facebook y guardá: el enlace
  desaparece de `/contacto.html`, pero al volver al panel el valor sigue
  escrito.
- Escribí `<script>alert(1)</script>` en la descripción del centro y guardá.
  En la portada se ve **como texto**, no salta ninguna alerta.
- Tocá **Guardar** tres veces seguidas: se envía un solo pedido.
- Cerrá la pestaña con cambios sin guardar: el navegador te avisa antes.

Y con la API, para comprobar que el endpoint público no filtra nada:

```bash
curl http://localhost:3000/api/site-content
```

Tiene que devolver solo `{ clave: valor }`. Si ahí aparecen `is_published`,
`updated_at`, `label` o `help`, algo se rompió.

---

## Antes de publicar el sitio

Todo lo que sigue funciona bien en tu computadora tal como está. Estas son las
cosas que hay que revisar **antes** de poner el sitio en internet.

### 1. `SESSION_SECRET`

Es la clave con la que se firman las cookies de sesión del panel. Si alguien la
conoce, puede fabricarse una cookie válida y entrar al panel **sin saber
ninguna contraseña**. Es tan sensible como la contraseña misma.

```bash
# Generá una propia (48 bytes al azar):
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

- Va en el `.env`, nunca en el código ni en este README.
- El `.env` está en el `.gitignore`: **no lo subas a git jamás.**
- El valor de ejemplo (`cambiar-...`) no sirve para publicar. Si arrancás con
  `NODE_ENV=production` y todavía está ese valor, el servidor te avisa por
  consola.
- Si la cambiás, todas las sesiones abiertas se cierran. Es lo esperable, y es
  lo que hay que hacer si sospechás que se filtró.

### 2. La base de datos SQLite

El archivo `database/observatorio.db` **es** la base de datos entera: eventos,
reservas con nombres, correos y teléfonos, los hashes de las contraseñas y las
sesiones abiertas. Quien tenga ese archivo tiene todo eso.

- Está ignorado en `.gitignore`, junto con `observatorio.db-wal` y
  `observatorio.db-shm`, que son archivos temporales de SQLite y **también
  pueden contener datos reales**.
- Si alguna vez se subieron por error, sacarlos del historial:

  ```bash
  git rm --cached database/observatorio.db database/observatorio.db-wal database/observatorio.db-shm
  git commit -m "Sacar la base de datos del control de versiones"
  ```

  Ojo: eso los saca de los commits siguientes, pero **siguen en el historial
  anterior**. Si el repositorio es público, además hay que cambiar todas las
  contraseñas del panel.
- Copia de seguridad: alcanza con copiar el archivo `.db` con el servidor
  apagado. Es la ventaja de SQLite.
- Fuera del `.env`, tampoco pongas la base dentro de `public/`: ahí Express
  serviría el archivo a cualquiera que adivine la URL.

### 3. La carpeta `uploads/`

Guarda las imágenes que se suben desde el panel.

- **No se sube a git**: está ignorada, y con razón — son archivos pesados que
  no son código.
- **Hay que respaldarla aparte de la base.** La base guarda el *nombre* del
  archivo; la carpeta guarda el archivo. Si restaurás una sin la otra, los
  eventos quedan apuntando a imágenes que no existen.
- Se sirve como estática con `X-Content-Type-Options: nosniff` y solo se
  entregan `.jpg`, `.jpeg`, `.png` y `.webp`. Aun así, **no copies archivos a
  mano dentro de esa carpeta**: los que entran por el panel pasan por una
  revisión de contenido real (bytes mágicos) que los copiados a mano se saltean.
- Si desplegás en un servicio con disco efímero (Render, Railway y parecidos),
  la carpeta se borra en cada despliegue. Ahí hace falta un volumen persistente.

### 4. Cosas del entorno

- `NODE_ENV=production`: apaga los detalles técnicos en los errores y marca la
  cookie de sesión como `secure` (solo viaja por HTTPS).
- `TRUST_PROXY=true` **solo** si el sitio corre detrás de un proxy (Nginx,
  Render, Railway). Sin eso, Express no ve la IP real de quien se conecta y el
  freno anti fuerza bruta contaría a todo el mundo como una sola persona.
- Servir el sitio por **HTTPS**. Sin HTTPS la cookie de sesión viaja en claro.
- Revisá que no queden usuarios de prueba en el panel:

  ```bash
  npm run create-admin -- --list
  npm run create-admin -- --deactivate correo@ejemplo.com
  ```

- Borrá los eventos de ejemplo (los que empiezan con `[EJEMPLO]`) desde el
  panel, o con `npm run db:reset`, que **no** toca los administradores.

### 5. Chequeo rápido

```bash
npm audit          # 0 vulnerabilidades
git status         # que no aparezcan .env, .db, .db-wal, .db-shm ni uploads/
```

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

### Seguridad del panel (Etapa 4)

- **Contraseñas hasheadas con bcrypt**, costo 12. En la base solo hay una
  cadena tipo `$2b$12$...`; la contraseña original no se guarda en ningún lado
  y no hay forma de recuperarla, solo de cambiarla.
- **Cookie `HttpOnly`**: el JavaScript de la página no puede leerla. Por eso no
  hace falta guardar nada en `localStorage` — y no lo hacemos.
- **Cookie `SameSite=Lax`**: no se manda cuando el pedido viene de otro sitio,
  salvo al navegar. Es la defensa básica contra CSRF.
- **Cookie `Secure` en producción**: con `NODE_ENV=production` la cookie solo
  viaja por HTTPS. En desarrollo va en `false` porque si no, el navegador no la
  guardaría en `http://localhost`.
- **Se regenera el id de sesión al entrar** (`req.session.regenerate`). Evita la
  "fijación de sesión": si alguien te hizo abrir la página con un id elegido por
  él, ese id deja de servir en el momento en que iniciás sesión.
- **Middleware antes de todo**: `adminRoutes.js` hace `router.use(requireAuthApi)`
  en la primera línea. No hay forma de agregar una ruta abajo y olvidarse de
  protegerla.
- **La sesión se revalida en cada pedido**: se comprueba contra la base que el
  administrador siga existiendo y activo. Si lo desactivás, su sesión abierta
  deja de servir al instante.
- **Freno anti fuerza bruta** (`src/middleware/loginThrottle.js`): 5 intentos
  fallidos y se bloquea 15 minutos. Cuenta por IP **y** por correo al mismo
  tiempo: la primera frena a quien prueba muchos correos, la segunda a quien
  ataca una cuenta desde muchas IP.
- **Mismo mensaje para todos los fallos**: "Correo o contraseña incorrectos",
  tanto si el correo no existe como si la contraseña está mal. Distinguirlos le
  regalaría a un atacante la lista de correos válidos.
- **Mismo tiempo de respuesta**: cuando el correo no existe, igual se ejecuta
  `bcrypt.compare` contra un hash falso. Sin eso, un login con correo
  inexistente respondería al instante y uno con correo real tardaría ~340 ms:
  midiendo esa diferencia se podría averiguar qué correos están registrados.
- **Sin ruta de registro**: los usuarios se crean solo desde la terminal.
- **En la tabla `sessions` no hay datos personales**: solo el id de sesión, el
  `adminId` y la fecha de vencimiento.

### Seguridad de las imágenes (Etapa 5)

Tres barreras, y las tres hacen falta porque cada una tapa un agujero distinto:

| # | Dónde | Qué controla | Qué NO alcanza a ver |
|---|---|---|---|
| 1 | `middleware/upload.js` | Tamaño (5 MB), extensión y `Content-Type` | Los dos últimos los manda el navegador: se pueden falsificar |
| 2 | `services/imageService.js` | Los **primeros bytes** del archivo | — es la que no se puede engañar |
| 3 | `routes/adminRoutes.js` | Que haya sesión de administrador | — |

**Por qué la barrera 2 es la que importa.** Un atacante controla el nombre del
archivo y el `Content-Type`. Renombrar `virus.exe` a `foto.jpg` y declarar
`image/jpeg` toma dos segundos. Lo que no puede falsificar sin dejar de ser un
ejecutable es el contenido: todo JPEG real empieza con `FF D8 FF`, todo PNG con
`89 50 4E 47 0D 0A 1A 0A`, y un WEBP con `RIFF` en los bytes 0-3 **y** `WEBP` en
los bytes 8-11. Eso se llama "número mágico".

Otras decisiones:

- **`memoryStorage`, no `diskStorage`.** Con `diskStorage`, multer escribe el
  archivo antes de que podamos revisarlo, así que un `.exe` disfrazado llegaría
  a tocar el disco aunque después lo borráramos. Con `memoryStorage` el archivo
  vive en RAM hasta pasar todos los controles.
- **SVG queda afuera a propósito.** Un SVG es un documento XML que puede llevar
  `<script>` adentro. Los tres formatos aceptados son imágenes "opacas": el
  navegador las dibuja y nada más.
- **El nombre lo inventa el servidor.** Ni siquiera se intenta "limpiar" el que
  mandó la persona: se descarta entero. Sin nombre de usuario en la ruta, no hay
  path traversal posible.
- **`X-Content-Type-Options: nosniff`** en `/uploads`: el navegador no puede
  "adivinar" el tipo de un archivo por su contenido.
- **No se puede listar la carpeta** (`index: false`) ni pedir archivos ocultos.
- **Antes de borrar cualquier archivo** se resuelve la ruta y se comprueba que
  quede realmente adentro de `uploads/`. Una ruta como
  `/uploads/../../../etc/passwd` devuelve `null` y no se toca nada.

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

Están cargados en `site_content` con `is_confirmed = 0` y se editan desde
**Panel → Contenido**, donde aparecen marcados con la etiqueta
*"sin confirmar"*. Mientras estén vacíos, el sitio esconde esas secciones en
lugar de mostrar un dato inventado.

| Falta | Estado hoy | Dónde se completa |
|---|---|---|
| Horarios de atención | vacío | Panel → Contenido → Contacto |
| Correo de contacto | vacío | Panel → Contenido → Contacto |
| Mapa embebido de Google Maps | vacío | Panel → Contenido → Ubicación |
| Información de contacto adicional | vacío | Panel → Contenido → Contacto |
| Otra red social (YouTube, TikTok...) | vacío | Panel → Contenido → Redes |
| Textos oficiales del centro y de Cinema Moloko | texto provisorio | Panel → Contenido → Textos |
| Fotos reales | ilustraciones de ejemplo en `public/assets/` | Panel → Eventos |

**Cómo sacar el enlace del mapa embebido:** en Google Maps, buscá el lugar →
*Compartir* → pestaña *Insertar un mapa* → *Copiar HTML* → de todo ese código,
pegá en el panel **solo lo que está entre comillas después de `src=`**. Tiene
que empezar con `https://www.google.com/maps/embed`.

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
- [x] **Etapa 4** — Autenticación (bcrypt + express-session), CRUD de eventos y moderación de reservas.
- [x] **Etapa 5** — Subida y gestión de imágenes con multer.
- [x] **Etapa 6** — Contenido del sitio editable desde el panel, repaso final y este README.
