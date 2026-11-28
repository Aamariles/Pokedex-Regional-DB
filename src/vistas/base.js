'use strict';
/**
 * BASE DE LAS VISTAS
 * Las páginas se arman en el servidor como texto HTML. `html` es una plantilla que
 * escapa automáticamente todo valor insertado (evita inyección de HTML), y aquí
 * viven la estructura común del "dispositivo" y los componentes reutilizables.
 */

// ───────────────────────────── plantillas seguras ─────────────────────────────
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapar = (v) => String(v).replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** Texto HTML que ya es seguro y no debe volver a escaparse. */
class Html {
  constructor(texto) { this.texto = texto; }
  toString() { return this.texto; }
}
const crudo = (texto) => new Html(String(texto));

function aTexto(v) {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Html) return v.texto;
  if (Array.isArray(v)) return v.map(aTexto).join('');
  return escapar(v);
}

/** Plantilla etiquetada: html`<p>${valor}</p>` escapa `valor` salvo que sea otro html`…`. */
function html(partes, ...valores) {
  let salida = partes[0];
  for (let i = 0; i < valores.length; i++) salida += aTexto(valores[i]) + partes[i + 1];
  return new Html(salida);
}

// ───────────────────────────── utilidades ─────────────────────────────
/** Construye una URL con parámetros, omitiendo los vacíos. */
function enlace(ruta, parametros = {}, ancla = '') {
  const pares = [];
  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor === null || valor === undefined || valor === '' || valor === false) continue;
    if (Array.isArray(valor)) { if (valor.length) pares.push(`${clave}=${valor.join('-')}`); continue; }
    if (clave === 'pagina' && Number(valor) <= 1) continue;
    pares.push(`${encodeURIComponent(clave)}=${encodeURIComponent(valor)}`);
  }
  return ruta + (pares.length ? `?${pares.join('&')}` : '') + (ancla ? `#${ancla}` : '');
}

const numeroNacional = (n) => `#${String(n).padStart(4, '0')}`;
const numeroRegional = (n) => `#${String(n).padStart(3, '0')}`;
const miles = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const decimal = (n) => String(n).replace('.', ',');

/** Nombre completo de una forma: "Mega-Charizard X", "Vulpix (Forma de Alola)" o solo "Bulbasaur". */
function nombreCompleto(especie, forma, idCategoria) {
  if (idCategoria === 1 && forma === 'Forma base') return especie;
  if (forma.includes(especie)) return forma;
  return `${especie} (${forma})`;
}

// ───────────────────────────── iconos (trazos propios) ─────────────────────────────
const svg = (contenido) => crudo(`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${contenido}</svg>`);
const ICONO = {
  lista: svg('<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  formas: svg('<circle cx="9" cy="9" r="5"/><rect x="10" y="10" width="10" height="10" rx="2"/>'),
  ataques: svg('<path d="M13 2 5 13.5h6L10 22l9-12.5h-6.5z"/>'),
  regiones: svg('<path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>'),
  consultas: svg('<ellipse cx="12" cy="5.5" rx="7" ry="3"/><path d="M5 5.5v13c0 1.7 3.1 3 7 3s7-1.3 7-3v-13"/><path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>'),
  buscar: svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
  voz: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>'),
  izquierda: svg('<path d="m14.5 5-7 7 7 7"/>'),
  derecha: svg('<path d="m9.5 5 7 7-7 7"/>'),
  filtro: svg('<path d="M4 6h16M7 12h10M10 18h4"/>'),
  cerrar: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
  destello: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.5 6.5l2.5 2.5M15 15l2.5 2.5M17.5 6.5 15 9M9 15l-2.5 2.5"/>'),
  tipos: svg('<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M12 12 20 7.5M12 12v9M12 12 4 7.5"/>'),
  mas: svg('<path d="M12 5v14M5 12h14"/>'),
  editar: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
  borrar: svg('<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/><path d="M10 11v5M14 11v5"/>'),
  historial: svg('<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>'),
  alerta: svg('<path d="M12 3 2.5 20h19z"/><path d="M12 9.5v5M12 17.5v.5"/>'),
};

// ───────────────────────────── componentes ─────────────────────────────
const chipTipo = (id, nombre) => (id ? html`<span class="tipo tipo-${id}">${nombre}</span>` : '');
const chipsTipos = (fila) => html`<span class="tipos">${chipTipo(fila.id_tipo_1, fila.tipo_1)}${chipTipo(fila.id_tipo_2, fila.tipo_2)}</span>`;

/** Imagen de una forma. Si el archivo aún no se ha descargado, el navegador muestra el marcador. */
function ilustracion(ruta, alt, { lado = 96, inmediata = false, clase = '' } = {}) {
  const src = ruta ? `/${ruta}` : '/img/sin-imagen.svg';
  return html`<img class="ilustracion ${clase}" src="${src}" alt="${alt}" width="${lado}" height="${lado}" ${crudo(inmediata ? 'fetchpriority="high"' : 'loading="lazy"')} decoding="async">`;
}

/** Controles de página con forma de cruceta: anterior · "Página 2 de 35" · siguiente. */
function paginacion({ pagina, total, porPagina, url }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const boton = (destino, icono, texto, rel) => (destino >= 1 && destino <= paginas && destino !== pagina
    ? html`<a class="tecla tecla-flecha" href="${url(destino)}" rel="${rel}" aria-label="${texto}">${icono}</a>`
    : html`<span class="tecla tecla-flecha tecla-inactiva" aria-hidden="true">${icono}</span>`);
  return html`
    <nav class="paginacion" aria-label="Páginas">
      ${boton(pagina - 1, ICONO.izquierda, 'Página anterior', 'prev')}
      <p class="paginacion-estado">Página <strong>${pagina}</strong> de ${paginas}</p>
      ${boton(pagina + 1, ICONO.derecha, 'Página siguiente', 'next')}
    </nav>`;
}

/**
 * Teclado de los 18 tipos. Cada tecla es un enlace que activa o desactiva ese tipo.
 * @param {number} maximo  cuántos tipos se pueden combinar (2 en la Pokédex, 1 en ataques)
 */
function tecladoTipos(tipos, seleccionados, urlConTipos, maximo = 2) {
  return html`
    <div class="teclado teclado-tipos" role="group" aria-label="Filtrar por tipo">
      ${tipos.map((t) => {
        const activo = seleccionados.includes(t.id_tipo);
        let nuevos;
        if (activo) nuevos = seleccionados.filter((x) => x !== t.id_tipo);
        else nuevos = [...seleccionados, t.id_tipo].slice(-maximo);
        return html`<a class="tecla tecla-tipo tipo-${t.id_tipo}${activo ? ' activa' : ''}" href="${urlConTipos(nuevos)}" aria-pressed="${activo ? 'true' : 'false'}"><i aria-hidden="true"></i>${t.nombre}</a>`;
      })}
    </div>`;
}

/** Lista desplegable; `opciones` es [{valor, texto}] o grupos [{grupo, opciones}]. */
function selector(nombre, etiqueta, opciones, actual) {
  const opcion = (o) => html`<option value="${o.valor}" ${crudo(String(o.valor) === String(actual || '') ? 'selected' : '')}>${o.texto}</option>`;
  return html`
    <label class="campo">
      <span>${etiqueta}</span>
      <select name="${nombre}">
        ${opciones.map((o) => (o.grupo ? html`<optgroup label="${o.grupo}">${o.opciones.map(opcion)}</optgroup>` : opcion(o)))}
      </select>
    </label>`;
}

const ocultos = (valores) => Object.entries(valores)
  .filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))
  .map(([k, v]) => html`<input type="hidden" name="${k}" value="${Array.isArray(v) ? v.join('-') : v}">`);

