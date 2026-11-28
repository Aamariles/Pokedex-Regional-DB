'use strict';
/**
 * Conexión a MySQL. Toda la aplicación lee la base por aquí: cada página se arma
 * en el servidor con consultas SQL directas (no hay ninguna API de por medio).
 */
const mysql = require('mysql2/promise');
const config = require('./config');

// Un "pool" mantiene varias conexiones abiertas y las reutiliza entre peticiones.
const pool = mysql.createPool({
  ...config.db,
  charset: 'UTF8MB4_0900_AI_CI', // la misma colación de la base: los textos se comparan igual en todas partes
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true, // DECIMAL y promedios llegan como números, no como texto
  dateStrings: true,    // las fechas de la auditoría llegan tal como las guarda MySQL
});

/** Ejecuta una consulta y devuelve sus filas. Los ? se reemplazan de forma segura por `parametros`. */
async function consultar(sql, parametros = []) {
  const [filas] = await pool.query(sql, parametros);
  return filas;
}

/**
 * Llama a un procedimiento almacenado con una conexión propia del pool y devuelve sus parámetros
 * de salida. Las variables de sesión (@salida) viven en una conexión, así que el CALL y el SELECT
 * que las lee tienen que ir por la misma.
 * @param nombre      nombre del procedimiento (texto fijo del programa, nunca del usuario)
 * @param parametros  valores de entrada; se envían como ? y MySQL los escapa
 * @param salidas     nombres de los parámetros de salida
 */
async function llamar(nombre, parametros = [], salidas = []) {
  if (!/^sp_\w+$/.test(nombre)) throw new Error(`Procedimiento no válido: ${nombre}`);
  const conexion = await pool.getConnection();
  try {
    const marcas = [...parametros.map(() => '?'), ...salidas.map((s) => `@${s}`)].join(', ');
    await conexion.query(`CALL ${nombre}(${marcas})`, parametros);
    if (!salidas.length) return {};
    const [[fila]] = await conexion.query(`SELECT ${salidas.map((s) => `@${s} AS ${s}`).join(', ')}`);
    return fila;
  } finally {
    conexion.release();
  }
}

/** Igual que consultar(), pero devuelve solo la primera fila (o null). */
async function consultarUno(sql, parametros = []) {
  const filas = await consultar(sql, parametros);
  return filas[0] || null;
}

/** Devuelve filas y nombres de columnas (para mostrar resultados de consultas libres). */
async function consultarConColumnas(sql) {
  const [filas, campos] = await pool.query(sql);
  return { filas, columnas: (campos || []).map((c) => c.name) };
}

module.exports = { pool, consultar, consultarUno, consultarConColumnas, llamar };
