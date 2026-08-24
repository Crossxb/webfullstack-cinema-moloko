-- ============================================================================
--  El Observatorio Centro Cultural — esquema de la base de datos (SQLite)
-- ----------------------------------------------------------------------------
--  Este archivo se ejecuta entero cada vez que arranca el servidor.
--  Por eso TODO usa "IF NOT EXISTS": si las tablas ya están, no pasa nada.
--
--  Convenciones:
--    · Las fechas se guardan como TEXT en formato ISO (YYYY-MM-DD).
--    · Las horas se guardan como TEXT en formato HH:MM (24 h).
--    · created_at / updated_at se guardan con datetime('now','localtime')
--      para que coincidan con la hora de Argentina.
--    · Los CHECK repiten las listas de src/utils/constants.js a propósito:
--      la base es la última defensa contra datos inválidos.
-- ============================================================================


-- ============================ 1. ADMINS =====================================
-- Personas que pueden entrar al panel privado.
-- Se completa en la Etapa 4, cuando agreguemos bcrypt.
-- NUNCA se guarda la contraseña: solo su hash.
CREATE TABLE IF NOT EXISTS admins (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'admin'
                        CHECK (role IN ('admin', 'editor')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  last_login_at TEXT,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);


-- ============================ 2. EVENTS =====================================
-- El corazón del sitio: funciones de Cinema Moloko y demás actividades.
CREATE TABLE IF NOT EXISTS events (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,

  title           TEXT    NOT NULL CHECK (length(trim(title)) > 0),
  description     TEXT    NOT NULL DEFAULT '',

  -- Dos formas de tener imagen, según lo que elija quien administre:
  --   image_path -> archivo subido al servidor, ej. '/uploads/foto.jpg'
  --   image_url  -> dirección externa, ej. una foto alojada en otro lado
  image_path      TEXT,
  image_url       TEXT,

  event_date      TEXT    NOT NULL
                          CHECK (event_date LIKE '____-__-__'),
  event_time      TEXT    CHECK (event_time IS NULL OR event_time LIKE '__:__'),

  category        TEXT    NOT NULL DEFAULT 'Otro'
                          CHECK (category IN (
                            'Cinema Moloko', 'Proyección', 'Música', 'Teatro',
                            'Taller', 'Feria', 'Gastronomía',
                            'Actividad cultural', 'Otro'
                          )),

  -- price = 0 significa entrada libre y gratuita.
  price           REAL    NOT NULL DEFAULT 0 CHECK (price >= 0),

  capacity        INTEGER NOT NULL DEFAULT 0 CHECK (capacity >= 0),
  available_spots INTEGER NOT NULL DEFAULT 0 CHECK (available_spots >= 0),

  status          TEXT    NOT NULL DEFAULT 'upcoming'
                          CHECK (status IN ('upcoming', 'finished', 'cancelled')),

  location        TEXT,
  extra_info      TEXT,

  -- Marca los datos de prueba cargados por seed.js. El frontend los muestra
  -- con un cartel de "dato de ejemplo" para no hacerlos pasar por reales.
  is_sample       INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0, 1)),

  created_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),

  -- Nunca puede haber más lugares libres que capacidad total.
  CHECK (available_spots <= capacity)
);

-- Índices: aceleran los filtros que usa la API pública.
CREATE INDEX IF NOT EXISTS idx_events_date     ON events (event_date);
CREATE INDEX IF NOT EXISTS idx_events_status   ON events (status);
CREATE INDEX IF NOT EXISTS idx_events_category ON events (category);


-- ========================== 3. RESERVATIONS =================================
-- Reservas del público (Etapa 3).
CREATE TABLE IF NOT EXISTS reservations (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,

  -- Código público, aleatorio y difícil de adivinar (ej. OBS-7K3FQ-9WXM2).
  -- Es el ÚNICO dato con el que se puede consultar una reserva desde afuera.
  -- Nunca se expone el id numérico: al ser correlativo, cualquiera podría
  -- probar 1, 2, 3... y leer los datos personales de otra persona.
  public_code     TEXT    NOT NULL UNIQUE,

  -- Clave que genera el navegador para cada intento de reserva. Si llega dos
  -- veces la misma (doble clic, recarga, conexión lenta), el servidor devuelve
  -- la reserva que ya existe en vez de crear otra y descontar cupos de nuevo.
  idempotency_key TEXT    UNIQUE,

  -- ON DELETE CASCADE: si se borra un evento, se borran sus reservas.
  -- Requiere PRAGMA foreign_keys = ON (lo activa database/database.js).
  event_id        INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,

  first_name      TEXT    NOT NULL CHECK (length(trim(first_name)) > 0),
  last_name       TEXT    NOT NULL CHECK (length(trim(last_name)) > 0),
  email           TEXT    NOT NULL CHECK (email LIKE '%_@_%._%'),
  phone           TEXT,

  quantity        INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),

  status          TEXT    NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending', 'confirmed', 'cancelled')),

  notes           TEXT,

  created_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_reservations_event  ON reservations (event_id);
