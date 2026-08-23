#!/usr/bin/env node
/**
 * create-admin.js — crea (o administra) los usuarios del panel privado.
 *
 * ¿Por qué un script de terminal y no una página web?
 *
 * Porque si existiera una ruta pública tipo /registro, cualquiera podría darse
 * de alta y entrar al panel. Este script solo se puede correr desde la
 * computadora donde está el proyecto, que es exactamente la barrera que
 * queremos.
 *
 * Uso:
 *
 *   npm run create-admin
 *       Pregunta nombre, correo y contraseña por la terminal.
 *       La contraseña se escribe tapada y no queda en ningún archivo.
 *
 *   npm run create-admin -- --from-env
 *       Toma ADMIN_NAME, ADMIN_EMAIL y ADMIN_PASSWORD del archivo .env.
 *       Útil para automatizar. Acordate de borrarlas del .env después.
 *
 *   npm run create-admin -- --list
 *       Muestra los administradores existentes (nunca las contraseñas).
 *
 *   npm run create-admin -- --reset-password correo@ejemplo.com
 *       Cambia la contraseña de alguien que ya existe.
 *
 *   npm run create-admin -- --deactivate correo@ejemplo.com
 *       Le saca el acceso sin borrar el registro histórico.
 *
 * En ningún caso se guarda una contraseña en texto plano: siempre se guarda
 * el hash que genera bcrypt.
 */

require('dotenv').config();

const readline = require('readline');

const db = require('../database/database');
const adminService = require('../src/services/adminService');
const sessionStoreFactory = require('../src/services/sessionStore');
const config = require('../src/utils/config');
const { isValidEmail } = require('../src/utils/validators');

const MIN_PASSWORD_LENGTH = 10;

/* -------------------------------------------------------------------------
   Preguntas por terminal
   ------------------------------------------------------------------------- */

function crearInterfaz() {
  return readline.createInterface({ input: process.stdin, output: process.stdout });
}

function preguntar(rl, texto) {
  return new Promise((resolve) => rl.question(texto, (respuesta) => resolve(respuesta.trim())));
}

/**
 * Pregunta tapando lo que se escribe.
 *
 * El truco: readline escribe el texto de la pregunta apenas se la llama, así
 * que recién DESPUÉS activamos el modo tapado. De ahí en más, cada tecla se
 * muestra como un asterisco.
 */
function preguntarOculto(rl, texto) {
  return new Promise((resolve) => {
    // Si la entrada no es una terminal de verdad (por ejemplo, el script se
    // corre con datos por tubería), no se puede tapar nada: preguntamos normal.
    if (!process.stdin.isTTY) {
      rl.question(texto, (r) => resolve(r));
      return;
    }

    const escribirOriginal = rl._writeToOutput;
    let tapado = false;

    rl._writeToOutput = function escribirTapado(texto2) {
      if (tapado) rl.output.write('*');
      else escribirOriginal.call(rl, texto2);
    };

    rl.question(texto, (respuesta) => {
      tapado = false;
      rl._writeToOutput = escribirOriginal;
      rl.output.write('\n');
      resolve(respuesta);
    });

    tapado = true;
  });
}

/* -------------------------------------------------------------------------
   Validaciones
   ------------------------------------------------------------------------- */

function revisarPassword(password) {
  const problemas = [];

  if (password.length < MIN_PASSWORD_LENGTH) {
    problemas.push(`Tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  if (!/[a-zA-Z]/.test(password)) problemas.push('Tiene que incluir alguna letra.');
  if (!/\d/.test(password)) problemas.push('Tiene que incluir algún número.');

  // bcrypt solo mira los primeros 72 bytes; más allá de eso no suma seguridad.
  if (Buffer.byteLength(password, 'utf8') > 72) {
    problemas.push('Es demasiado larga: bcrypt solo usa los primeros 72 caracteres.');
  }

  return problemas;
}

/* -------------------------------------------------------------------------
   Acciones
   ------------------------------------------------------------------------- */

async function listar() {
  const admins = await adminService.listAdmins();

  if (!admins.length) {
    console.log('\n  Todavía no hay ningún administrador.');
    console.log('  Creá el primero con:  npm run create-admin\n');
    return;
  }

  console.log('\n  Administradores');
  console.log('  ' + '-'.repeat(74));
  admins.forEach((a) => {
    const estado = a.isActive ? 'activo  ' : 'inactivo';
    const ultimo = a.lastLoginAt || 'nunca entró';
    console.log(`  #${String(a.id).padEnd(3)} ${estado}  ${a.email.padEnd(30)} ${a.role.padEnd(7)} ${ultimo}`);
  });
  console.log('  ' + '-'.repeat(74));
  console.log('  (las contraseñas no se pueden ver: solo se guarda su hash)\n');
}

async function crear({ name, email, password }) {
  const existente = await adminService.listAdmins();
  const repetido = existente.find((a) => a.email.toLowerCase() === email.toLowerCase());

  if (repetido) {
    throw new Error(
      `Ya existe un administrador con el correo ${email}.\n`
      + `  Si querés cambiarle la contraseña:  npm run create-admin -- --reset-password ${email}`
    );
  }

  const admin = await adminService.createAdmin({ name, email, password });

  console.log('\n  Administrador creado');
  console.log('  ' + '-'.repeat(46));
  console.log(`  Nombre : ${admin.name}`);
  console.log(`  Correo : ${admin.email}`);
  console.log(`  Rol    : ${admin.role}`);
  console.log('  ' + '-'.repeat(46));
  console.log(`  Se guardó el hash de la contraseña (bcrypt, costo ${config.bcryptRounds}).`);
  console.log('  La contraseña en sí no quedó registrada en ningún lado.\n');
  console.log('  Entrá en:  http://localhost:3000/admin/login.html\n');
}