// ───────────────────────────── estructura del dispositivo ─────────────────────────────
const SECCIONES = [
  { clave: 'pokedex', ruta: '/', texto: 'Pokédex', icono: ICONO.lista },
  { clave: 'formas', ruta: '/formas', texto: 'Formas', icono: ICONO.formas },
  { clave: 'ataques', ruta: '/ataques', texto: 'Ataques', icono: ICONO.ataques },
  { clave: 'tipos', ruta: '/tipos', texto: 'Tipos', icono: ICONO.tipos },
  { clave: 'regiones', ruta: '/regiones', texto: 'Regiones', icono: ICONO.regiones },
  { clave: 'consultas', ruta: '/consultas', texto: 'Consultas', icono: ICONO.consultas },
];

/**
 * Página completa: la carcasa del dispositivo con su cabecera, el contenido y la barra de secciones.
 * @param {object} o { titulo, seccion, contenido, totalEspecies, faltaMultimedia, clase, institucion }
 */
function pagina(o) {
  const institucion = o.institucion || { nombre: '', logo: null };
  return html`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#c9302c">
<title>${o.titulo} | Pokédex Nacional</title>
<link rel="preload" href="/fuentes/inter-400.woff" as="font" type="font/woff" crossorigin>
<link rel="preload" href="/fuentes/pixel.woff" as="font" type="font/woff" crossorigin>
<link rel="stylesheet" href="/css/pokedex.css">
<link rel="icon" href="/img/icono.svg" type="image/svg+xml">
</head>
<body>
<a class="saltar" href="#contenido">Saltar al contenido</a>
<div class="dispositivo">
  <header class="tapa${institucion.logo ? ' con-logo' : ''}">
    <a class="marca" href="/">
      <span class="visor-estado" aria-hidden="true"><i></i></span>
      <span class="marca-nombre">Pokédex Nacional</span>
    </a>
    <div class="tapa-derecha">
      ${institucion.logo ? html`<a class="placa" href="/acerca" aria-label="${institucion.nombre}: acerca del proyecto"><img src="${institucion.logo}" alt="${institucion.nombre}"></a>` : ''}
      <a class="tapa-enlace" href="/acerca"${crudo(o.seccion === 'acerca' ? ' aria-current="page"' : '')}>${o.totalEspecies ? `${miles(o.totalEspecies)} especies` : 'Acerca'}</a>
    </div>
  </header>
  ${o.faltaMultimedia ? html`<p class="aviso" role="status">Aún no se han descargado las imágenes ni las voces. Ejecuta <strong>descargar-multimedia.bat</strong> en la carpeta del proyecto.</p>` : ''}
  <main id="contenido" class="cuerpo ${o.clase || ''}">
    ${o.contenido}
  </main>
  <nav class="modos" aria-label="Secciones">
    ${SECCIONES.map((s) => html`<a class="modo" href="${s.ruta}"${crudo(s.clave === o.seccion ? ' aria-current="page"' : '')}>${s.icono}<span>${s.texto}</span></a>`)}
  </nav>
</div>
<script src="/js/pokedex.js" defer></script>
</body>
</html>`.toString();
}

module.exports = {
  html, crudo, escapar, enlace, numeroNacional, numeroRegional, miles, decimal, nombreCompleto,
  ICONO, chipTipo, chipsTipos, ilustracion, paginacion, tecladoTipos, selector, ocultos, pagina,
};
