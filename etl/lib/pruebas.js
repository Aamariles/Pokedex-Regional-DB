'use strict';
/**
 * PRUEBAS DE INTEGRIDAD — ejecuta sql/05_pruebas_de_integridad.sql contra una base ya cargada.
 *
 * Cada prueba intenta romper una regla (repetir una clave, dejar una fila sin padre, guardar
 * un valor fuera de rango…). La prueba pasa cuando MySQL rechaza la sentencia. Las dos últimas
 * comprueban el efecto de ON DELETE CASCADE y ON UPDATE CASCADE.
 *
 * Nada queda cambiado: cada prueba corre dentro de una transacción que termina en ROLLBACK,
 * y solo se admiten sentencias INSERT, UPDATE, DELETE, SELECT, CALL y SET @variable (ninguna
 * que cambie la estructura). Los CALL de las pruebas son a procedimientos que rechazan los
 * datos antes de abrir su propia transacción, así que tampoco dejan nada escrito.
 */
const fs = require('fs');
const path = require('path');
const { dividirSentencias } = require('./sql');

const RUTA_PRUEBAS = path.join(__dirname, '..', '..', 'sql', '05_pruebas_de_integridad.sql');

/** Errores con los que MySQL rechaza un dato que rompe una regla de integridad. */
const ERRORES_DE_INTEGRIDAD = new Map([
  [1062, 'valor repetido en una clave primaria o única'],
  [1048, 'valor nulo en una columna NOT NULL'],
  [1364, 'falta el valor de una columna obligatoria'],
  [1452, 'clave foránea: la fila padre no existe'],
  [1216, 'clave foránea: la fila padre no existe'],
  [1451, 'clave foránea: la fila tiene hijas'],
  [1217, 'clave foránea: la fila tiene hijas'],
  [3819, 'no se cumple una restricción CHECK'],
  [1644, 'un trigger o un procedimiento rechazó el cambio (SIGNAL)'],
  [1264, 'número fuera del rango del tipo de dato'],
  [1406, 'texto más largo que la columna'],
]);
/** Estos dos solo son errores en modo estricto; sin él, MySQL recorta el valor y avisa. */
const SOLO_EN_MODO_ESTRICTO = new Set([1264, 1406]);
// CALL: un procedimiento que debe rechazar datos inválidos. SET: guardar un valor en una
// variable de sesión para la consulta de control. Ninguna cambia la estructura.
const PERMITIDAS = /^(INSERT|UPDATE|DELETE|SELECT|CALL|SET\s+@)/i;
const DE_TRANSACCION = /^(START TRANSACTION|ROLLBACK)$/i;

/** Lee el script y devuelve sus pruebas: { id, mecanismo, regla, clase, esperado, sentencias }. */
function leerPruebas(ruta = RUTA_PRUEBAS) {
  const texto = fs.readFileSync(ruta, 'utf8');
  const pruebas = texto.split(/^-- @prueba\s+/m).slice(1).map((bloque) => {
    const lineas = bloque.split(/\r?\n/);
    const id = lineas.shift().trim();
    const meta = {};
    const sql = [];
    for (const linea of lineas) {
      const m = linea.match(/^-- @(\w+)\s+(.*)$/);
      if (m) meta[m[1]] = m[2].trim(); else sql.push(linea);
    }
    const espera = (meta.espera || '').match(/^(error|resultado)\s+(\d+)$/);
    if (!espera) throw new Error(`La prueba ${id} no dice qué espera: "-- @espera error 1062" o "-- @espera resultado 0"`);
    // Las transacciones las pone quien ejecuta la prueba; las del script son para usarlo a mano
    const sentencias = dividirSentencias(sql.join('\n')).filter((s) => !DE_TRANSACCION.test(s));
    const ajena = sentencias.find((s) => !PERMITIDAS.test(s));
    if (ajena) throw new Error(`La prueba ${id} trae una sentencia que no es INSERT, UPDATE, DELETE, SELECT, CALL ni SET @: ${ajena.slice(0, 60)}`);
    const prueba = { id, mecanismo: meta.mecanismo || '', regla: meta.regla || '', clase: espera[1], esperado: Number(espera[2]), sentencias };
    if (prueba.clase === 'error' && sentencias.length !== 1) throw new Error(`La prueba ${id} espera un error y debe tener una sola sentencia (tiene ${sentencias.length})`);
    if (prueba.clase === 'resultado') {
      prueba.sonda = [...sentencias].reverse().find((s) => /^SELECT\b/i.test(s));
      if (!prueba.sonda || sentencias.length < 2) throw new Error(`La prueba ${id} espera un resultado y necesita una sentencia que cambie datos y un SELECT final`);
    }
    return prueba;
  });
  if (!pruebas.length) throw new Error(`No se encontró ninguna prueba en ${ruta}`);
  const repetida = pruebas.find((p, i) => pruebas.findIndex((q) => q.id === p.id) !== i);
  if (repetida) throw new Error(`Hay dos pruebas con el número ${repetida.id}`);
  return pruebas;
}