CREATE INDEX IF NOT EXISTS idx_reservations_email  ON reservations (email);
CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations (status);

-- Índices únicos declarados aparte: database/migrations.js los crea igual en
-- bases que ya existían, donde SQLite no permite agregar una columna UNIQUE.
CREATE UNIQUE INDEX IF NOT EXISTS ux_reservations_public_code
  ON reservations (public_code);
CREATE UNIQUE INDEX IF NOT EXISTS ux_reservations_idempotency_key
  ON reservations (idempotency_key);


-- ========================== 4. SITE_CONTENT =================================
-- Textos y datos editables del sitio, guardados como pares clave/valor.
-- Así se puede cambiar la dirección o la descripción desde el panel sin
-- tocar el HTML. Se usa a fondo en la Etapa 6.
CREATE TABLE IF NOT EXISTS site_content (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  content_key  TEXT    NOT NULL UNIQUE,
  value        TEXT    NOT NULL DEFAULT '',
  label        TEXT    NOT NULL DEFAULT '',
  type         TEXT    NOT NULL DEFAULT 'text'
                       CHECK (type IN ('text', 'textarea', 'url', 'email', 'phone')),

  -- 0 = dato todavía NO confirmado por una fuente oficial del centro cultural.
  is_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (is_confirmed IN (0, 1)),

  -- 0 = el dato existe en la base pero NO se muestra en el sitio público.
  -- Sirve para preparar un texto sin publicarlo todavía, o para esconder un
  -- teléfono sin tener que borrarlo.
  is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),

  -- Sección del panel donde aparece el campo.
  group_name   TEXT    NOT NULL DEFAULT 'general',

  -- Explicación corta que se muestra debajo del campo en el panel.
  help         TEXT    NOT NULL DEFAULT '',

  sort_order   INTEGER NOT NULL DEFAULT 0,
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_site_content_group ON site_content (group_name, sort_order);


-- ============================ 5. SESSIONS ===================================
-- Sesiones del panel administrativo (Etapa 4).
--
-- express-session, si no le decís dónde guardar, usa memoria: las sesiones se
-- pierden en cada reinicio (te desloguea cada vez que guardás un archivo con
-- npm run dev) y además el propio paquete avisa que pierde memoria con el
-- tiempo. Guardándolas acá el problema desaparece y no hace falta instalar
-- ningún paquete extra. El código que la usa está en src/services/sessionStore.js.
--
-- Ojo: acá NO se guarda ninguna contraseña. Solo el id de sesión, a qué
-- administrador corresponde y cuándo vence.
CREATE TABLE IF NOT EXISTS sessions (
  sid        TEXT    PRIMARY KEY,
  data       TEXT    NOT NULL,
  expires_at INTEGER NOT NULL,          -- milisegundos desde 1970 (Date.now)
  created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);


-- =========================== 6. TRIGGERS ====================================
-- Mantienen updated_at al día sin que haya que acordarse en cada UPDATE.
-- La condición WHEN evita que el trigger se dispare por su propia escritura.

CREATE TRIGGER IF NOT EXISTS trg_events_updated_at
AFTER UPDATE ON events FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE events SET updated_at = datetime('now', 'localtime') WHERE id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_reservations_updated_at
AFTER UPDATE ON reservations FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE reservations SET updated_at = datetime('now', 'localtime') WHERE id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_admins_updated_at
AFTER UPDATE ON admins FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE admins SET updated_at = datetime('now', 'localtime') WHERE id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_site_content_updated_at
AFTER UPDATE ON site_content FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE site_content SET updated_at = datetime('now', 'localtime') WHERE id = OLD.id;
END;
