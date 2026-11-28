'use strict';
/**
 * PASO 2 DE LA CARGA — Crea la base de datos en MySQL y la llena.
 * Ejecuta en orden: sql/01_esquema.sql → sql/02_datos.sql → sql/03_vistas_y_rutinas.sql
 *
 * Normalmente lo llama el instalador (etl/instalar.js), que antes ensaya los mismos
 * scripts en una base temporal. También se puede usar solo:
 *   node etl/2_crear_base.js --usuario=root --clave=TU_CLAVE [--host=127.0.0.1] [--puerto=3306]
 *
 * Equivale a abrir esos tres archivos en MySQL Workbench y ejecutarlos uno tras otro.
 */
const path = require('path');
const mysql = require('mysql2/promise');
const { ejecutarScript } = require('./lib/sql');
const { leerEsquema } = require('./lib/esquema');

const RAIZ = path.join(__dirname, '..');
const BASE = 'pokedex';
const SCRIPTS = [
  ['01_esquema.sql', 'Creando la estructura (tablas, claves, restricciones e índices)'],
  ['02_datos.sql', 'Insertando los datos'],
  ['03_vistas_y_rutinas.sql', 'Creando las vistas, funciones, procedimientos y triggers'],
];
// Las tablas, en el orden en que las declara sql/01_esquema.sql
const TABLAS = leerEsquema().tablas.map((t) => t.nombre);

/**
 * Devuelve la función que adapta cada sentencia de los scripts para crear la base con otro
 * nombre. Los scripts solo nombran la base en tres sentencias (DROP DATABASE, CREATE DATABASE
 * y USE); cualquier otra mención detiene el proceso, para no tocar por error la base real.
 */
function paraOtraBase(base) {
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(base)) throw new Error(`Nombre de base no válido: ${base}`);
  return (sentencia) => {
    const m = sentencia.match(/^(DROP DATABASE IF EXISTS|CREATE DATABASE|USE)\s+(\w+)/i);
    if (m) {
      if (m[2] !== BASE) throw new Error(`El script nombra la base "${m[2]}" y se esperaba "${BASE}"`);
      return `${m[1]} ${base}${sentencia.slice(m[0].length)}`;
    }
    if (/^(DROP|CREATE|ALTER)\s+(DATABASE|SCHEMA)\b|^USE\b/i.test(sentencia) || /\bpokedex\.\w/.test(sentencia)) {
      throw new Error(`Sentencia que nombra la base de una forma no prevista: ${sentencia.slice(0, 90)}`);
    }
    return sentencia;
  };
}

/**
 * Crea y llena la base. `conexionAdmin` debe poder crear bases de datos.
 * @param opciones  { base: nombre con el que se crea; por defecto "pokedex" }
 * @returns filas { tabla, filas } con la cantidad de registros de cada tabla
 */
async function crearBase(conexionAdmin, escribir = console.log, { base = BASE } = {}) {
  const transformar = base === BASE ? undefined : paraOtraBase(base);
  for (const [archivo, titulo] of SCRIPTS) {
    const inicio = Date.now();
    let ultimo = 0;
    const total = await ejecutarScript(conexionAdmin, path.join(RAIZ, 'sql', archivo), (hechas, todas) => {
      const pct = Math.floor((hechas / todas) * 100);
      if (process.stdout.isTTY && pct !== ultimo) { process.stdout.write(`\r   ${titulo}… ${pct}%   `); ultimo = pct; }
    }, transformar);
    if (process.stdout.isTTY) process.stdout.write('\r');
    escribir(`     ✔ ${titulo}: ${total} sentencias en ${((Date.now() - inicio) / 1000).toFixed(1)} s`);
  }
  const [filas] = await conexionAdmin.query(TABLAS.map((t) => `SELECT '${t}' AS tabla, COUNT(*) AS filas FROM ${base}.${t}`).join(' UNION ALL '));
  return filas;
}

if (require.main === module) {
  const arg = (nombre, defecto) => { const a = process.argv.find((x) => x.startsWith(`--${nombre}=`)); return a ? a.slice(nombre.length + 3) : defecto; };
  (async () => {
    const conexion = await mysql.createConnection({
      host: arg('host', '127.0.0.1'), port: Number(arg('puerto', 3306)), user: arg('usuario', 'root'), password: arg('clave', ''),
    });
    const filas = await crearBase(conexion);
    console.log('\n   Registros por tabla:');
    for (const f of filas) console.log(`     ${f.tabla.padEnd(18)} ${String(f.filas).padStart(7)}`);
    await conexion.end();
  })().catch((e) => { console.error(`\n✖ ${e.message}`); process.exit(1); });
}

module.exports = { crearBase, paraOtraBase, TABLAS, BASE };
