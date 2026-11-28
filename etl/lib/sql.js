'use strict';
/**
 * Utilidades para ejecutar los scripts .sql desde Node (sin depender del programa mysql.exe).
 */
const fs = require('fs');

/**
 * Divide el texto de un script en sentencias, como lo hace MySQL Workbench:
 *  - respeta los textos entre comillas (un ; dentro de una cadena no termina la sentencia);
 *  - descarta los comentarios "-- " y los bloques de comentario;
 *  - entiende la orden DELIMITER: los procedimientos, funciones y triggers llevan ; dentro de
 *    su cuerpo, así que el script cambia el delimitador (DELIMITER $$) mientras los define y lo
 *    devuelve a ; al terminar (DELIMITER ;). La orden DELIMITER no se envía a MySQL: es del cliente.
 */
function dividirSentencias(texto) {
  const sentencias = [];
  let delimitador = ';';
  let actual = '';
  let i = 0;
  const n = texto.length;
  let inicioDeLinea = true;
  const cerrar = () => { if (actual.trim()) sentencias.push(actual.trim()); actual = ''; };

  while (i < n) {
    // DELIMITER solo se reconoce al principio de una línea y fuera de una sentencia a medias
    if (inicioDeLinea && !actual.trim()) {
      const resto = texto.slice(i, i + 200);
      const m = resto.match(/^[ \t]*DELIMITER[ \t]+(\S+)[ \t]*(\r?\n|$)/i);
      if (m) {
        delimitador = m[1];
        i += m[0].length;
        inicioDeLinea = true;
        continue;
      }
    }
    const c = texto[i];
    if (c === "'" || c === '"' || c === '`') {               // texto o nombre entre comillas
      let j = i + 1;
      while (j < n) {
        if (texto[j] === '\\' && c !== '`') { j += 2; continue; }   // carácter escapado
        if (texto[j] === c) { if (texto[j + 1] === c) { j += 2; continue; } break; }
        j++;
      }
      actual += texto.slice(i, j + 1);
      i = j + 1;
      inicioDeLinea = false;
      continue;
    }
    if (c === '-' && texto[i + 1] === '-' && (i + 2 >= n || /\s/.test(texto[i + 2]))) {  // comentario de línea
      while (i < n && texto[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && texto[i + 1] === '*') {                  // bloque de comentario
      const fin = texto.indexOf('*/', i + 2);
      i = fin === -1 ? n : fin + 2;
      continue;
    }
    if (texto.startsWith(delimitador, i)) {
      cerrar();
      i += delimitador.length;
      inicioDeLinea = false;
      continue;
    }
    actual += c;
    inicioDeLinea = c === '\n';
    i++;
  }
  cerrar();
  return sentencias;
}

/**
 * Ejecuta un script completo, sentencia por sentencia.
 * @param conexion    conexión de mysql2/promise
 * @param ruta        archivo .sql
 * @param alAvanzar   función (hechas, total) para mostrar el progreso
 * @param transformar función que recibe cada sentencia y devuelve la que se ejecuta
 *                    (sirve para ensayar el mismo script en una base con otro nombre)
 */
async function ejecutarScript(conexion, ruta, alAvanzar = () => {}, transformar = (sentencia) => sentencia) {
  // Se transforman todas antes de ejecutar la primera: si alguna no es válida, no se toca nada
  const lista = dividirSentencias(fs.readFileSync(ruta, 'utf8')).map(transformar);
  for (let k = 0; k < lista.length; k++) {
    try {
      await conexion.query(lista[k]);
    } catch (error) {
      error.message = `${error.message}\n   en la sentencia ${k + 1} de ${ruta}:\n   ${lista[k].slice(0, 220)}…`;
      throw error;
    }
    alAvanzar(k + 1, lista.length);
  }
  return lista.length;
}

module.exports = { dividirSentencias, ejecutarScript };