async function resetearPassword(email, password) {
  const admins = await adminService.listAdmins();
  const admin = admins.find((a) => a.email.toLowerCase() === email.toLowerCase());

  if (!admin) throw new Error(`No existe ningún administrador con el correo ${email}.`);

  await adminService.updatePassword(admin.id, password);

  // Al cambiar la contraseña, cerramos las sesiones abiertas de esa persona:
  // si alguien había entrado con la contraseña vieja, queda afuera.
  const store = new sessionStoreFactory();
  const cerradas = await store.destroyByAdminId(admin.id);

  console.log(`\n  Contraseña actualizada para ${admin.email}.`);
  console.log(`  Sesiones cerradas: ${cerradas}\n`);
}

async function desactivar(email) {
  const admins = await adminService.listAdmins();
  const admin = admins.find((a) => a.email.toLowerCase() === email.toLowerCase());

  if (!admin) throw new Error(`No existe ningún administrador con el correo ${email}.`);

  const activos = await adminService.countActive();
  if (activos <= 1 && admin.isActive) {
    throw new Error('Es el único administrador activo. Creá otro antes de desactivarlo.');
  }

  await adminService.deactivate(admin.id);
  const store = new sessionStoreFactory();
  await store.destroyByAdminId(admin.id);

  console.log(`\n  ${admin.email} quedó desactivado y sus sesiones se cerraron.\n`);
}

/* -------------------------------------------------------------------------
   Recolección de datos
   ------------------------------------------------------------------------- */

async function pedirDatosPorTerminal() {
  const rl = crearInterfaz();

  try {
    console.log('\n  Nuevo administrador de El Observatorio');
    console.log('  ' + '-'.repeat(46));

    let name = '';
    while (!name || name.length < 2) {
      name = await preguntar(rl, '  Nombre y apellido : ');
      if (!name || name.length < 2) console.log('  > Escribí al menos 2 caracteres.');
    }

    let email = '';
    while (!isValidEmail(email)) {
      email = await preguntar(rl, '  Correo            : ');
      if (!isValidEmail(email)) console.log('  > Ese correo no parece válido.');
    }

    let password = '';
    while (true) {
      password = await preguntarOculto(rl, `  Contraseña (mín. ${MIN_PASSWORD_LENGTH}) : `);
      const problemas = revisarPassword(password);

      if (problemas.length) {
        problemas.forEach((p) => console.log(`  > ${p}`));
        continue;
      }

      const repetir = await preguntarOculto(rl, '  Repetir contraseña: ');
      if (repetir !== password) {
        console.log('  > No coinciden. Probá de nuevo.');
        continue;
      }
      break;
    }

    return { name, email: email.toLowerCase(), password };
  } finally {
    rl.close();
  }
}

function leerDatosDelEnv() {
  const { name, email, password } = config.bootstrapAdmin;

  if (!name || !email || !password) {
    throw new Error(
      'Faltan variables en el .env. Con --from-env hacen falta las tres:\n'
      + '    ADMIN_NAME, ADMIN_EMAIL y ADMIN_PASSWORD'
    );
  }

  if (!isValidEmail(email)) throw new Error(`ADMIN_EMAIL no es un correo válido: ${email}`);

  const problemas = revisarPassword(password);
  if (problemas.length) {
    throw new Error(`La ADMIN_PASSWORD del .env no sirve:\n    - ${problemas.join('\n    - ')}`);
  }

  return { name: name.trim(), email: email.trim().toLowerCase(), password };
}

async function pedirPasswordSuelta(mensaje) {
  const rl = crearInterfaz();
  try {
    while (true) {
      const password = await preguntarOculto(rl, mensaje);
      const problemas = revisarPassword(password);
      if (problemas.length) {
        problemas.forEach((p) => console.log(`  > ${p}`));
        continue;
      }
      const repetir = await preguntarOculto(rl, '  Repetir contraseña: ');
      if (repetir !== password) {
        console.log('  > No coinciden. Probá de nuevo.');
        continue;
      }
      return password;
    }
  } finally {
    rl.close();
  }
}

/* -------------------------------------------------------------------------
   Programa principal
   ------------------------------------------------------------------------- */

async function main() {
  const args = process.argv.slice(2);

  await db.initialize({ silent: true });

  if (args.includes('--list')) {
    await listar();
    return;
  }

  const indiceReset = args.indexOf('--reset-password');
  if (indiceReset !== -1) {
    const email = args[indiceReset + 1];
    if (!email) throw new Error('Indicá el correo: --reset-password correo@ejemplo.com');
    const password = process.env.ADMIN_PASSWORD && args.includes('--from-env')
      ? process.env.ADMIN_PASSWORD
      : await pedirPasswordSuelta(`  Nueva contraseña para ${email} (mín. ${MIN_PASSWORD_LENGTH}): `);
    await resetearPassword(email, password);
    return;
  }

  const indiceDesactivar = args.indexOf('--deactivate');
  if (indiceDesactivar !== -1) {
    const email = args[indiceDesactivar + 1];
    if (!email) throw new Error('Indicá el correo: --deactivate correo@ejemplo.com');
    await desactivar(email);
    return;
  }

  const datos = args.includes('--from-env')
    ? leerDatosDelEnv()
    : await pedirDatosPorTerminal();

  await crear(datos);
}

main()
  .then(async () => {
    await db.close().catch(() => {});
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(`\n  ${error.message}\n`);
    await db.close().catch(() => {});
    process.exit(1);
  });
