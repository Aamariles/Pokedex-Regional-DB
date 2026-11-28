'use strict';
/**
 * EVIDENCIAS — ejecuta un script de demostración paso a paso y guarda lo que respondió MySQL.
 *
 * Lo usa el instalador con sql/06_modificaciones.sql: cada UPDATE, DELETE y ALTER va entre una
 * consulta ANTES y otra DESPUÉS, y las alertas esperan un error concreto. El resultado queda en
 *   evidencias/06_modificaciones.json   (datos)
 *   evidencias/06_modificaciones.html   (todos los pasos en una página)
 *   evidencias/06/<paso>.html           (un paso por página, para las capturas del documento)
 *
 * Formato del script: ver la cabecera de sql/06_modificaciones.sql.
 */
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..', '..');
const CARPETA = path.join(RAIZ, 'evidencias');

/** Lee el script y devuelve sus pasos: { id, titulo, clase, objetivo, sentencias: [{ sql, rotulo, espera }] }. */
function leerPasos(ruta) {
  const texto = fs.readFileSync(ruta, 'utf8');
  const pasos = texto.split(/^-- @paso\s+/m).slice(1).map((bloque) => {
    const lineas = bloque.split(/\r?\n/);
    const paso = { id: lineas.shift().trim(), titulo: '', clase: '', objetivo: '', sentencias: [] };
    let actual = [];
    let rotulo = null;
    let espera = null;
    for (const linea of lineas) {
      const m = linea.match(/^-- @(\w+)\s*(.*)$/);
      if (m) {
        if (['titulo', 'clase', 'objetivo'].includes(m[1])) paso[m[1]] = m[2].trim();
        else if (['antes', 'durante', 'despues'].includes(m[1])) rotulo = m[1];
        else if (m[1] === 'espera') {
          const e = m[2].match(/^error\s+(\d+)/);
          if (!e) throw new Error(`Paso ${paso.id}: "@espera" debe decir "error <número>"`);
          espera = Number(e[1]);
        }
        continue;
      }
      if (!actual.length && (/^\s*--/.test(linea) || !linea.trim())) continue; // separadores y líneas en blanco
      actual.push(linea);
      if (/;\s*$/.test(linea)) {
        paso.sentencias.push({ sql: actual.join('\n').trim().replace(/;\s*$/, ''), rotulo, espera });
        actual = [];
        rotulo = null;
        espera = null;
      }
    }
    if (actual.length) throw new Error(`Paso ${paso.id}: la última sentencia no termina en punto y coma`);
    return paso;
  });
  if (!pasos.length) throw new Error(`No se encontró ningún paso en ${ruta}`);
  return pasos;
}

const esConsulta = (sql) => /^(SELECT|EXPLAIN|WITH|SHOW)\b/i.test(sql);

/**
 * Ejecuta los pasos con una conexión de administrador, en la base indicada.
 * @returns {{ base, fecha, servidor, pasos: [...], fallos: string[] }}
 */
async function ejecutarPasos(conexion, ruta, { base = 'pokedex', escribir = () => {} } = {}) {
  if (!/^[a-z][a-z0-9_]*$/.test(base)) throw new Error(`Nombre de base no válido: ${base}`);
  const pasos = leerPasos(ruta);
  await conexion.query(`USE ${base}`);
  const [[servidor]] = await conexion.query('SELECT VERSION() AS version, CURRENT_USER() AS usuario');
  const fallos = [];
  const resultado = { base, fecha: new Date().toISOString(), servidor, archivo: path.relative(RAIZ, ruta).replace(/\\/g, '/'), pasos: [] };

  for (const paso of pasos) {
    const registro = { ...paso, sentencias: [] };
    let bien = true;
    for (const s of paso.sentencias) {
      const r = { sql: s.sql, rotulo: s.rotulo, espera: s.espera };
      const inicio = Date.now();
      try {
        const [filas, campos] = await conexion.query(s.sql);
        r.ms = Date.now() - inicio;
        if (Array.isArray(filas) && campos) {
          r.columnas = campos.map((c) => c.name);
          r.filas = filas.map((f) => r.columnas.map((c) => f[c]));
        } else if (filas && typeof filas.affectedRows === 'number') {
          r.afectadas = filas.affectedRows;
        }
        if (s.espera) { r.problema = `MySQL ACEPTÓ la sentencia y debía rechazarla con el error ${s.espera}`; bien = false; }
      } catch (error) {
        r.ms = Date.now() - inicio;
        r.error = { numero: error.errno, estado: error.sqlState, mensaje: error.sqlMessage || error.message };
        if (s.espera !== error.errno) {
          r.problema = s.espera ? `falló con el error ${error.errno} y se esperaba el ${s.espera}` : `falló: ${r.error.mensaje}`;
          bien = false;
        }
      }
      registro.sentencias.push(r);
      if (r.problema && !s.espera) break; // un paso que falla de verdad no sigue
    }
    registro.correcto = bien;
    if (!bien) fallos.push(`${paso.id} ${paso.titulo}: ${registro.sentencias.filter((x) => x.problema).map((x) => x.problema).join('; ')}`);
    escribir(`     ${bien ? '✔' : '✖'} Paso ${paso.id}: ${paso.titulo}`);
    resultado.pasos.push(registro);
  }
  resultado.fallos = fallos;
  return resultado;
}

