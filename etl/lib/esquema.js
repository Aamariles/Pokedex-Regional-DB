'use strict';
/**
 * Lee sql/01_esquema.sql y devuelve lo que declara: tablas, columnas con su tipo y restricciones.
 *
 * La validación de la carga (validar.js) y la verificación (4_verificar.js) usan este resultado
 * para comparar los datos y la base instalada contra el propio script. Así las reglas están
 * escritas una sola vez, en el script, y no hay una segunda lista que mantener a mano.
 */
const fs = require('fs');
const path = require('path');

const RUTA_ESQUEMA = path.join(__dirname, '..', '..', 'sql', '01_esquema.sql');

/** Parte "a, b, c" en ['a', 'b', 'c'] sin romper los paréntesis: "a, (CASE … END)" son dos partes. */
function partirLista(texto) {
  const partes = [];
  let nivel = 0;
  let actual = '';
  for (const c of texto) {
    if (c === '(') nivel++;
    if (c === ')') nivel--;
    if (c === ',' && nivel === 0) { partes.push(actual.trim()); actual = ''; } else actual += c;
  }
  if (actual.trim()) partes.push(actual.trim());
  return partes;
}

/** Devuelve el texto que hay entre el paréntesis que abre en `desde` y el que lo cierra. */
function entreParentesis(texto, desde) {
  let nivel = 0;
  for (let i = desde; i < texto.length; i++) {
    if (texto[i] === '(') nivel++;
    if (texto[i] === ')' && --nivel === 0) return texto.slice(desde + 1, i);
  }
  throw new Error(`Paréntesis sin cerrar en: ${texto.slice(desde, desde + 60)}`);
}

function leerColumna(texto) {
  const m = texto.match(/^(\w+)\s+(TINYINT UNSIGNED|SMALLINT UNSIGNED|INT UNSIGNED|BOOLEAN|DATETIME|VARCHAR\((\d+)\)|DECIMAL\((\d+),(\d+)\))/);
  if (!m) throw new Error(`No se reconoce la columna: ${texto.slice(0, 80)}`);
  // Valor por defecto: una constante (DEFAULT 3, DEFAULT FALSE), CURRENT_TIMESTAMP o una expresión entre paréntesis
  const defecto = texto.match(/\bDEFAULT\s+(\((?:[^()]|\([^()]*\))*\)|'(?:[^']|'')*'|[\w.]+)/);
  const columna = {
    nombre: m[1],
    tipo: m[2],
    nulo: !/\bNOT NULL\b/.test(texto),
    binaria: /COLLATE utf8mb4_bin/.test(texto),            // se compara tal cual, sin plegar tildes
    autoincremento: /\bAUTO_INCREMENT\b/.test(texto),
    defecto: defecto ? defecto[1] : null,
    comentario: (texto.match(/COMMENT '((?:[^']|'')*)'/) || [])[1] || '',
  };
  if (m[2] === 'TINYINT UNSIGNED') Object.assign(columna, { clase: 'entero', minimo: 0, maximo: 255 });
  else if (m[2] === 'SMALLINT UNSIGNED') Object.assign(columna, { clase: 'entero', minimo: 0, maximo: 65535 });
  else if (m[2] === 'INT UNSIGNED') Object.assign(columna, { clase: 'entero', minimo: 0, maximo: 4294967295 });
  else if (m[2] === 'BOOLEAN') Object.assign(columna, { clase: 'booleano' });
  else if (m[2] === 'DATETIME') Object.assign(columna, { clase: 'fecha' });
  else if (m[3]) Object.assign(columna, { clase: 'texto', largo: Number(m[3]) });
  else Object.assign(columna, { clase: 'decimal', decimales: Number(m[5]), maximo: 10 ** (Number(m[4]) - Number(m[5])) - 10 ** -Number(m[5]) });
  return columna;
}

function leerRestriccion(texto, tabla) {
  const m = texto.match(/^CONSTRAINT (\w+)\s+(PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)\s*\(/);
  if (!m) throw new Error(`No se reconoce la restricción: ${texto.slice(0, 80)}`);
  const restriccion = { nombre: m[1], clase: m[2], tabla };
  const dentro = entreParentesis(texto, m[0].length - 1);
  if (m[2] === 'CHECK') {
    restriccion.condicion = dentro.replace(/\s+/g, ' ');
  } else {
    const partes = partirLista(dentro);
    // Una parte entre paréntesis es una expresión: la clave única solo aplica donde no vale NULL
    restriccion.columnas = partes.filter((p) => !p.startsWith('('));
    restriccion.expresiones = partes.filter((p) => p.startsWith('(')).map((p) => p.slice(1, -1).replace(/\s+/g, ' '));
  }
  if (m[2] === 'FOREIGN KEY') {
    const r = texto.match(/REFERENCES (\w+) \(([^)]+)\) ON UPDATE (CASCADE|RESTRICT) ON DELETE (CASCADE|RESTRICT)/);
    if (!r) throw new Error(`Clave foránea sin REFERENCES … ON UPDATE … ON DELETE: ${texto.slice(0, 80)}`);
    Object.assign(restriccion, { tablaPadre: r[1], columnasPadre: partirLista(r[2]), alActualizar: r[3], alBorrar: r[4] });
  }
  return restriccion;
}

/**
 * @returns {{tablas: Array, restricciones: Array, indices: Array}}
 *   tablas[i] = { nombre, comentario, columnas: [...], restricciones: [...], indices: [...] }
 */
function leerEsquema(ruta = RUTA_ESQUEMA) {
  const texto = fs.readFileSync(ruta, 'utf8').replace(/\r\n/g, '\n');
  const tablas = [];
  const patron = /^CREATE TABLE (\w+) \(\n([\s\S]*?)\n\) ENGINE = InnoDB COMMENT = '([^']*)';/gm;
  let m;
  while ((m = patron.exec(texto))) {
    const tabla = { nombre: m[1], comentario: m[3], columnas: [], restricciones: [], indices: [] };
    // Cada elemento empieza con dos espacios de sangría; las líneas más sangradas lo continúan.
    const elementos = [];
    for (const linea of m[2].split('\n')) {
      if (!linea.trim() || linea.trim().startsWith('--')) continue;
      if (/^ {2}\S/.test(linea)) elementos.push(linea.trim()); else elementos[elementos.length - 1] += ` ${linea.trim()}`;
    }
    for (const elemento of elementos) {
      const cuerpo = elemento.replace(/,$/, '');
      if (cuerpo.startsWith('CONSTRAINT ')) tabla.restricciones.push(leerRestriccion(cuerpo, tabla.nombre));
      else if (cuerpo.startsWith('INDEX ')) {
        const i = cuerpo.match(/^INDEX (\w+) \(([^)]+)\)$/);
        if (!i) throw new Error(`No se reconoce el índice: ${cuerpo}`);
        tabla.indices.push({ nombre: i[1], tabla: tabla.nombre, columnas: partirLista(i[2]) });
      } else tabla.columnas.push(leerColumna(cuerpo));
    }
    tablas.push(tabla);
  }
  if (!tablas.length) throw new Error(`No se encontró ninguna tabla en ${ruta}`);
  return {
    tablas,
    restricciones: tablas.flatMap((t) => t.restricciones),
    indices: tablas.flatMap((t) => t.indices),
  };
}

module.exports = { leerEsquema, RUTA_ESQUEMA };
