'use strict';
/**
 * INSTALADOR — deja la Pokédex lista en este computador.
 *
 *   node etl/instalar.js          (o doble clic en instalar.bat)
 *
 * Qué hace, en orden:
 *   1. Busca el servidor MySQL de este equipo y pide el usuario administrador.
 *   2. Genera los datos desde los CSV, los valida y deja al día sql/02_datos.sql.
 *   3. ENSAYO: crea una base temporal ("pokedex_ensayo") con los mismos scripts, le aplica las
 *      pruebas de integridad y le ejecuta sql/06_modificaciones.sql. Si algo falla, se detiene y
 *      la base "pokedex" que hubiera queda intacta.
 *   4. Crea la base "pokedex": estructura, datos, vistas, rutinas y triggers; repite las pruebas y
 *      ejecuta sql/06_modificaciones.sql, cuyo resultado queda en la carpeta evidencias/.
 *   5. Crea el usuario "pokedex_app", que solo puede LEER las tablas y EJECUTAR los procedimientos
 *      (así crea, edita y elimina Pokémon solo a través de ellos), y guarda sus datos en .env.
 *   6. Ofrece descargar las imágenes y las voces que falten.
 *   7. Verifica el resultado: base de datos, consultas, página web y multimedia.
 *
 * La contraseña del administrador solo se usa durante la instalación: no se guarda en ningún archivo.
 * Opciones para instalar sin preguntas: variables MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD
 * y los indicadores --si (aceptar todo) y --sin-multimedia.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const RAIZ = path.join(__dirname, '..');
const ARCHIVO_LOG = path.join(RAIZ, 'instalacion.log');
const ACEPTAR_TODO = process.argv.includes('--si');
const SIN_MULTIMEDIA = process.argv.includes('--sin-multimedia');
const ENSAYO = 'pokedex_ensayo';
// Modo SQL por defecto de MySQL 8. Lo importante es STRICT_TRANS_TABLES: un valor que no cabe
// en su columna se rechaza con un error, en lugar de recortarse con un simple aviso.
const MODO_SQL = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';

// ───────────────────────────── salida ─────────────────────────────
fs.writeFileSync(ARCHIVO_LOG, `Instalación iniciada: ${new Date().toISOString()}\nNode ${process.version} en ${process.platform}\n`);
function escribir(texto = '') {
  console.log(texto);
  fs.appendFileSync(ARCHIVO_LOG, `${texto}\n`);
}

function preguntar(texto, { oculto = false, defecto = '' } = {}) {
  return new Promise((resolver) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    rl.question(texto, (respuesta) => {
      rl.close();
      if (oculto && process.stdin.isTTY) process.stdout.write('\n');
      resolver(respuesta.trim() || defecto);
    });
    if (oculto && process.stdin.isTTY) {
      // A partir de aquí no se muestra lo que se escribe (para la contraseña)
      rl._writeToOutput = () => {};
    }
  });
}
const confirmar = async (texto) => ACEPTAR_TODO || /^(s|si|sí|y|yes)?$/i.test(await preguntar(`${texto} [S/n]: `));

// ───────────────────────────── detección de servidores ─────────────────────────────
/** Lee el saludo que envía un servidor MySQL/MariaDB al conectarse: trae su versión, sin pedir clave. */
function versionEnPuerto(puerto, host = '127.0.0.1') {
  return new Promise((resolver) => {
    const socket = net.connect({ host, port: puerto });
    const fin = (valor) => { socket.destroy(); resolver(valor); };
    socket.setTimeout(1500, () => fin(null));
    socket.on('error', () => fin(null));
    socket.on('data', (datos) => {
      if (datos.length < 6 || datos[4] !== 10) return fin(null);       // protocolo 10
      const termina = datos.indexOf(0, 5);
      fin(datos.slice(5, termina === -1 ? datos.length : termina).toString('latin1'));
    });
  });
}
const esMariaDB = (version) => /mariadb/i.test(version || '');