// ───────────────────────────── páginas HTML ─────────────────────────────
const escapar = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Fecha en la hora local del equipo, como la muestra MySQL: 2026-11-21 18:02:38 */
const fechaLocal = (d) => {
  const dos = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
};

function valor(v) {
  if (v === null || v === undefined) return '<span class="nulo">NULL</span>';
  if (v instanceof Date) return escapar(fechaLocal(v));
  // Fechas leídas de nuevo desde el JSON (texto ISO en UTC): se muestran en la hora local
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v)) return escapar(fechaLocal(new Date(v)));
  if (Buffer.isBuffer(v)) return escapar(v.toString('utf8'));
  return escapar(v);
}

const PALABRAS = /\b(SELECT|FROM|WHERE|JOIN|LEFT JOIN|ON|AND|OR|NOT|IN|IS|NULL|AS|ORDER BY|GROUP BY|HAVING|LIMIT|UPDATE|SET|DELETE|INSERT INTO|VALUES|CALL|ALTER TABLE|ADD COLUMN|ADD CONSTRAINT|ADD INDEX|DROP COLUMN|DROP CHECK|DROP INDEX|MODIFY COLUMN|CHECK|DEFAULT|START TRANSACTION|COMMIT|ROLLBACK|CREATE TABLE|DROP TABLE|EXPLAIN|COUNT|SUM|MAX|MIN|AVG|ROUND|COALESCE|CAST|DATETIME|VARCHAR|NOT NULL|LIKE|CURRENT_TIMESTAMP|COMMENT|DISTINCT|CASE|WHEN|THEN|ELSE|END|WITH|RECURSIVE|UNION ALL|INTERSECT|OVER|PARTITION BY|RANK|DESC|ASC|EXISTS|GROUP_CONCAT|SEPARATOR)\b/g;
function sqlResaltado(sql) {
  return escapar(sql)
    .replace(/(--[^\n]*)/g, '\u0001$1\u0002')
    .replace(PALABRAS, '<b>$1</b>')
    .replace(/\u0001([^\u0002]*)\u0002/g, (m, c) => `<i>${c.replace(/<\/?b>/g, '')}</i>`);
}

const ROTULO = { antes: 'Antes', durante: 'Durante la transacción', despues: 'Después' };

function tabla(columnas, filas, maximo = 40) {
  if (!filas.length) return '<p class="vacio">La consulta no devolvió filas.</p>';
  const cuerpo = filas.slice(0, maximo).map((f) => `<tr>${f.map((v) => `<td${typeof v === 'number' ? ' class="n"' : ''}>${valor(v)}</td>`).join('')}</tr>`).join('');
  const resto = filas.length > maximo ? `<p class="nota">… y ${filas.length - maximo} filas más (${filas.length} en total).</p>` : '';
  return `<div class="desplazable"><table><thead><tr>${columnas.map((c) => `<th>${escapar(c)}</th>`).join('')}</tr></thead><tbody>${cuerpo}</tbody></table></div>${resto}`;
}

function bloqueSentencia(s) {
  let clase = 'cambio';
  let etiqueta = 'Sentencia';
  if (s.rotulo) { clase = s.rotulo; etiqueta = ROTULO[s.rotulo]; }
  if (s.espera) { clase = 'alerta'; etiqueta = `Se espera el error ${s.espera}`; }
  let salida = '';
  if (s.error) {
    salida = `<p class="error"><strong>Error ${escapar(s.error.numero)} (${escapar(s.error.estado || '')})</strong> ${escapar(s.error.mensaje)}</p>`;
  } else if (s.columnas) {
    salida = tabla(s.columnas, s.filas);
  } else if (typeof s.afectadas === 'number') {
    salida = `<p class="ok">Ejecutada. ${s.afectadas} ${s.afectadas === 1 ? 'fila afectada' : 'filas afectadas'}.</p>`;
  } else {
    salida = '<p class="ok">Ejecutada.</p>';
  }
  if (s.problema) salida += `<p class="error"><strong>Problema:</strong> ${escapar(s.problema)}</p>`;
  return `<section class="sentencia ${clase}"><p class="rotulo">${escapar(etiqueta)}</p><pre class="sql">${sqlResaltado(s.sql)};</pre>${salida}</section>`;
}