/**
 * Ejecuta las pruebas con una conexión que pueda escribir en la base.
 * @param conexion  conexión de mysql2/promise (administrador)
 * @param escribir  función que recibe cada línea del informe
 * @param opciones  { base: nombre de la base donde se prueban }
 * @returns {{total: number, fallos: string[], avisos: string[]}}
 */
async function probarIntegridad(conexion, escribir = console.log, { base = 'pokedex' } = {}) {
  if (!/^[a-z][a-z0-9_]*$/.test(base)) throw new Error(`Nombre de base no válido: ${base}`);
  const pruebas = leerPruebas();
  const fallos = [];
  const avisos = [];
  await conexion.query(`USE ${base}`);
  const [[sesion]] = await conexion.query('SELECT @@SESSION.sql_mode AS modo');
  const estricto = /STRICT_(TRANS|ALL)_TABLES/.test(String(sesion.modo || ''));

  for (const p of pruebas) {
    const titulo = `${p.id} ${p.mecanismo}: ${p.regla}`;
    const bien = (detalle) => escribir(`     ✔ ${titulo} → ${detalle}`);
    const mal = (detalle) => { fallos.push(`${p.id} ${p.regla}`); escribir(`     ✖ ${titulo}`); escribir(`         → ${detalle}`); };

    if (p.clase === 'error' && SOLO_EN_MODO_ESTRICTO.has(p.esperado) && !estricto) {
      avisos.push(`${p.id}: omitida porque esta conexión no está en modo estricto`);
      escribir(`     ⚠ ${titulo} → omitida: la conexión no está en modo estricto`);
      continue;
    }

    await conexion.query('START TRANSACTION');
    try {
      if (p.clase === 'error') {
        let rechazo = null;
        try { await conexion.query(p.sentencias[0]); } catch (error) { rechazo = error; }
        if (!rechazo) {
          mal('MySQL ACEPTÓ la sentencia: la regla no se está haciendo cumplir');
        } else if (rechazo.errno === p.esperado) {
          bien(`rechazada con el error ${rechazo.errno}`);
        } else if (ERRORES_DE_INTEGRIDAD.has(rechazo.errno)) {
          avisos.push(`${p.id}: rechazada con el error ${rechazo.errno} y se esperaba el ${p.esperado}`);
          bien(`rechazada con el error ${rechazo.errno} (se esperaba el ${p.esperado}): ${ERRORES_DE_INTEGRIDAD.get(rechazo.errno)}`);
        } else {
          mal(`la sentencia falló por otro motivo, no por la regla: ${rechazo.errno || rechazo.code || ''} ${rechazo.sqlMessage || rechazo.message}`);
        }
      } else {
        const medir = async () => { const [filas] = await conexion.query(p.sonda); return Number(Object.values(filas[0])[0]); };
        const antes = await medir();
        for (const sentencia of p.sentencias) if (sentencia !== p.sonda) await conexion.query(sentencia);
        const despues = await medir();
        await conexion.query('ROLLBACK');
        const restaurado = await medir();
        if (antes === p.esperado) mal(`la consulta de control ya daba ${antes} antes de la prueba: no demuestra nada`);
        else if (despues !== p.esperado) mal(`quedaron ${despues} filas y se esperaban ${p.esperado} (antes había ${antes})`);
        else if (restaurado !== antes) mal(`el ROLLBACK no devolvió las ${antes} filas: hay ${restaurado}`);
        else bien(`${antes} filas antes, ${despues} después; el ROLLBACK las devolvió`);
      }
    } catch (error) {
      mal(`no se pudo ejecutar: ${error.errno || error.code || ''} ${error.sqlMessage || error.message}`);
    } finally {
      await conexion.query('ROLLBACK');
    }
  }
  return { total: pruebas.length, fallos, avisos };
}

module.exports = { probarIntegridad, leerPruebas, ERRORES_DE_INTEGRIDAD, RUTA_PRUEBAS };