// ───────────────────────────── instalación ─────────────────────────────
async function instalar() {
  escribir('\n  ══════════════════════════════════════════════');
  escribir('   POKÉDEX NACIONAL · instalación');
  escribir('  ══════════════════════════════════════════════\n');

  const mayor = Number(process.versions.node.split('.')[0]);
  if (mayor < 18) throw new Error(`Se necesita Node.js 18 o superior y este equipo tiene la versión ${process.version}. Actualízalo desde https://nodejs.org`);

  let mysql;
  try { mysql = require('mysql2/promise'); } catch (e) {
    throw new Error('Faltan las dependencias. Ejecuta primero "npm install" en la carpeta del proyecto (instalar.bat lo hace solo).');
  }

  // 1. Servidor
  escribir('  1. Servidor MySQL');
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const encontrados = [];
  for (const puerto of [3306, 3307, 3308, 3309, 3310]) {
    const version = await versionEnPuerto(puerto, host);
    if (version) encontrados.push({ puerto, version });
  }
  for (const s of encontrados) escribir(`     Puerto ${s.puerto}: ${esMariaDB(s.version) ? 'MariaDB' : 'MySQL'} ${s.version}`);
  const candidato = encontrados.find((s) => !esMariaDB(s.version));
  if (!encontrados.length) escribir('     No se encontró ningún servidor en los puertos habituales. ¿Está encendido el servicio de MySQL?');
  else if (!candidato) escribir('     Solo responde MariaDB, y el proyecto debe quedar en MySQL. Enciende el servicio "MySQL80" (services.msc) y vuelve a intentar.');

  let puerto = Number(process.env.MYSQL_PORT) || (candidato ? candidato.puerto : 3306);
  let conexion = null;
  let usuario = process.env.MYSQL_USER || '';
  let clave = process.env.MYSQL_PASSWORD;
  const sinPreguntas = Boolean(process.env.MYSQL_USER);

  for (let intento = 1; !conexion; intento++) {
    if (!sinPreguntas) {
      if (!process.env.MYSQL_PORT) puerto = Number(await preguntar(`     Puerto de MySQL [${puerto}]: `, { defecto: String(puerto) })) || puerto;
      usuario = await preguntar(`     Usuario administrador [${usuario || 'root'}]: `, { defecto: usuario || 'root' });
      clave = await preguntar(`     Contraseña de ${usuario} (no se verá al escribir): `, { oculto: true });
    }
    try {
      conexion = await mysql.createConnection({ host, port: puerto, user: usuario, password: clave || '', connectTimeout: 8000, charset: 'UTF8MB4_0900_AI_CI' });
      const [[info]] = await conexion.query('SELECT VERSION() AS version');
      if (esMariaDB(info.version)) {
        await conexion.end(); conexion = null;
        escribir(`     ✖ En el puerto ${puerto} responde MariaDB (${info.version}), no MySQL. Prueba con otro puerto.`);
        if (sinPreguntas) throw new Error('El servidor indicado es MariaDB.');
        continue;
      }
      if (Number(info.version.split('.')[0]) < 8) {
        await conexion.end(); conexion = null;
        throw new Error(`El proyecto necesita MySQL 8 y el servidor es ${info.version}.`);
      }
      escribir(`     ✔ Conectado a MySQL ${info.version} en ${host}:${puerto} como ${usuario}`);
    } catch (error) {
      if (conexion) { await conexion.end().catch(() => {}); conexion = null; }
      const motivo = {
        ER_ACCESS_DENIED_ERROR: 'usuario o contraseña incorrectos',
        ECONNREFUSED: `nadie responde en el puerto ${puerto} (¿está encendido MySQL?)`,
        ETIMEDOUT: 'el servidor no respondió a tiempo',
      }[error.code] || error.message;
      escribir(`     ✖ No se pudo conectar: ${motivo}`);
      if (sinPreguntas || intento >= 5) throw new Error('No fue posible conectarse a MySQL.');
    }
  }

  // Pasos 2 a 5: datos, ensayo, base de datos y usuario de la página
  let baseReemplazada = false; // pasa a true justo antes de tocar la base "pokedex"
  const instalarBase = async () => {
    const { crearBase } = require('./2_crear_base');
    const { probarIntegridad } = require('./lib/pruebas');
    const evidencias = require('./lib/evidencias');
    const RUTA_MODIFICACIONES = path.join(RAIZ, 'sql', '06_modificaciones.sql');
    await conexion.query(`SET SESSION sql_mode = '${MODO_SQL}'`);

    // Rutinas y triggers que declara sql/03_vistas_y_rutinas.sql
    const textoRutinas = fs.readFileSync(path.join(RAIZ, 'sql', '03_vistas_y_rutinas.sql'), 'utf8');
    const declarados = (clase) => [...textoRutinas.matchAll(new RegExp(`^CREATE ${clase} (\\w+)`, 'gm'))].map((m) => m[1].toLowerCase()).sort();
    const esperado = { PROCEDURE: declarados('PROCEDURE'), FUNCTION: declarados('FUNCTION'), TRIGGER: declarados('TRIGGER') };

    /** Comprueba que estén instalados todos los procedimientos, funciones y triggers del script 03. */
    const comprobarRutinas = async (base) => {
      const [rutinas] = await conexion.query('SELECT ROUTINE_TYPE AS clase, ROUTINE_NAME AS nombre FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ?', [base]);
      const [triggers] = await conexion.query('SELECT TRIGGER_NAME AS nombre FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ?', [base]);
      const instalados = {
        PROCEDURE: rutinas.filter((r) => r.clase === 'PROCEDURE').map((r) => String(r.nombre).toLowerCase()).sort(),
        FUNCTION: rutinas.filter((r) => r.clase === 'FUNCTION').map((r) => String(r.nombre).toLowerCase()).sort(),
        TRIGGER: triggers.map((t) => String(t.nombre).toLowerCase()).sort(),
      };
      for (const clase of Object.keys(esperado)) {
        const faltan = esperado[clase].filter((n) => !instalados[clase].includes(n));
        if (faltan.length) throw new Error(`En "${base}" faltan ${clase === 'TRIGGER' ? 'los triggers' : clase === 'FUNCTION' ? 'las funciones' : 'los procedimientos'} ${faltan.join(', ')}`);
      }
      return `${esperado.PROCEDURE.length} procedimientos, ${esperado.FUNCTION.length} funciones y ${esperado.TRIGGER.length} triggers`;
    };

    /**
     * Comprueba una base recién creada, antes de darla por buena:
     *  1. las pruebas de integridad (sql/05_pruebas_de_integridad.sql): MySQL debe rechazar cada dato inválido;
     *  2. el control de integridad (vista v_control_de_integridad): los datos cumplen las reglas del modelo;
     *  3. las vistas, consultadas completas: una fila por forma y una fila por especie.
     * Lanza un error si algo no se cumple.
     */
    const comprobarReglas = async (base, detallar) => {
      const pruebas = await probarIntegridad(conexion, detallar, { base });
      if (pruebas.fallos.length) {
        const cuantas = pruebas.fallos.length === 1 ? 'falló 1' : `fallaron ${pruebas.fallos.length}`;
        throw new Error(`En "${base}" ${cuantas} de las ${pruebas.total} pruebas de integridad: ${pruebas.fallos.join('; ')}`);
      }
      const [control] = await conexion.query(`SELECT id_regla, regla, incumplimientos FROM ${base}.v_control_de_integridad ORDER BY id_regla`);
      const incumplidas = control.filter((r) => Number(r.incumplimientos) !== 0);
      if (!control.length) throw new Error(`En "${base}" la vista v_control_de_integridad no devolvió ninguna regla`);
      if (incumplidas.length) {
        throw new Error(`En "${base}" los datos incumplen ${incumplidas.length === 1 ? '1 regla' : `${incumplidas.length} reglas`} del modelo: ${incumplidas.map((r) => `${r.regla} (${r.incumplimientos} filas)`).join('; ')}`);
      }
      const [[vistas]] = await conexion.query(`
        SELECT (SELECT COUNT(*) FROM ${base}.forma) AS formas,
               (SELECT COUNT(*) FROM ${base}.v_forma) AS filas_de_v_forma,
               (SELECT COUNT(*) FROM ${base}.especie) AS especies,
               (SELECT COUNT(*) FROM ${base}.v_pokedex_nacional) AS filas_de_v_pokedex_nacional`);
      if (Number(vistas.filas_de_v_forma) !== Number(vistas.formas) || Number(vistas.filas_de_v_pokedex_nacional) !== Number(vistas.especies)) {
        throw new Error(`En "${base}" las vistas no devuelven una fila por forma y por especie: v_forma ${vistas.filas_de_v_forma} de ${vistas.formas}, v_pokedex_nacional ${vistas.filas_de_v_pokedex_nacional} de ${vistas.especies}`);
      }
      return { pruebas, reglas: control.length };
    };
    const resumen = (r) => `las ${r.pruebas.total} pruebas de integridad pasaron, las ${r.reglas} reglas del modelo dan 0 incumplimientos y las vistas devuelven una fila por forma y una por especie`;

    // 2. Datos: se generan desde los CSV y se validan ANTES de tocar MySQL. Así la base siempre
    //    se carga con datos que cumplen las reglas del esquema, y sql/02_datos.sql queda al día.
    escribir('\n  2. Datos');
    const { generar, varianteActual } = require('./1_generar_datos');
    const variante = process.env.POKEDEX_ESPANOL || varianteActual() || 'latino';
    const datos = generar({ espanol: variante });
    const cuenta = (tabla) => datos.tablas[tabla].filas.length;
    escribir(`     ✔ Datos generados desde los CSV y validados contra el esquema: ${cuenta('especie')} especies, ${cuenta('pokemon')} pokémon, ${cuenta('forma')} formas, ${cuenta('ataque')} ataques`);
    escribir(`     ✔ sql/02_datos.sql ${datos.cambioSql ? 'se actualizó' : 'ya estaba al día'} (español de ${datos.variante === 'latino' ? 'Latinoamérica' : 'España'} para ataques y tipos)`);

    // 3. Ensayo: los mismos scripts se ejecutan primero en una base temporal y se someten a las
    //    pruebas de integridad. Mientras tanto, la base "pokedex" que ya exista sigue funcionando.
    escribir('\n  3. Ensayo en una base temporal');
    const [existe] = await conexion.query("SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = 'pokedex'");
    if (existe.length && !(await confirmar('     Ya existe una base llamada "pokedex". Primero se ensaya todo en una base temporal y, si sale bien, se reemplaza la actual. ¿Continuar?'))) {
      await conexion.end();
      escribir('     Instalación cancelada: no se cambió nada.');
      return false;
    }
    escribir(`     Se crea "${ENSAYO}" con los mismos scripts. Si algo falla aquí, la base "pokedex" no se toca.`);
    try {
      await crearBase(conexion, escribir, { base: ENSAYO });
      escribir(`     ✔ Instalados ${await comprobarRutinas(ENSAYO)}`);
      escribir('\n     Pruebas de integridad: cada una intenta romper una regla y MySQL debe impedirlo');
      const ensayo = await comprobarReglas(ENSAYO, escribir);
      escribir(`\n     ✔ Ensayo superado: ${resumen(ensayo)}`);
      for (const aviso of ensayo.pruebas.avisos) escribir(`     ⚠ Prueba ${aviso}`);
      escribir('\n     Modificaciones de sql/06_modificaciones.sql (UPDATE, DELETE, ALTER, transacciones y alertas)');
      const modificaciones = await evidencias.ejecutarPasos(conexion, RUTA_MODIFICACIONES, { base: ENSAYO, escribir });
      if (modificaciones.fallos.length) throw new Error(`En "${ENSAYO}" fallaron pasos de sql/06_modificaciones.sql: ${modificaciones.fallos.join('; ')}`);
      escribir(`     ✔ Los ${modificaciones.pasos.length} pasos de sql/06_modificaciones.sql funcionaron`);
    } finally {
      await conexion.query(`DROP DATABASE IF EXISTS ${ENSAYO}`).catch(() => {});
    }
    escribir(`     ✔ Base temporal "${ENSAYO}" eliminada`);

    // 4. Base de datos definitiva
    escribir('\n  4. Base de datos "pokedex"');
    baseReemplazada = true;
    const filas = await crearBase(conexion, escribir);
    escribir(`     ✔ Instalados ${await comprobarRutinas('pokedex')}`);
    const detalle = [];
    try {
      const definitiva = await comprobarReglas('pokedex', (linea) => detalle.push(linea));
      escribir(`     ✔ Comprobada: ${resumen(definitiva)}`);
    } catch (error) {
      detalle.forEach((linea) => escribir(linea));
      throw error;
    }
    escribir('\n     Registros por tabla:');
    for (const f of filas) escribir(`       ${f.tabla.padEnd(18)} ${String(f.filas).padStart(7)}`);

    // Evidencia de la sección 8: el script 06 se ejecuta sobre la base real. Trabaja con un
    // Pokémon de prueba que crea y borra, y deshace cada ALTER: la base queda igual, y la
    // auditoría guarda el registro de lo que hizo.
    escribir('\n     Evidencias: sql/06_modificaciones.sql sobre "pokedex"');
    const modificaciones = await evidencias.ejecutarPasos(conexion, RUTA_MODIFICACIONES, { base: 'pokedex', escribir });
    evidencias.guardar(modificaciones);
    if (modificaciones.fallos.length) throw new Error(`Fallaron pasos de sql/06_modificaciones.sql: ${modificaciones.fallos.join('; ')}`);
    escribir('     ✔ Resultado guardado en evidencias/06_modificaciones.html (un paso por página en evidencias/06/)');

    // 5. Usuario de la página web: lee las tablas y ejecuta los procedimientos, nada más
    escribir('\n  5. Usuario de la página web');
    const env = { PUERTO: '3000', EQUIPO: '' };
    const rutaEnv = path.join(RAIZ, '.env');
    if (fs.existsSync(rutaEnv)) {
      for (const linea of fs.readFileSync(rutaEnv, 'utf8').split(/\r?\n/)) {
        const m = linea.match(/^(PUERTO|EQUIPO)=(.*)$/);
        if (m) env[m[1]] = m[2];
      }
    }
    let usuarioWeb = 'pokedex_app';
    // Contraseña aleatoria con mayúsculas, minúsculas, números y símbolos (cumple las políticas habituales de MySQL)
    let claveWeb = `Pk7_${crypto.randomBytes(12).toString('hex')}-aZ9`;
    try {
      for (const equipo of ['localhost', '127.0.0.1']) {
        await conexion.query(`CREATE USER IF NOT EXISTS 'pokedex_app'@'${equipo}' IDENTIFIED BY ?`, [claveWeb]);
        await conexion.query(`ALTER USER 'pokedex_app'@'${equipo}' IDENTIFIED BY ?`, [claveWeb]);
        // SELECT: leer tablas y vistas. EXECUTE: llamar a los procedimientos y funciones, que
        // escriben con los permisos de quien los creó. Sin INSERT, UPDATE, DELETE, DROP ni ALTER.
        await conexion.query(`GRANT SELECT, EXECUTE ON pokedex.* TO 'pokedex_app'@'${equipo}'`);
      }
      escribir('     ✔ Usuario "pokedex_app" creado: puede leer (SELECT) y ejecutar los procedimientos (EXECUTE); no puede escribir en las tablas');
    } catch (error) {
      usuarioWeb = usuario; claveWeb = clave || '';
      escribir(`     ⚠ No se pudo crear el usuario de la página (${error.code || error.message}).`);
      escribir(`       La página usará el usuario "${usuario}"; su contraseña quedará escrita en el archivo .env.`);
    }
    fs.writeFileSync(rutaEnv, [
      '# Configuración de la Pokédex (archivo creado por el instalador)',
      `PUERTO=${env.PUERTO}`,
      `DB_HOST=${host}`,
      `DB_PORT=${puerto}`,
      `DB_USER=${usuarioWeb}`,
      `DB_PASSWORD=${claveWeb}`,
      'DB_NAME=pokedex',
      '# Integrantes del equipo separados por comas (aparecen en la página "Acerca")',
      `EQUIPO=${env.EQUIPO}`,
      '',
    ].join('\n'), 'utf8');
    await conexion.end();

    // Comprobación: la página puede leer la base con su propio usuario
    const prueba = await mysql.createConnection({ host, port: puerto, user: usuarioWeb, password: claveWeb, database: 'pokedex' });
    const [[conteo]] = await prueba.query('SELECT COUNT(*) AS especies FROM v_pokedex_nacional');
    await prueba.end();
    escribir(`     ✔ Comprobado: la página lee ${conteo.especies} especies con ese usuario. Configuración guardada en .env`);
    return true;
  };

  let errorBase = null;
  let baseLista = false;
  try {
    baseLista = await instalarBase();
  } catch (error) {
    errorBase = error;
    escribir(`\n  ✖ No se pudo dejar lista la base de datos: ${error.message}`);
    if (!baseReemplazada) escribir('\n    El fallo ocurrió antes de tocar la base "pokedex": si ya tenías una instalada, sigue intacta y la página funciona con ella.');
    fs.appendFileSync(ARCHIVO_LOG, `${error.stack || error}\n`);
    await conexion.end().catch(() => {});
  }
  if (!baseLista && !errorBase) return false; // cancelado por el usuario

  // 6. Multimedia
  escribir('\n  6. Imágenes y voces');
  const { descargarMultimedia, contarPendientes } = require('./3_descargar_multimedia');
  const pendientes = contarPendientes();
  if (pendientes && pendientes.faltan === 0) {
    escribir(`     ✔ Ya están descargadas (${pendientes.total} archivos)`);
  } else if (SIN_MULTIMEDIA) {
    escribir('     Omitido. Cuando quieras, ejecuta descargar-multimedia.bat');
  } else if (await confirmar(`     ¿Descargar ahora las imágenes y voces? ${pendientes ? `Faltan ${pendientes.faltan} de ${pendientes.total} archivos` : 'Son unos 5.000 archivos'} y puede tardar varios minutos.`)) {
    await descargarMultimedia(escribir);
  } else {
    escribir('     Pendiente. Cuando quieras, ejecuta descargar-multimedia.bat');
  }

  if (errorBase) {
    throw new Error(`${baseReemplazada
      ? 'La base de datos no quedó instalada (el motivo está más arriba).'
      : 'El ensayo no se superó y la base "pokedex" no se tocó (el motivo está más arriba).'} Las imágenes y voces descargadas se conservan.`);
  }

  // 7. Verificación de punta a punta: base de datos, consultas, página web y multimedia
  escribir('\n  7. Verificación');
  let verificacion = null;
  try {
    const { verificar } = require('./4_verificar');
    verificacion = await verificar(escribir);
  } catch (error) {
    escribir(`     ⚠ La verificación no se pudo completar: ${error.message}`);
    fs.appendFileSync(ARCHIVO_LOG, `${error.stack || error}\n`);
  }
  const sinFallos = verificacion && verificacion.fallos.length === 0;

  escribir('\n  ══════════════════════════════════════════════');
  if (sinFallos) {
    escribir(`   ✔ Instalación terminada y verificada (${verificacion.total} comprobaciones)`);
  } else {
    escribir('   ✔ Instalación terminada');
    escribir(verificacion
      ? `   ⚠ ${verificacion.fallos.length} comprobaciones de la verificación fallaron: revisa las líneas con ✖`
      : '   ⚠ La verificación no se completó');
  }
  escribir('     Para abrir la Pokédex: doble clic en iniciar.bat');
  escribir('     Si la página ya estaba abierta, cierra esa ventana de iniciar.bat y ábrela de nuevo.');
  escribir('  ══════════════════════════════════════════════\n');
  return true;
}

instalar().then((ok) => { process.exitCode = ok ? 0 : 1; }).catch((error) => {
  escribir(`\n  ✖ La instalación se detuvo: ${error.message}`);
  escribir('    El detalle quedó en instalacion.log\n');
  fs.appendFileSync(ARCHIVO_LOG, `${error.stack || error}\n`);
  process.exitCode = 1;
});