function bloquePaso(p) {
  // Las asignaciones de variables (SET @…) son preparación: no se muestran, salvo que fallen
  const visibles = p.sentencias.filter((s) => !/^SET\s+@/i.test(s.sql) || s.error || s.problema);
  return `<article class="paso" id="paso-${escapar(p.id)}">
  <header><p class="clase">${escapar(p.clase)} · Paso ${escapar(p.id)}</p><h2>${escapar(p.titulo)}</h2><p class="objetivo">${escapar(p.objetivo)}</p></header>
  ${visibles.map(bloqueSentencia).join('\n')}
</article>`;
}

const ESTILO = `
@font-face { font-family: Inter; src: url(../public/fuentes/inter-400.woff) format('woff'); font-weight: 400; }
@font-face { font-family: Inter; src: url(../public/fuentes/inter-600.woff) format('woff'); font-weight: 600; }
@font-face { font-family: Inter; src: url(../public/fuentes/inter-700.woff) format('woff'); font-weight: 700; }
:root { --tinta:#1c2330; --suave:#5b6676; --borde:#d9dee6; --fondo:#ffffff; --panel:#f5f7fa; --rojo:#b3261e; --verde:#1d6b3a; --azul:#1f4f99; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--fondo); color: var(--tinta); font: 14px/1.45 Inter, "Segoe UI", Arial, sans-serif; }
main { max-width: 980px; margin: 0 auto; padding: 22px 24px 30px; }
.portada h1 { font-size: 22px; margin: 0 0 4px; }
.portada p { margin: 0 0 4px; color: var(--suave); }
.paso { border: 1px solid var(--borde); border-radius: 10px; padding: 16px 18px 6px; margin: 16px 0; }
.paso header { margin-bottom: 10px; }
.clase { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--azul); }
h2 { font-size: 18px; margin: 2px 0 6px; }
.objetivo { margin: 0; color: var(--suave); }
.sentencia { border-left: 4px solid var(--borde); padding: 2px 0 8px 12px; margin: 12px 0; }
.sentencia.antes { border-color: #8a97a8; } .sentencia.durante { border-color: #c98a00; } .sentencia.despues { border-color: var(--verde); }
.sentencia.cambio { border-color: var(--azul); } .sentencia.alerta { border-color: var(--rojo); }
.rotulo { margin: 0 0 4px; font-size: 11px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: var(--suave); }
pre.sql { margin: 0 0 8px; padding: 9px 11px; background: var(--panel); border-radius: 6px; font: 12.5px/1.5 Consolas, "Cascadia Mono", monospace; white-space: pre-wrap; }
pre.sql b { color: var(--azul); font-weight: 700; } pre.sql i { color: #6b7685; font-style: normal; }
.desplazable { overflow-x: auto; }
table { border-collapse: collapse; font-size: 12.5px; min-width: 40%; }
th, td { border: 1px solid var(--borde); padding: 4px 8px; text-align: left; vertical-align: top; }
th { background: var(--panel); font-weight: 600; }
td.n { text-align: right; font-variant-numeric: tabular-nums; }
.nulo { color: #8a97a8; font-style: italic; }
.ok { margin: 0; color: var(--verde); font-weight: 600; }
.error { margin: 4px 0 0; padding: 7px 10px; background: #fdecea; color: var(--rojo); border-radius: 6px; }
.vacio, .nota { margin: 4px 0 0; color: var(--suave); }
`;

function pagina(titulo, cuerpo, subtitulo = '') {
  return `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapar(titulo)}</title><style>${ESTILO}</style></head>
<body><main>
<div class="portada"><h1>${escapar(titulo)}</h1>${subtitulo ? `<p>${subtitulo}</p>` : ''}</div>
${cuerpo}
</main></body>
</html>`;
}

/** Escribe evidencias/<nombre>.json, evidencias/<nombre>.html y una página por paso en evidencias/<carpeta>/. */
function guardar(resultado, { nombre = '06_modificaciones', carpeta = '06', titulo = 'Modificaciones, ALTER y alertas de borrado' } = {}) {
  fs.mkdirSync(path.join(CARPETA, carpeta), { recursive: true });
  fs.writeFileSync(path.join(CARPETA, `${nombre}.json`), JSON.stringify(resultado, null, 1), 'utf8');
  const sub = `Ejecutado en MySQL ${escapar(resultado.servidor.version)} como ${escapar(resultado.servidor.usuario)}, base <code>${escapar(resultado.base)}</code>, el ${escapar(fechaLocal(new Date(resultado.fecha)).slice(0, 16))}. Script: <code>${escapar(resultado.archivo)}</code>.`;
  fs.writeFileSync(path.join(CARPETA, `${nombre}.html`), pagina(titulo, resultado.pasos.map(bloquePaso).join('\n'), sub), 'utf8');
  for (const p of resultado.pasos) {
    fs.writeFileSync(path.join(CARPETA, carpeta, `${p.id}.html`), pagina(`${titulo}`, bloquePaso(p), sub).replace(/url\(\.\.\/public/g, 'url(../../public'), 'utf8');
  }
}

module.exports = { leerPasos, ejecutarPasos, guardar, pagina, tabla, sqlResaltado, escapar, CARPETA };
