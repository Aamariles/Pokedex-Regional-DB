'use strict';
/**
 * PASO 3 DE LA CARGA — Descarga las imágenes y las voces a public/media.
 *
 *   node etl/3_descargar_multimedia.js          (o doble clic en descargar-multimedia.bat)
 *
 * Lee datos/generado/multimedia.json (lo crea el paso 1) y baja cada archivo desde los
 * repositorios públicos de GitHub. Son archivos estáticos (PNG y OGG): no se usa ninguna API.
 * Se puede interrumpir y volver a ejecutar: los archivos que ya están no se bajan de nuevo.
 */
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const DESTINO = path.join(RAIZ, 'public');
const EN_PARALELO = 8;
const INTENTOS = 4;

// Servidores de archivos estáticos, en orden de preferencia
const SERVIDORES = [
  (repo, commit, ruta) => `https://raw.githubusercontent.com/${repo}/${commit}/${ruta}`,
  (repo, commit, ruta) => `https://cdn.jsdelivr.net/gh/${repo}@${commit}/${ruta}`,
];

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function bajar(url) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 45000);
  try {
    const respuesta = await fetch(url, { signal: control.signal, headers: { 'User-Agent': 'pokedex-proyecto-universitario' } });
    if (!respuesta.ok) { const e = new Error(`HTTP ${respuesta.status}`); e.estado = respuesta.status; throw e; }
    return Buffer.from(await respuesta.arrayBuffer());
  } finally {
    clearTimeout(reloj);
  }
}

async function descargarArchivo(repos, [repositorio, origen, destino]) {
  const final = path.join(DESTINO, destino);
  if (fs.existsSync(final) && fs.statSync(final).size > 0) return { estado: 'existia', bytes: 0 };
  const { repo, commit } = repos[repositorio];
  let ultimoError = null;
  for (let intento = 0; intento < INTENTOS; intento++) {
    const url = SERVIDORES[intento % SERVIDORES.length](repo, commit, origen);
    try {
      const datos = await bajar(url);
      if (datos.length === 0) throw new Error('archivo vacío');
      fs.mkdirSync(path.dirname(final), { recursive: true });
      fs.writeFileSync(`${final}.parcial`, datos);
      fs.renameSync(`${final}.parcial`, final);
      return { estado: 'bajado', bytes: datos.length };
    } catch (error) {
      ultimoError = error;
      // 429 = el servidor pide ir más despacio; 5xx = fallo temporal
      await esperar(error.estado === 429 ? 8000 * (intento + 1) : 700 * (intento + 1));
    }
  }
  return { estado: 'fallo', bytes: 0, error: ultimoError ? ultimoError.message : 'desconocido' };
}

/**
 * Cuenta, sin descargar nada, cuántos archivos de la lista faltan en public/.
 * Devuelve { total, faltan } o null si aún no existe la lista (falta ejecutar el paso 1).
 */
function contarPendientes() {
  const ruta = path.join(RAIZ, 'datos', 'generado', 'multimedia.json');
  if (!fs.existsSync(ruta)) return null;
  const { archivos } = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  let faltan = 0;
  for (const archivo of archivos) {
    try {
      if (fs.statSync(path.join(DESTINO, archivo[2])).size === 0) faltan++;
    } catch (e) {
      faltan++;
    }
  }
  return { total: archivos.length, faltan };
}

async function descargarMultimedia(escribir = console.log) {
  if (typeof fetch !== 'function') throw new Error('Se necesita Node.js 18 o superior (este no trae fetch).');
  const ruta = path.join(RAIZ, 'datos', 'generado', 'multimedia.json');
  if (!fs.existsSync(ruta)) throw new Error('Falta datos/generado/multimedia.json. Ejecuta antes: node etl/1_generar_datos.js');
  const { repositorios, archivos } = JSON.parse(fs.readFileSync(ruta, 'utf8'));

  const total = archivos.length;
  const cuenta = { bajado: 0, existia: 0, fallo: 0 };
  const fallidos = [];
  let bytes = 0;
  let siguiente = 0;
  const inicio = Date.now();
  escribir(`   ${total} archivos (imágenes normal y variocolor de cada forma, y voces de cada pokémon)`);

  const pintar = () => {
    if (!process.stdout.isTTY) return;
    const hechos = cuenta.bajado + cuenta.existia + cuenta.fallo;
    const ancho = 28;
    const llenos = Math.round((hechos / total) * ancho);
    process.stdout.write(`\r   [${'#'.repeat(llenos)}${'.'.repeat(ancho - llenos)}] ${hechos}/${total}  ${(bytes / 1048576).toFixed(0)} MB${cuenta.fallo ? `  (${cuenta.fallo} con error)` : ''}   `);
  };

  async function trabajador() {
    while (siguiente < total) {
      const archivo = archivos[siguiente++];
      const r = await descargarArchivo(repositorios, archivo);
      cuenta[r.estado]++;
      bytes += r.bytes;
      if (r.estado === 'fallo') fallidos.push(`${archivo[2]}\t${r.error}`);
      pintar();
    }
  }
  await Promise.all(Array.from({ length: EN_PARALELO }, trabajador));
  if (process.stdout.isTTY) process.stdout.write('\n');

  const lista = path.join(RAIZ, 'datos', 'generado', 'multimedia_fallidos.txt');
  if (fallidos.length) fs.writeFileSync(lista, fallidos.join('\n'), 'utf8'); else if (fs.existsSync(lista)) fs.unlinkSync(lista);
  const segundos = ((Date.now() - inicio) / 1000).toFixed(0);
  escribir(`   ✔ Descargados: ${cuenta.bajado}   Ya estaban: ${cuenta.existia}   Con error: ${cuenta.fallo}   (${(bytes / 1048576).toFixed(0)} MB en ${segundos} s)`);
  if (fallidos.length) escribir(`   ⚠ Vuelve a ejecutar este paso para reintentar los ${fallidos.length} que fallaron (lista en datos/generado/multimedia_fallidos.txt).`);
  return cuenta;
}

if (require.main === module) {
  console.log('\n  Descarga de imágenes y voces\n');
  descargarMultimedia().then((c) => { process.exitCode = c.fallo > 0 ? 2 : 0; }).catch((e) => { console.error(`\n✖ ${e.message}`); process.exit(1); });
}

module.exports = { descargarMultimedia, contarPendientes };
