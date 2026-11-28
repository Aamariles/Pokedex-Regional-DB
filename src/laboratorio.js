'use strict';
/**
 * Lee las consultas de sql/04_consultas.sql para mostrarlas y ejecutarlas en la sección
 * "Consultas". El usuario solo elige una de la lista: nunca escribe SQL, así que no hay
 * riesgo de inyección ni de que alguien modifique la base.
 *
 * Formato del archivo:
 *   -- @seccion <título>          abre un bloque; vale para las consultas que siguen
 *   -- @consulta <identificador>  abre una consulta
 *   -- @titulo, -- @conceptos, -- @explicacion   sus datos
 *   -- @pregunta, -- @usa, -- @tecnica, -- @justificacion   la ficha que pide la sección 7
 *   …el SQL, hasta la línea que termina en punto y coma.
 * Lo que haya entre el final de una consulta y la siguiente (rótulos, comentarios) se ignora.
 */
const fs = require('fs');
const path = require('path');
const config = require('./config');

let ejemplos = null;

function cargar() {
  if (ejemplos) return ejemplos;
  const lineas = fs.readFileSync(path.join(config.raiz, 'sql', '04_consultas.sql'), 'utf8').split(/\r?\n/);
  const lista = [];
  let seccion = '';
  let actual = null;   // consulta que se está leyendo
  for (const linea of lineas) {
    let m;
    if ((m = linea.match(/^-- @seccion\s+(.+)$/))) { seccion = m[1].trim(); actual = null; continue; }
    if ((m = linea.match(/^-- @consulta\s+(\S+)/))) { actual = { id: m[1], seccion, meta: {}, sql: [] }; lista.push(actual); continue; }
    if (!actual) continue;
    if ((m = linea.match(/^-- @(\w+)\s+(.*)$/))) { actual.meta[m[1]] = m[2].trim(); continue; }
    actual.sql.push(linea);
    if (/;\s*$/.test(linea)) actual = null;   // fin de la sentencia
  }
  ejemplos = lista.map((c) => ({
    id: c.id,
    seccion: c.seccion,
    titulo: c.meta.titulo || `Consulta ${c.id}`,
    conceptos: c.meta.conceptos || '',
    explicacion: c.meta.explicacion || '',
    // Ficha de las consultas de la sección 7 del enunciado
    pregunta: c.meta.pregunta || '',
    usa: c.meta.usa || '',
    tecnica: c.meta.tecnica || '',
    justificacion: c.meta.justificacion || '',
    sql: c.sql.join('\n').trim().replace(/;\s*$/, ''),
  }));
  return ejemplos;
}

const buscar = (id) => cargar().find((c) => c.id === id) || null;

/** Las consultas agrupadas por bloque, en el orden del archivo: [{ titulo, consultas }]. */
function secciones() {
  const grupos = [];
  for (const c of cargar()) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.titulo === c.seccion) ultimo.consultas.push(c); else grupos.push({ titulo: c.seccion, consultas: [c] });
  }
  return grupos;
}

module.exports = { cargar, buscar, secciones };
