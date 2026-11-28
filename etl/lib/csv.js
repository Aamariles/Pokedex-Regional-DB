'use strict';
/**
 * Lector de archivos CSV (formato RFC 4180) sin dependencias externas.
 * Soporta campos entre comillas, comillas dobles escapadas ("") y saltos de
 * línea dentro de un campo (las descripciones de la Pokédex los traen).
 */
const fs = require('fs');

/** Convierte el texto de un CSV en una matriz de filas (arreglos de textos). */
function analizarCsv(texto) {
  const filas = [];
  let fila = [];
  let campo = '';
  let entreComillas = false;
  let i = 0;
  const n = texto.length;
  if (texto.charCodeAt(0) === 0xfeff) i = 1; // BOM

  while (i < n) {
    const c = texto[i];
    if (entreComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i += 2; continue; }
        entreComillas = false; i++; continue;
      }
      campo += c; i++; continue;
    }
    if (c === '"') { entreComillas = true; i++; continue; }
    if (c === ',') { fila.push(campo); campo = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; i++; continue; }
    campo += c; i++;
  }
  if (campo !== '' || fila.length > 0) { fila.push(campo); filas.push(fila); }
  return filas;
}

/**
 * Lee un CSV con encabezado y devuelve un arreglo de objetos {columna: valor}.
 * Todos los valores quedan como texto; '' significa "sin dato".
 */
function leerCsv(ruta) {
  const filas = analizarCsv(fs.readFileSync(ruta, 'utf8'));
  const encabezado = filas.shift();
  return filas
    .filter((f) => f.length > 1 || f[0] !== '')
    .map((f) => {
      const obj = {};
      for (let k = 0; k < encabezado.length; k++) obj[encabezado[k]] = f[k] === undefined ? '' : f[k];
      return obj;
    });
}

module.exports = { analizarCsv, leerCsv };
