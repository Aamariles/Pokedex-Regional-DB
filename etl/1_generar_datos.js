'use strict';
/**
 * PASO 1 DE LA CARGA — Genera el script SQL con los datos.
 *
 *   node etl/1_generar_datos.js                  (ataques y tipos en español latino)
 *   node etl/1_generar_datos.js --espanol=espana (ataques y tipos en español de España)
 *
 * Lee los CSV de datos/fuente/csv, los transforma a nuestro modelo (etl/lib/transformar.js),
 * comprueba la integridad (etl/lib/validar.js) y escribe:
 *   - sql/02_datos.sql                 → los INSERT de todas las tablas
 *   - datos/generado/multimedia.json   → lista de imágenes y voces por descargar
 *
 * No usa internet ni ninguna API: solo archivos locales.
 */
const fs = require('fs');
const path = require('path');
const { construirTablas } = require('./lib/transformar');
const { validar } = require('./lib/validar');

const RAIZ = path.join(__dirname, '..');
const RUTA_SQL = path.join(RAIZ, 'sql', '02_datos.sql');
const RUTA_MULTIMEDIA = path.join(RAIZ, 'datos', 'generado', 'multimedia.json');
const FILAS_POR_INSERT = 500;
// Orden de inserción: primero las tablas referenciadas, después las que las referencian.
// Primero los catálogos (regiones, tipos, géneros), luego especies, pokémon y ataques,
// y al final las tablas intermedias de las relaciones N:M.
const ORDEN = [
  'generacion', 'region', 'pokedex_regional', 'tipo', 'genero', 'categoria_forma', 'categoria_ataque',
  'metodo_evolucion', 'objeto', 'habilidad',
  'especie', 'pokemon', 'forma', 'ataque',
  'numero_regional', 'evolucion', 'forma_tipo', 'imagen', 'voz', 'pokemon_ataque', 'pokemon_habilidad',
  'auditoria',
];

/** Convierte un valor de JavaScript en un literal SQL de MySQL. */
function literal(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  return `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

/**
 * Construye todo en memoria, sin escribir nada: las tablas ya validadas, el texto del
 * script SQL y la lista de multimedia. Si los datos no cumplen las reglas, lanza un error.
 */
function preparar(opciones = {}) {
  const { tablas, multimedia, avisos, variante } = construirTablas(opciones);

  const errores = validar(tablas);
  if (errores.length) {
    const error = new Error(`Los datos no cumplen las reglas de integridad:\n${errores.map((e) => `   - ${e}`).join('\n')}`);
    error.errores = errores;
    throw error;
  }

  const lineas = [
    '-- ═══════════════════════════════════════════════════════════════════════════',
    '--  POKÉDEX NACIONAL · Script 02 — DATOS (DML)',
    '--  Archivo GENERADO por etl/1_generar_datos.js a partir de los CSV de datos/fuente/csv.',
    '--  No lo edites a mano: cambia la fuente o el ETL y vuelve a generarlo.',
    `--  Variante de español para ataques y tipos: ${variante === 'latino' ? 'Latinoamérica' : 'España'}`,
    '-- ═══════════════════════════════════════════════════════════════════════════',
    '',
    'USE pokedex;',
    'SET NAMES utf8mb4;',
    'START TRANSACTION;',
    '',
  ];
  const faltan = Object.keys(tablas).filter((t) => !ORDEN.includes(t));
  if (faltan.length) throw new Error(`Las tablas ${faltan.join(', ')} no tienen lugar en el orden de inserción`);
  for (const nombre of ORDEN) {
    const { columnas, filas } = tablas[nombre];
    lineas.push(`-- ${nombre}: ${filas.length} filas${filas.length ? '' : ' (empieza vacía)'}`);
    for (let i = 0; i < filas.length; i += FILAS_POR_INSERT) {
      const bloque = filas.slice(i, i + FILAS_POR_INSERT).map((f) => `(${f.map(literal).join(', ')})`);
      lineas.push(`INSERT INTO ${nombre} (${columnas.join(', ')}) VALUES`);
      lineas.push(`${bloque.join(',\n')};`);
    }
    lineas.push('');
  }
  lineas.push('COMMIT;', '');

  // Lista de archivos multimedia (sin repetidos)
  const origen = JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos', 'fuente', 'ORIGEN.json'), 'utf8'));
  const vistos = new Set();
  const archivos = multimedia.filter((m) => (vistos.has(m.destino) ? false : vistos.add(m.destino)));
  const multimediaJson = JSON.stringify({
    repositorios: {
      sprites: { repo: 'PokeAPI/sprites', commit: origen.sprites.commit },
      voces: { repo: 'PokeAPI/cries', commit: origen.voces.commit },
    },
    archivos: archivos.map((m) => [m.repositorio, m.origen, m.destino]),
  });

  return { tablas, avisos, variante, sql: lineas.join('\n'), multimediaJson, archivos: archivos.length };
}

/** Escribe un archivo solo si su contenido es distinto del que ya hay. Devuelve true si lo escribió. */
function escribirSiCambia(ruta, contenido) {
  if (fs.existsSync(ruta) && fs.readFileSync(ruta, 'utf8') === contenido) return false;
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  fs.writeFileSync(ruta, contenido, 'utf8');
  return true;
}

/**
 * Genera y valida los datos, y deja al día sql/02_datos.sql y datos/generado/multimedia.json.
 * Solo reescribe un archivo cuando su contenido cambió.
 */
function generar(opciones = {}) {
  const p = preparar(opciones);
  const cambioSql = escribirSiCambia(RUTA_SQL, p.sql);
  const cambioMultimedia = escribirSiCambia(RUTA_MULTIMEDIA, p.multimediaJson);
  return { tablas: p.tablas, avisos: p.avisos, variante: p.variante, archivos: p.archivos, cambioSql, cambioMultimedia };
}

/** Variante de español con la que se generó el sql/02_datos.sql que hay en disco (null si no existe). */
function varianteActual() {
  if (!fs.existsSync(RUTA_SQL)) return null;
  const descriptor = fs.openSync(RUTA_SQL, 'r');
  try {
    const bufer = Buffer.alloc(1200);
    const leidos = fs.readSync(descriptor, bufer, 0, bufer.length, 0);
    const cabecera = bufer.slice(0, leidos).toString('utf8');
    const m = cabecera.match(/Variante de español[^\n]*:\s*(España|Latinoamérica)/);
    if (!m) return null;
    return m[1] === 'España' ? 'espana' : 'latino';
  } finally {
    fs.closeSync(descriptor);
  }
}

if (require.main === module) {
  const arg = process.argv.find((a) => a.startsWith('--espanol='));
  const espanol = arg ? arg.split('=')[1] : (process.env.POKEDEX_ESPANOL || 'latino');
  try {
    const r = generar({ espanol });
    console.log('✔ Datos generados y validados\n');
    for (const nombre of ORDEN) console.log(`   ${nombre.padEnd(18)} ${String(r.tablas[nombre].filas.length).padStart(7)} filas`);
    console.log(`\n   Archivos multimedia por descargar: ${r.archivos}`);
    if (r.avisos.length) {
      console.log('\nAvisos:');
      r.avisos.forEach((a) => console.log('   •', a));
    }
    console.log(`\n${r.cambioSql ? 'Se escribió' : 'Ya estaba al día'} sql/02_datos.sql · ${r.cambioMultimedia ? 'se escribió' : 'ya estaba al día'} datos/generado/multimedia.json`);
  } catch (error) {
    console.error(`✖ ${error.message}`);
    process.exit(1);
  }
}

module.exports = { preparar, generar, varianteActual, ORDEN };
