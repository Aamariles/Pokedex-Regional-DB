'use strict';
/**
 * PÁGINAS
 * Cada función recibe los datos ya consultados y devuelve el HTML del contenido.
 * Todas siguen la misma composición del dispositivo: un panel con la pantalla
 * principal (panel-a) y otro con teclado o datos (panel-b), unidos por la bisagra.
 */
const {
  html, crudo, enlace, numeroNacional, numeroRegional, miles, decimal, nombreCompleto,
  ICONO, chipTipo, chipsTipos, ilustracion, paginacion, tecladoTipos, selector, ocultos,
} = require('./base');
const { dialogoEliminacion } = require('./formularios');

const bisagra = html`<div class="bisagra" aria-hidden="true"></div>`;
const plural = (n, uno, varios) => `${miles(n)} ${n === 1 ? uno : varios}`;
/** Enlace a una consulta de sql/04_consultas.sql: muestra qué SQL hay detrás de cada parte de la página. */
const verConsulta = (id, texto = `Consulta ${id}`) => html`<a class="ver-sql" href="/consultas/${id}#resultado" title="Ver el SQL de esta parte">${ICONO.consultas}${texto}</a>`;

/** Fila de un pokémon en una lista (la usan la Pokédex, las formas y los ataques). */
function filaPokemon({ href, numero, imagen, nombre, detalle, tipos, japones }) {
  return html`
    <li><a class="fila" href="${href}">
      <span class="fila-num">${numero}</span>
      ${ilustracion(imagen, '', { lado: 64 })}
      <span class="fila-texto">
        <span class="fila-nombre">${nombre}</span>
        ${detalle ? html`<span class="fila-detalle">${detalle}</span>` : ''}
        ${japones ? html`<span class="fila-japones" lang="ja">${japones}</span>` : ''}
      </span>
      ${tipos}
    </a></li>`;
}

const vacio = (mensaje, href, accion) => html`
  <div class="vacio">
    <p>${mensaje}</p>
    ${href ? html`<a class="tecla" href="${href}">${accion}</a>` : ''}
  </div>`;

const filtrosActivos = (lista) => (lista.length ? html`
  <ul class="activos" aria-label="Filtros activos">
    ${lista.map((a) => html`<li><a href="${a.url}" aria-label="Quitar filtro ${a.texto}">${a.texto}${ICONO.cerrar}</a></li>`)}
  </ul>` : '');

/** Mensaje después de crear, editar o eliminar. */
function avisoAccion(aviso) {
  if (!aviso) return '';
  if (aviso.clase === 'eliminado') {
    return html`<p class="aviso aviso-exito" role="status">${ICONO.borrar}<span>Se eliminó <strong>${aviso.nombre}</strong>${aviso.numero ? ` (${numeroNacional(aviso.numero)})` : ''} con todo lo que dependía de él. El borrado quedó registrado en la <a href="/auditoria">auditoría</a>.</span></p>`;
  }
  const verbo = aviso.clase === 'creado' ? 'Se creó' : 'Se guardaron los cambios de';
  return html`<p class="aviso aviso-exito" role="status">${ICONO.destello}<span>${verbo} <strong>${aviso.nombre}</strong>. El cambio quedó registrado en la <a href="/auditoria">auditoría</a>.</span></p>`;
}

// ═════════════════════════════ POKÉDEX (lista) ═════════════════════════════
/** Los filtros de la lista como parámetros de la dirección. */
function parametrosListado(f) {
  return {
    q: f.q, tipos: f.tipos, regiones: f.regiones, modo: f.regiones && f.regiones.length > 1 ? f.modo : '',
    region: f.region, pokedex: f.pokedex, genero: f.genero, ataque: f.ataque, evolucion: f.evolucion,
    mas_ataques: f.masAtaques ? 1 : '', clase: f.clase, orden: f.orden, pagina: f.pagina,
  };
}

const EVOLUCION = { puede: 'Puede evolucionar', final: 'No evoluciona', sin: 'Sin familia evolutiva' };

function inicio({ f, datos, cat, aviso }) {
  const actuales = parametrosListado(f);
  const url = (cambios = {}) => enlace('/', { ...actuales, pagina: 1, ...cambios });
  const nombreTipo = (id) => (cat.tipos.find((t) => t.id_tipo === id) || {}).nombre;
  const nombreRegion = (id) => (cat.regiones.find((r) => r.id_region === id) || {}).nombre;
  const region = cat.regiones.find((r) => r.id_region === f.region);
  const pokedex = cat.pokedexes.find((p) => p.id_pokedex === f.pokedex);
  const genero = cat.generos.find((g) => g.id_genero === f.genero);
  const ataque = cat.ataques.find((a) => a.id_ataque === f.ataque);

  const activos = [];
  if (f.q) activos.push({ texto: `“${f.q}”`, url: url({ q: '' }) });
  for (const t of f.tipos) activos.push({ texto: nombreTipo(t), url: url({ tipos: f.tipos.filter((x) => x !== t) }) });
  if (f.regiones.length) activos.push({ texto: `Aparece en ${f.regiones.map(nombreRegion).join(f.modo === 'todas' && f.regiones.length > 1 ? ' y ' : ' o ')}`, url: url({ regiones: [], modo: '' }) });
  if (region) activos.push({ texto: `Origen: ${region.nombre}`, url: url({ region: '' }) });
  if (pokedex) activos.push({ texto: `Pokédex ${pokedex.nombre}`, url: url({ pokedex: '', orden: f.orden === 'regional' ? '' : f.orden }) });
  if (genero) activos.push({ texto: genero.nombre, url: url({ genero: '' }) });
  if (ataque) activos.push({ texto: `Aprende ${ataque.nombre}`, url: url({ ataque: '' }) });
  if (f.evolucion) activos.push({ texto: EVOLUCION[f.evolucion], url: url({ evolucion: '' }) });
  if (f.masAtaques) activos.push({ texto: 'Más ataques que el promedio', url: url({ mas_ataques: '', orden: f.orden === 'ataques' ? '' : f.orden }) });
  if (f.clase) activos.push({ texto: f.clase === 'legendario' ? 'Legendarios' : 'Míticos', url: url({ clase: '' }) });

  // Qué consultas de la sección 7 está usando esta lista
  const usadas = ['01'];
  if (f.regiones.length) usadas.push(f.modo === 'todas' && f.regiones.length > 1 ? '10' : '02');
  if (f.genero) usadas.push('04');
  if (f.masAtaques) usadas.push('06');
  if (f.evolucion) usadas.push('07');

  const opcionesOrden = [
    { valor: '', texto: pokedex ? 'Número regional' : 'Número nacional' },
    ...(pokedex ? [{ valor: 'numero', texto: 'Número nacional' }] : []),
    { valor: 'nombre', texto: 'Nombre' },
    { valor: 'total', texto: 'Estadísticas totales' },
    ...(f.masAtaques ? [{ valor: 'ataques', texto: 'Cantidad de ataques' }] : []),
  ];

  const contenido = html`
    <section class="panel panel-b" aria-label="Búsqueda y filtros">
      <form class="buscador" action="/" method="get" role="search">
        ${ocultos({ ...actuales, q: '', pagina: '' })}
        <label class="oculto" for="q">Buscar por nombre o número</label>
        <input id="q" name="q" type="search" value="${f.q}" placeholder="Nombre o número" autocomplete="off" enterkeyhint="search">
        <button class="tecla tecla-accion" type="submit" aria-label="Buscar">${ICONO.buscar}</button>
      </form>
      <a class="tecla tecla-nuevo" href="/pokemon/nuevo">${ICONO.mas}Nuevo Pokémon</a>
      <button class="tecla filtros-boton" type="button" aria-expanded="false" aria-controls="filtros">${ICONO.filtro}<span>Filtros</span>${activos.length ? html`<b>${activos.length}</b>` : ''}</button>
      <div class="filtros" id="filtros">
        <h2 class="rotulo">Tipo <small>puedes combinar dos</small></h2>
        ${tecladoTipos(cat.tipos, f.tipos, (tipos) => url({ tipos }))}
        <form class="selectores" action="/" method="get" data-autoenviar>
          ${ocultos({ q: f.q, tipos: f.tipos })}
          <fieldset class="regiones-filtro">
            <legend>Regiones donde aparece <small>marca una o varias</small></legend>
            <div class="regiones-opciones">
              ${cat.regiones.map((r) => html`<label class="ficha-opcion"><input type="checkbox" name="regiones" value="${r.id_region}"${crudo(f.regiones.includes(r.id_region) ? ' checked' : '')} data-no-autoenviar> ${r.nombre}</label>`)}
            </div>
            <div class="modo-regiones">
              <label><input type="radio" name="modo" value=""${crudo(f.modo !== 'todas' ? ' checked' : '')} data-no-autoenviar> En cualquiera</label>
              <label><input type="radio" name="modo" value="todas"${crudo(f.modo === 'todas' ? ' checked' : '')} data-no-autoenviar> En todas a la vez</label>
            </div>
          </fieldset>
          ${selector('genero', 'Género', [{ valor: '', texto: 'Todos' }, ...cat.generos.map((g) => ({ valor: g.id_genero, texto: g.nombre }))], f.genero)}
          ${selector('evolucion', 'Evolución', [{ valor: '', texto: 'Todas' }, { valor: 'puede', texto: 'Puede evolucionar' }, { valor: 'final', texto: 'No evoluciona' }, { valor: 'sin', texto: 'Sin familia evolutiva' }], f.evolucion)}
          <label class="campo campo-ancho">
            <span>Aprende el ataque</span>
            <input name="ataque_nombre" list="lista-ataques" value="${ataque ? ataque.nombre : f.ataqueNoEncontrado || ''}" placeholder="Escribe un ataque: Surf, Lanzallamas…" autocomplete="off" data-no-autoenviar>
            ${f.ataqueNoEncontrado ? html`<small class="error-campo">No hay ningún ataque llamado “${f.ataqueNoEncontrado}”.</small>` : ''}
          </label>
          <datalist id="lista-ataques">${cat.ataques.map((a) => html`<option value="${a.nombre}"></option>`)}</datalist>
          ${selector('region', 'Región de origen', [{ valor: '', texto: 'Todas' }, ...cat.regiones.map((r) => ({ valor: r.id_region, texto: r.nombre }))], f.region)}
          ${selector('pokedex', 'Pokédex regional', [{ valor: '', texto: 'Nacional (todas)' },
            ...cat.regiones.map((r) => ({ grupo: r.nombre, opciones: cat.pokedexes.filter((p) => p.id_region === r.id_region).map((p) => ({ valor: p.id_pokedex, texto: p.nombre })) }))], f.pokedex)}
          ${selector('clase', 'Clase', [{ valor: '', texto: 'Todas' }, { valor: 'legendario', texto: 'Legendarios' }, { valor: 'mitico', texto: 'Míticos' }], f.clase)}
          ${selector('orden', 'Ordenar por', opcionesOrden, f.orden)}
          <label class="ficha-opcion campo-ancho"><input type="checkbox" name="mas_ataques" value="1"${crudo(f.masAtaques ? ' checked' : '')}> Solo los que aprenden más ataques que el promedio</label>
          <div class="selectores-botones">
            <button class="tecla tecla-accion" type="submit">Aplicar</button>
            <a class="tecla" href="/">Quitar filtros</a>
          </div>
        </form>
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-a" aria-label="Resultados">
      ${avisoAccion(aviso)}
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h1 class="titulo-pantalla">${pokedex ? `Pokédex de ${pokedex.nombre}` : 'Pokédex Nacional'}</h1>
          <p class="conteo">${plural(datos.total, 'especie', 'especies')}</p>
        </div>
        ${filtrosActivos(activos)}
        <p class="consultas-usadas">SQL de esta lista: ${usadas.map((id) => verConsulta(id))}</p>
        ${datos.filas.length ? html`
        <ol class="lista">
          ${datos.filas.map((p) => filaPokemon({
            href: `/pokemon/${p.numero_nacional}`,
            numero: pokedex ? numeroRegional(p.numero_regional) : numeroNacional(p.numero_nacional),
            imagen: p.imagen,
            nombre: p.nombre,
            detalle: [
              pokedex ? `Nacional ${numeroNacional(p.numero_nacional)}` : '',
              p.aparece_en ? `Aparece en ${p.aparece_en}` : '',
              f.masAtaques ? `${miles(p.ataques)} ataques` : '',
              f.genero ? p.genero : '',
              f.orden === 'total' ? `Total ${p.total_base}` : '',
            ].filter(Boolean).join(' · '),
            japones: pokedex || f.orden === 'total' || p.aparece_en || f.masAtaques ? '' : p.nombre_japones,
            tipos: chipsTipos(p),
          }))}
        </ol>` : vacio('Ninguna especie coincide con esa búsqueda. Quita algún filtro para ver más resultados.', '/', 'Ver toda la Pokédex')}
      </div>
      <div class="mandos">
        ${paginacion({ pagina: f.pagina, total: datos.total, porPagina: datos.porPagina, url: (p) => enlace('/', { ...actuales, pagina: p }) })}
      </div>
    </section>`;
  return { titulo: pokedex ? `Pokédex de ${pokedex.nombre}` : 'Pokédex', seccion: 'pokedex', clase: 'vista-lista', contenido };
}

// ═════════════════════════════ FICHA DE UN POKÉMON ═════════════════════════════
const ESTADISTICAS = [
  ['ps_base', 'PS'], ['ataque_base', 'Ataque'], ['defensa_base', 'Defensa'],
  ['ataque_especial_base', 'At. especial'], ['defensa_especial_base', 'Def. especial'], ['velocidad_base', 'Velocidad'],
];

function tablaAtaques(ataques) {
  return html`
    <table class="tabla tabla-ataques">
      <thead><tr><th scope="col">Ataque</th><th scope="col">Tipo</th><th scope="col">Categoría</th><th scope="col" class="n">Poder</th><th scope="col" class="n">Precisión</th><th scope="col" class="n">PP</th></tr></thead>
      <tbody>
        ${ataques.map((a) => html`<tr>
          <th scope="row"><a href="/ataques/${a.id_ataque}">${a.nombre}</a></th>
          <td>${chipTipo(a.id_tipo, a.tipo)}</td>
          <td>${a.categoria}</td>
          <td class="n">${a.potencia === null ? '—' : a.potencia}</td>
          <td class="n">${a.precision_pct === null ? '—' : `${a.precision_pct}%`}</td>
          <td class="n">${a.pp}</td>
        </tr>`)}
      </tbody>
    </table>`;
}

/** La cadena evolutiva: una columna por etapa, con el método debajo de cada evolución. */
function cadena(evolucion, actual) {
  const etapas = [];
  for (const e of evolucion) (etapas[e.etapa - 1] = etapas[e.etapa - 1] || []).push(e);
  return html`
    <ol class="cadena">
      ${etapas.map((grupo, i) => html`
        <li class="etapa">
          <p class="etapa-titulo">${i === 0 ? 'Etapa básica' : `Etapa ${i + 1}`}</p>
          <ul>
            ${grupo.map((e) => html`<li><a class="tarjeta${e.numero_nacional === actual ? ' activa' : ''}" href="/pokemon/${e.numero_nacional}#evolucion">
              ${ilustracion(e.imagen, e.nombre, { lado: 96 })}
              <span class="tarjeta-nombre">${numeroNacional(e.numero_nacional)} ${e.nombre}</span>
              ${chipsTipos(e)}
              ${e.como_evoluciona ? html`<span class="tarjeta-detalle">De ${e.evoluciona_de}: ${e.como_evoluciona}</span>` : ''}
            </a></li>`)}
          </ul>
        </li>`)}
    </ol>`;
}

function ficha({ d, aviso }) {
  const { especie: e, forma: fo, formas, voces, numeros, ataques, habilidades, evolucion, borrado, anterior, siguiente } = d;
  const esBase = fo.id_forma === e.id_forma;
  const nombre = nombreCompleto(e.nombre, fo.nombre_forma, fo.id_categoria_forma);
  const urlForma = (x) => enlace(`/pokemon/${e.numero_nacional}`, { forma: x.id_forma === e.id_forma ? '' : x.id_forma });
  const etiquetaForma = (x) => (x.nombre_forma === 'Forma base' ? 'Base' : x.nombre_forma);
  const total = fo.total_base;

  // Números regionales agrupados por región
  const porRegion = [];
  for (const n of numeros) {
    let grupo = porRegion.find((g) => g.id_region === n.id_region);
    if (!grupo) { grupo = { id_region: n.id_region, region: n.region, lista: [] }; porRegion.push(grupo); }
    grupo.lista.push(n);
  }

  const contenido = html`
    <section class="panel panel-a" aria-label="Visor">
      ${avisoAccion(aviso)}
      <div class="pantalla pantalla-visor">
        <div class="visor-cabecera">
          <p class="visor-num">${numeroNacional(e.numero_nacional)}</p>
          <div class="visor-titulos">
            <h1>${e.nombre}</h1>
            ${esBase && fo.nombre_forma === 'Forma base' ? '' : html`<p class="visor-forma">${etiquetaForma(fo)}</p>`}
          </div>
          ${e.nombre_japones ? html`<p class="visor-japones"><span lang="ja">${e.nombre_japones}</span><span>${e.nombre_romaji}</span></p>` : ''}
        </div>
        <div class="escenario tipo-${fo.id_tipo_1}" id="escenario"
             data-normal="${fo.imagen ? `/${fo.imagen}` : ''}" data-variocolor="${fo.imagen_variocolor ? `/${fo.imagen_variocolor}` : ''}">
          ${ilustracion(fo.imagen, nombre, { lado: 475, inmediata: true, clase: 'ilustracion-grande' })}
          <span class="barrido" aria-hidden="true"></span>
          <p class="escenario-estado" id="estado-color" aria-live="polite">${fo.imagen ? 'Color normal' : 'Sin imagen registrada'}</p>
        </div>
        <div class="visor-pie">
          ${chipsTipos(fo)}
          <span class="sello">${fo.categoria_forma}</span>
        </div>
      </div>
      <div class="mandos mandos-visor">
        ${anterior
          ? html`<a class="tecla tecla-flecha" id="ir-anterior" href="/pokemon/${anterior.numero_nacional}" rel="prev" aria-label="Anterior: ${anterior.nombre}">${ICONO.izquierda}</a>`
          : html`<span class="tecla tecla-flecha tecla-inactiva" aria-hidden="true">${ICONO.izquierda}</span>`}
        <div class="mandos-centro">
          ${voces.length ? voces.map((v) => html`
            <button class="boton-voz" type="button" data-voz="/${v.ruta}" aria-label="${v.es_clasica ? 'Reproducir la voz clásica' : 'Reproducir la voz'}">
              ${ICONO.voz}<span>${v.es_clasica ? 'Clásica' : 'Voz'}</span>
            </button>`) : html`<span class="sin-voz">Sin voz registrada</span>`}
          <button class="interruptor" type="button" role="switch" aria-checked="false" id="interruptor-color" ${crudo(fo.imagen_variocolor ? '' : 'disabled')}>
            <span class="interruptor-pista" aria-hidden="true"><i></i></span>
            <span>Variocolor</span>
          </button>
        </div>
        ${siguiente
          ? html`<a class="tecla tecla-flecha" id="ir-siguiente" href="/pokemon/${siguiente.numero_nacional}" rel="next" aria-label="Siguiente: ${siguiente.nombre}">${ICONO.derecha}</a>`
          : html`<span class="tecla tecla-flecha tecla-inactiva" aria-hidden="true">${ICONO.derecha}</span>`}
      </div>
      ${formas.length > 1 ? html`
      <nav class="tira-formas" aria-label="Formas de ${e.nombre}">
        ${formas.map((x) => html`<a class="tecla tecla-forma conserva-pestana${x.id_forma === fo.id_forma ? ' activa' : ''}" href="${urlForma(x)}"${crudo(x.id_forma === fo.id_forma ? ' aria-current="true"' : '')}>${etiquetaForma(x)}</a>`)}
      </nav>` : ''}
      <div class="acciones-ficha">
        <a class="tecla" href="/pokemon/${e.numero_nacional}/editar">${ICONO.editar}Editar</a>
        <a class="tecla tecla-peligro" href="/pokemon/${e.numero_nacional}/eliminar" data-abrir-dialogo="dialogo-eliminar">${ICONO.borrar}Eliminar</a>
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-b" aria-label="Información">
      <nav class="teclado teclado-pestanas" aria-label="Apartados">
        <a class="tecla" href="#datos" data-pestana="datos">Datos</a>
        <a class="tecla" href="#estadisticas" data-pestana="estadisticas">Estadísticas</a>
        <a class="tecla" href="#ataques" data-pestana="ataques">Ataques <b>${ataques.length}</b></a>
        <a class="tecla" href="#evolucion" data-pestana="evolucion">Evolución <b>${evolucion.length}</b></a>
        <a class="tecla" href="#regiones" data-pestana="regiones">Regiones <b>${numeros.length}</b></a>
        <a class="tecla" href="#formas" data-pestana="formas">Formas <b>${formas.length}</b></a>
      </nav>
      <div class="pantalla pantalla-datos">
        <section class="pestana" id="datos">
          <h2>Datos</h2>
          <p class="descripcion">${e.descripcion}</p>
          <dl class="datos">
            <div><dt>Categoría</dt><dd>${e.categoria}</dd></div>
            <div><dt>Género</dt><dd><a href="${enlace('/', { genero: e.id_genero })}">${e.genero}</a></dd></div>
            <div><dt>Altura</dt><dd>${decimal(fo.altura_m)} m</dd></div>
            <div><dt>Peso</dt><dd>${fo.peso_kg === null ? 'Desconocido' : `${decimal(fo.peso_kg)} kg`}</dd></div>
            <div><dt>Región de origen</dt><dd><a href="${enlace('/', { region: e.id_region })}">${e.region}</a></dd></div>
            <div><dt>Generación</dt><dd>${e.generacion}</dd></div>
            <div><dt>Clase</dt><dd>${e.clase}</dd></div>
            <div><dt>Etapa</dt><dd>${e.etapa}</dd></div>
            ${e.nombre_japones ? html`<div><dt>Nombre japonés</dt><dd><span lang="ja">${e.nombre_japones}</span>${e.nombre_romaji ? ` (${e.nombre_romaji})` : ''}</dd></div>` : ''}
            <div><dt>Forma mostrada</dt><dd>${fo.categoria_forma}</dd></div>
          </dl>
          <h3>Habilidades</h3>
          ${habilidades.length ? html`
          <ul class="habilidades">
            ${habilidades.map((h) => html`<li><p><strong>${h.nombre}</strong>${h.es_oculta ? html` <span class="sello">Oculta</span>` : ''}</p>${h.descripcion ? html`<p class="habilidad-texto">${h.descripcion}</p>` : ''}</li>`)}
          </ul>` : vacio('Esta forma no tiene habilidades registradas.')}
          <p class="consultas-usadas">SQL: ${verConsulta('13')} ${verConsulta('14')} ${verConsulta('16')}</p>
        </section>

        <section class="pestana" id="estadisticas">
          <h2>Estadísticas base</h2>
          <table class="medidores">
            <tbody>
              ${ESTADISTICAS.map(([col, etiqueta]) => html`<tr>
                <th scope="row">${etiqueta}</th>
                <td class="n">${fo[col]}</td>
                <td class="barra"><span style="width:${Math.round((fo[col] / 255) * 100)}%"></span></td>
              </tr>`)}
            </tbody>
            <tfoot><tr><th scope="row">Total</th><td class="n">${total}</td><td></td></tr></tfoot>
          </table>
          <p class="nota">Cada barra se mide sobre 255, el máximo posible de una estadística base.</p>
        </section>

        <section class="pestana" id="ataques">
          <h2>Ataques que puede aprender</h2>
          ${ataques.length ? html`
          <label class="campo campo-filtro">
            <span>Filtrar esta lista</span>
            <input type="search" id="filtro-ataques" placeholder="Nombre, tipo o categoría" autocomplete="off">
          </label>
          <p class="nota" id="conteo-ataques">${plural(ataques.length, 'ataque', 'ataques')} en todos los juegos, del de mayor poder al de menor</p>
          ${tablaAtaques(ataques)}` : vacio('Esta forma no tiene ataques registrados.')}
          <p class="consultas-usadas">SQL: ${verConsulta('03')}</p>
        </section>

        <section class="pestana" id="evolucion">
          <h2>Cadena evolutiva</h2>
          ${evolucion.length > 1 ? cadena(evolucion, e.numero_nacional) : vacio(`${e.nombre} no evoluciona ni evoluciona de ninguna otra especie.`)}
          <p class="consultas-usadas">SQL: ${verConsulta('11')}</p>
        </section>

        <section class="pestana" id="regiones">
          <h2>Números regionales</h2>
          ${porRegion.length ? porRegion.map((g) => html`
            <h3>${g.region}</h3>
            <ul class="numeros">
              ${g.lista.map((n) => html`<li><a href="${enlace('/', { pokedex: n.id_pokedex })}"><span>${n.pokedex}</span><b>${numeroRegional(n.numero_regional)}</b></a></li>`)}
            </ul>`) : vacio(`${e.nombre} no aparece en ninguna Pokédex regional; solo tiene número nacional.`)}
        </section>

        <section class="pestana" id="formas">
          <h2>Formas</h2>
          <ul class="galeria">
            ${formas.map((x) => html`<li>
              <a class="tarjeta conserva-pestana${x.id_forma === fo.id_forma ? ' activa' : ''}" href="${urlForma(x)}">
                <span class="tarjeta-imagenes">
                  ${ilustracion(x.imagen, `${etiquetaForma(x)}, color normal`, { lado: 120 })}
                  ${x.imagen_variocolor ? ilustracion(x.imagen_variocolor, `${etiquetaForma(x)}, variocolor`, { lado: 120 }) : ''}
                </span>
                <span class="tarjeta-nombre">${etiquetaForma(x)}</span>
                <span class="tarjeta-detalle">${x.categoria_forma}</span>
                ${chipsTipos(x)}
              </a>
            </li>`)}
          </ul>
          <p class="nota">En cada tarjeta, la imagen de la izquierda es el color normal y la de la derecha el variocolor.</p>
        </section>
      </div>
    </section>
    ${dialogoEliminacion(borrado)}`;
  return { titulo: `${nombre} ${numeroNacional(e.numero_nacional)}`, seccion: 'pokedex', clase: 'vista-ficha', contenido };
}

// ═════════════════════════════ FORMAS ═════════════════════════════
function formas({ f, datos, cat }) {
  const url = (cambios = {}) => enlace('/formas', { ...f, pagina: 1, ...cambios });
  const categoria = datos.porCategoria.find((c) => c.id_categoria_forma === f.categoria);
  const totalFormas = datos.porCategoria.reduce((s, c) => s + c.total, 0);
  const activos = [];
  if (f.q) activos.push({ texto: `“${f.q}”`, url: url({ q: '' }) });
  for (const t of f.tipos) activos.push({ texto: cat.tipos.find((x) => x.id_tipo === t).nombre, url: url({ tipos: f.tipos.filter((x) => x !== t) }) });

  const contenido = html`
    <section class="panel panel-b" aria-label="Búsqueda y filtros">
      <form class="buscador" action="/formas" method="get" role="search">
        ${ocultos({ categoria: f.categoria, tipos: f.tipos })}
        <label class="oculto" for="q">Buscar una forma</label>
        <input id="q" name="q" type="search" value="${f.q}" placeholder="Especie o forma" autocomplete="off" enterkeyhint="search">
        <button class="tecla tecla-accion" type="submit" aria-label="Buscar">${ICONO.buscar}</button>
      </form>
      <h2 class="rotulo">Categoría</h2>
      <div class="teclado teclado-categorias">
        <a class="tecla${f.categoria ? '' : ' activa'}" href="${url({ categoria: '' })}">Todas <b>${miles(totalFormas)}</b></a>
        ${datos.porCategoria.map((c) => html`<a class="tecla${c.id_categoria_forma === f.categoria ? ' activa' : ''}" href="${url({ categoria: c.id_categoria_forma })}">${c.nombre} <b>${miles(c.total)}</b></a>`)}
      </div>
      <button class="tecla filtros-boton" type="button" aria-expanded="false" aria-controls="filtros">${ICONO.filtro}<span>Filtrar por tipo</span>${f.tipos.length ? html`<b>${f.tipos.length}</b>` : ''}</button>
      <div class="filtros" id="filtros">
        <h2 class="rotulo">Tipo <small>puedes combinar dos</small></h2>
        ${tecladoTipos(cat.tipos, f.tipos, (tipos) => url({ tipos }))}
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-a" aria-label="Resultados">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h1 class="titulo-pantalla">${categoria ? categoria.nombre : 'Todas las formas'}</h1>
          <p class="conteo">${plural(datos.total, 'forma', 'formas')}</p>
        </div>
        ${filtrosActivos(activos)}
        ${datos.filas.length ? html`
        <ol class="lista">
          ${datos.filas.map((x) => filaPokemon({
            href: enlace(`/pokemon/${x.numero_nacional}`, { forma: x.id_forma }),
            numero: numeroNacional(x.numero_nacional),
            imagen: x.imagen,
            nombre: x.nombre_especie,
            detalle: x.nombre_forma === 'Forma base' ? x.categoria_forma : x.nombre_forma,
            tipos: chipsTipos(x),
          }))}
        </ol>` : vacio('Ninguna forma coincide con esa búsqueda.', '/formas', 'Ver todas las formas')}
      </div>
      <div class="mandos">
        ${paginacion({ pagina: f.pagina, total: datos.total, porPagina: datos.porPagina, url: (p) => enlace('/formas', { ...f, pagina: p }) })}
      </div>
    </section>`;
  return { titulo: 'Formas', seccion: 'formas', clase: 'vista-lista', contenido };
}

// ═════════════════════════════ ATAQUES ═════════════════════════════
function ataques({ f, datos, cat }) {
  const url = (cambios = {}) => enlace('/ataques', { ...f, pagina: 1, ...cambios });
  const activos = [];
  if (f.q) activos.push({ texto: `“${f.q}”`, url: url({ q: '' }) });
  for (const t of f.tipos) activos.push({ texto: cat.tipos.find((x) => x.id_tipo === t).nombre, url: url({ tipos: [] }) });
  if (f.categoria) activos.push({ texto: cat.categoriasAtaque.find((c) => c.id_categoria_ataque === f.categoria).nombre, url: url({ categoria: '' }) });
  if (f.generacion) activos.push({ texto: cat.generaciones.find((g) => g.id_generacion === f.generacion).nombre, url: url({ generacion: '' }) });
  if (f.nadie) activos.push({ texto: 'Ningún pokémon lo aprende', url: url({ nadie: '' }) });

  const contenido = html`
    <section class="panel panel-b" aria-label="Búsqueda y filtros">
      <form class="buscador" action="/ataques" method="get" role="search">
        ${ocultos({ tipos: f.tipos, categoria: f.categoria, generacion: f.generacion, nadie: f.nadie, orden: f.orden })}
        <label class="oculto" for="q">Buscar un ataque</label>
        <input id="q" name="q" type="search" value="${f.q}" placeholder="Nombre del ataque" autocomplete="off" enterkeyhint="search">
        <button class="tecla tecla-accion" type="submit" aria-label="Buscar">${ICONO.buscar}</button>
      </form>
      <button class="tecla filtros-boton" type="button" aria-expanded="false" aria-controls="filtros">${ICONO.filtro}<span>Filtros</span>${activos.length ? html`<b>${activos.length}</b>` : ''}</button>
      <div class="filtros" id="filtros">
        <h2 class="rotulo">Tipo</h2>
        ${tecladoTipos(cat.tipos, f.tipos, (tipos) => url({ tipos }), 1)}
        <form class="selectores" action="/ataques" method="get" data-autoenviar>
          ${ocultos({ q: f.q, tipos: f.tipos })}
          ${selector('categoria', 'Categoría', [{ valor: '', texto: 'Todas' }, ...cat.categoriasAtaque.map((c) => ({ valor: c.id_categoria_ataque, texto: c.nombre }))], f.categoria)}
          ${selector('generacion', 'Generación', [{ valor: '', texto: 'Todas' }, ...cat.generaciones.map((g) => ({ valor: g.id_generacion, texto: g.nombre }))], f.generacion)}
          ${selector('orden', 'Ordenar por', [{ valor: '', texto: 'Nombre' }, { valor: 'potencia', texto: 'Poder' }], f.orden)}
          <label class="ficha-opcion campo-ancho"><input type="checkbox" name="nadie" value="1"${crudo(f.nadie ? ' checked' : '')}> Solo los que ningún pokémon aprende (LEFT JOIN)</label>
          <div class="selectores-botones">
            <button class="tecla tecla-accion" type="submit">Aplicar</button>
            <a class="tecla" href="/ataques">Quitar filtros</a>
          </div>
        </form>
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-a" aria-label="Resultados">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h1 class="titulo-pantalla">Ataques</h1>
          <p class="conteo">${plural(datos.total, 'ataque', 'ataques')}</p>
        </div>
        ${filtrosActivos(activos)}
        ${datos.filas.length ? tablaAtaques(datos.filas) : vacio('Ningún ataque coincide con esa búsqueda.', '/ataques', 'Ver todos los ataques')}
      </div>
      <div class="mandos">
        ${paginacion({ pagina: f.pagina, total: datos.total, porPagina: datos.porPagina, url: (p) => enlace('/ataques', { ...f, pagina: p }) })}
      </div>
    </section>`;
  return { titulo: 'Ataques', seccion: 'ataques', clase: 'vista-lista', contenido };
}

function ataque({ d, pagina }) {
  const a = d.ataque;
  const dato = (etiqueta, valor) => html`<div><dt>${etiqueta}</dt><dd>${valor}</dd></div>`;
  const contenido = html`
    <section class="panel panel-a" aria-label="Ataque">
      <div class="pantalla pantalla-ataque">
        <p class="miga"><a href="/ataques">Ataques</a></p>
        <h1 class="titulo-grande">${a.nombre}</h1>
        <p class="visor-pie">${chipTipo(a.id_tipo, a.tipo)}<span class="sello">${a.categoria}</span></p>
        <dl class="lecturas">
          ${dato('Poder', a.potencia === null ? '—' : a.potencia)}
          ${dato('Precisión', a.precision_pct === null ? '—' : `${a.precision_pct}%`)}
          ${dato('PP', a.pp)}
        </dl>
        <dl class="datos">
          ${dato('Apareció en', a.generacion)}
          ${dato('Lo aprenden', plural(d.total, 'pokémon', 'pokémon'))}
          ${a.potencia !== null ? dato(`Puesto entre los de tipo ${a.tipo}`, html`<a href="${enlace('/tipos', { tipo: a.id_tipo }, 'ranking')}">n.º ${a.puesto_en_su_tipo}</a>`) : ''}
        </dl>
        <p class="nota">Un guion en el poder significa que no hace daño directo o que el daño varía; en precisión, que nunca falla.</p>
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-b" aria-label="Pokémon que lo aprenden">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h2 class="titulo-pantalla">Quién lo aprende</h2>
          <p class="conteo">${plural(d.total, 'pokémon', 'pokémon')}</p>
        </div>
        ${d.pokemones.length ? html`
        <ol class="lista">
          ${d.pokemones.map((x) => filaPokemon({
            href: enlace(`/pokemon/${x.numero_nacional}`, { forma: x.id_categoria_forma === 1 ? '' : x.id_forma }, 'ataques'),
            numero: numeroNacional(x.numero_nacional),
            imagen: x.imagen,
            nombre: x.nombre_especie,
            detalle: x.nombre_forma === 'Forma base' ? '' : x.nombre_forma,
            tipos: chipsTipos(x),
          }))}
        </ol>` : vacio('Ningún pokémon aprende este ataque: es un movimiento especial (Z o Dinamax) que se activa en combate.')}
      </div>
      <div class="mandos">
        ${paginacion({ pagina, total: d.total, porPagina: d.porPagina, url: (p) => enlace(`/ataques/${a.id_ataque}`, { pagina: p }) })}
      </div>
    </section>`;
  return { titulo: a.nombre, seccion: 'ataques', clase: 'vista-detalle', contenido };
}

// ═════════════════════════════ TIPOS ═════════════════════════════
function tipos({ resumen, ranking, idTipo, cat }) {
  const tipo = cat.tipos.find((t) => t.id_tipo === idTipo);
  const contenido = html`
    <section class="panel panel-a" aria-label="Resumen por tipo">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h1 class="titulo-pantalla">Tipos</h1>
          <p class="conteo">${resumen.length} tipos</p>
        </div>
        <p class="descripcion">Para cada tipo: cuántos Pokémon lo tienen (en su forma principal), cuánto pesan en promedio y el mayor poder entre sus ataques.</p>
        <p class="consultas-usadas">SQL: ${verConsulta('09')}</p>
        <div class="tabla-desplazable">
          <table class="tabla tabla-tipos">
            <thead><tr><th scope="col">Tipo</th><th scope="col" class="n">Pokémon</th><th scope="col" class="n">Peso promedio</th><th scope="col" class="n">Más pesado</th><th scope="col" class="n">Ataques</th><th scope="col" class="n">Mayor poder</th></tr></thead>
            <tbody>
              ${resumen.map((t) => html`<tr${crudo(t.id_tipo === idTipo ? ' class="fila-activa"' : '')}>
                <th scope="row"><a href="${enlace('/tipos', { tipo: t.id_tipo }, 'ranking')}">${chipTipo(t.id_tipo, t.tipo)}</a></th>
                <td class="n">${miles(t.pokemon)}</td>
                <td class="n">${t.peso_promedio_kg === null ? '—' : `${decimal(t.peso_promedio_kg)} kg`}</td>
                <td class="n">${t.peso_maximo_kg === null ? '—' : `${decimal(t.peso_maximo_kg)} kg`}</td>
                <td class="n">${t.ataques_del_tipo}</td>
                <td class="n">${t.mayor_poder === null ? '—' : t.mayor_poder}</td>
              </tr>`)}
            </tbody>
          </table>
        </div>
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-b" id="ranking" aria-label="Ranking de ataques">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h2 class="titulo-pantalla">${tipo ? `Ataques de tipo ${tipo.nombre}` : 'Los más poderosos de cada tipo'}</h2>
          <p class="conteo">${plural(ranking.length, 'ataque', 'ataques')}</p>
        </div>
        <p class="descripcion">${tipo
          ? 'Ranking completo por poder. RANK da el mismo puesto a los empates y salta los siguientes.'
          : 'Los tres primeros puestos de cada tipo según su poder. Con empates, un tipo puede mostrar más de tres.'}</p>
        <p class="consultas-usadas">SQL: ${verConsulta('12')} ${tipo ? html`<a class="ver-sql" href="/tipos#ranking">Ver todos los tipos</a>` : ''}</p>
        <div class="tabla-desplazable">
          <table class="tabla">
            <thead><tr>${tipo ? '' : html`<th scope="col">Tipo</th>`}<th scope="col" class="n">Puesto</th><th scope="col">Ataque</th><th scope="col">Categoría</th><th scope="col" class="n">Poder</th></tr></thead>
            <tbody>
              ${ranking.map((r, i) => html`<tr${crudo(!tipo && i > 0 && ranking[i - 1].id_tipo !== r.id_tipo ? ' class="cambio-grupo"' : '')}>
                ${tipo ? '' : html`<td>${chipTipo(r.id_tipo, r.tipo)}</td>`}
                <td class="n">${r.puesto}</td>
                <th scope="row"><a href="/ataques/${r.id_ataque}">${r.ataque}</a></th>
                <td>${r.categoria}</td>
                <td class="n">${r.poder}</td>
              </tr>`)}
            </tbody>
          </table>
        </div>
      </div>
    </section>`;
  return { titulo: tipo ? `Tipos: ${tipo.nombre}` : 'Tipos', seccion: 'tipos', clase: 'vista-detalle', contenido };
}

// ═════════════════════════════ REGIONES ═════════════════════════════
function regiones({ d }) {
  const actual = d.actual;
  const lista = d.pokedexes.filter((p) => p.id_region === actual.id_region);
  const contenido = html`
    <section class="panel panel-a" aria-label="Regiones">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h1 class="titulo-pantalla">Regiones</h1>
          <p class="conteo">${d.regiones.length} regiones</p>
        </div>
        <ol class="lista lista-regiones">
          ${d.regiones.map((r) => html`<li><a class="fila fila-region${r.id_region === actual.id_region ? ' activa' : ''}" href="${enlace('/regiones', { region: r.id_region, n: d.minimo === 10 ? '' : d.minimo }, 'subregiones')}"${crudo(r.id_region === actual.id_region ? ' aria-current="true"' : '')}>
            <span class="fila-texto"><span class="fila-nombre">${r.nombre}</span><span class="fila-detalle">${r.generacion}</span></span>
            <span class="fila-cifra"><b>${r.especies}</b> especies de origen</span>
          </a></li>`)}
        </ol>
        <p><a class="tecla" href="${enlace('/', { regiones: d.regiones.map((r) => r.id_region).slice(0, 3) })}">Ver los Pokémon de varias regiones a la vez</a></p>
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-b" id="subregiones" aria-label="Detalle de ${actual.nombre}">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h2 class="titulo-pantalla">${actual.nombre}</h2>
          <p class="conteo">${plural(lista.length, 'Pokédex regional', 'Pokédex regionales')}</p>
        </div>
        <dl class="datos">
          <div><dt>Especies originarias</dt><dd><a href="${enlace('/', { region: actual.id_region })}">${miles(actual.especies)}</a></dd></div>
          <div><dt>Especies que aparecen en sus Pokédex</dt><dd><a href="${enlace('/', { regiones: [actual.id_region] })}">${miles(d.aparecen)}</a></dd></div>
          <div class="ancho-completo"><dt>El más pesado de la región ${verConsulta('15', '15')}</dt><dd>${d.masPesado.length ? d.masPesado.map((p, i) => html`${i ? ' y ' : ''}<a href="/pokemon/${p.numero_nacional}">${p.nombre}</a> (${decimal(p.peso_kg)} kg)`) : '—'}</dd></div>
        </dl>

        <h3 class="titulo-bloque">Tipos con más de ${d.minimo} especies <small>${verConsulta('05', '05')}</small></h3>
        <form class="selector-en-linea" action="/regiones" method="get" data-autoenviar>
          <input type="hidden" name="region" value="${actual.id_region}">
          ${selector('n', 'Más de', [5, 10, 15, 20, 30].map((n) => ({ valor: n, texto: `${n} especies` })), d.minimo)}
          <noscript><button class="tecla" type="submit">Aplicar</button></noscript>
        </form>
        ${d.tiposFrecuentes.length ? html`
        <ul class="barras-tipos">
          ${d.tiposFrecuentes.map((t) => html`<li><a href="${enlace('/', { region: actual.id_region, tipos: [t.id_tipo] })}">${chipTipo(t.id_tipo, t.tipo)}<span class="barra-tipo"><span style="width:${Math.round((t.especies / d.tiposFrecuentes[0].especies) * 100)}%"></span></span><b>${t.especies}</b></a></li>`)}
        </ul>` : html`<p class="nota">Ningún tipo pasa de ${d.minimo} especies originarias de ${actual.nombre}.</p>`}

        <h3 class="titulo-bloque">Tipos que faltan <small>${verConsulta('08', '08')}</small></h3>
        ${d.tiposQueFaltan.length ? html`
        <p class="descripcion">Ninguna especie originaria de ${actual.nombre} es de estos tipos:</p>
        <p class="tipos">${d.tiposQueFaltan.map((t) => chipTipo(t.id_tipo, t.tipo_que_falta))}</p>` : html`<p class="nota">Las especies de ${actual.nombre} cubren los 18 tipos.</p>`}

        <h3 class="titulo-bloque">Pokédex regionales</h3>
        <p class="descripcion">Cada Pokédex regional (subregión) numera a su manera las especies que se encuentran allí. Elige una para recorrerla en su propio orden.</p>
        <ul class="numeros numeros-grandes">
          ${lista.map((p) => html`<li><a href="${enlace('/', { pokedex: p.id_pokedex })}">
            <span>${p.nombre}${p.descripcion ? html`<small>${p.descripcion}</small>` : ''}</span>
            <b>${p.especies}</b>
          </a></li>`)}
        </ul>
      </div>
    </section>`;
  return { titulo: `Regiones: ${actual.nombre}`, seccion: 'regiones', clase: 'vista-detalle', contenido };
}

// ═════════════════════════════ AUDITORÍA ═════════════════════════════
const ACCIONES = { INSERT: 'Creación', UPDATE: 'Cambio', DELETE: 'Borrado' };

function auditoria({ f, datos }) {
  const cuenta = (accion) => Number((datos.porAccion.find((x) => x.accion === accion) || {}).total || 0);
  const todas = datos.porAccion.reduce((s, x) => s + Number(x.total), 0);
  const contenido = html`
    <section class="panel panel-a panel-ancho" aria-label="Auditoría">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h1 class="titulo-pantalla">Auditoría</h1>
          <p class="conteo">${plural(datos.total, 'registro', 'registros')}</p>
        </div>
        <p class="descripcion">Los triggers de la base de datos guardan aquí quién creó, cambió o borró algo, cuándo y qué. La tabla <code>auditoria</code> no tiene claves foráneas a propósito: el registro de un borrado sobrevive a la fila borrada.</p>
        <div class="teclado teclado-acciones">
          <a class="tecla${f.accion ? '' : ' activa'}" href="/auditoria">Todo <b>${todas}</b></a>
          ${Object.entries(ACCIONES).map(([accion, nombre]) => html`<a class="tecla${f.accion === accion ? ' activa' : ''}" href="${enlace('/auditoria', { accion })}">${nombre} <b>${cuenta(accion)}</b></a>`)}
        </div>
        ${datos.filas.length ? html`
        <div class="tabla-desplazable">
          <table class="tabla tabla-auditoria">
            <thead><tr><th scope="col" class="n">N.º</th><th scope="col">Cuándo</th><th scope="col">Quién</th><th scope="col">Acción</th><th scope="col">Registro</th><th scope="col">Qué</th></tr></thead>
            <tbody>
              ${datos.filas.map((a) => html`<tr>
                <td class="n">${a.id_auditoria}</td>
                <td class="nowrap">${String(a.fecha).replace('T', ' ').slice(0, 19)}</td>
                <td>${a.responsable ? html`<strong>${a.responsable}</strong><br>` : ''}<small>${a.usuario_bd}</small></td>
                <td><span class="sello sello-${a.accion.toLowerCase()}">${ACCIONES[a.accion]}</span></td>
                <td class="nowrap"><code>${a.tabla}</code> ${a.id_registro}</td>
                <td>${a.descripcion}</td>
              </tr>`)}
            </tbody>
          </table>
        </div>` : vacio('Todavía no hay cambios registrados. Crea, edita o elimina un Pokémon y aparecerá aquí.', '/pokemon/nuevo', 'Crear un Pokémon')}
        <p class="consultas-usadas">SQL: ${verConsulta('C8')}</p>
      </div>
      <div class="mandos">
        ${paginacion({ pagina: f.pagina, total: datos.total, porPagina: datos.porPagina, url: (p) => enlace('/auditoria', { accion: f.accion, pagina: p }) })}
      </div>
    </section>`;
  return { titulo: 'Auditoría', seccion: 'acerca', clase: 'vista-detalle vista-ancha', contenido };
}

// ═════════════════════════════ CONSULTAS SQL ═════════════════════════════
const PALABRAS_SQL = /\b(SELECT|FROM|WHERE|GROUP BY|HAVING|ORDER BY|LIMIT|LEFT JOIN|JOIN|ON|AND|OR|NOT|IN|IS|NULL|AS|DISTINCT|COUNT|SUM|AVG|MAX|MIN|ROUND|CASE|WHEN|THEN|ELSE|END|WITH|RECURSIVE|OVER|PARTITION BY|RANK|DESC|ASC|UNION ALL|INTERSECT|LIKE|BETWEEN|EXISTS|GROUP_CONCAT|SEPARATOR|COALESCE|DATABASE)\b/g;
/** Resalta las palabras reservadas de una consulta (el texto se escapa antes). */
function sqlResaltado(sql) {
  const seguro = sql.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  return crudo(seguro
    .replace(/(--[^\n]*)/g, '\u0001$1\u0002')
    .replace(PALABRAS_SQL, '<b>$1</b>')
    .replace(/\u0001([^\u0002]*)\u0002/g, (m, c) => `<i>${c.replace(/<\/?b>/g, '')}</i>`));
}

function consultasSql({ secciones, actual, resultado, error }) {
  const total = secciones.reduce((s, g) => s + g.consultas.length, 0);
  const ficha = actual && (actual.pregunta || actual.usa || actual.tecnica) ? html`
    <dl class="ficha-consulta">
      ${actual.pregunta ? html`<div><dt>Pregunta que responde</dt><dd>${actual.pregunta}</dd></div>` : ''}
      ${actual.usa ? html`<div><dt>Dónde se usa en la aplicación</dt><dd>${actual.usa}</dd></div>` : ''}
      ${actual.tecnica ? html`<div><dt>Técnica SQL</dt><dd>${actual.tecnica}</dd></div>` : ''}
      ${actual.justificacion ? html`<div><dt>Justificación</dt><dd>${actual.justificacion}</dd></div>` : ''}
    </dl>` : '';
  const contenido = html`
    <section class="panel panel-a" aria-label="Consultas SQL">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h1 class="titulo-pantalla">Consultas SQL</h1>
          <p class="conteo">${total} consultas</p>
        </div>
        <p class="descripcion">Estas consultas se ejecutan en vivo contra la base de datos MySQL. Son las mismas del archivo <code>sql/04_consultas.sql</code>; las 12 primeras son las técnicas que pide la sección 7 del enunciado.</p>
        ${secciones.map((g) => html`
        <h2 class="titulo-bloque">${g.titulo || 'Consultas'} <small>${g.consultas.length}</small></h2>
        <ol class="lista lista-consultas">
          ${g.consultas.map((c) => html`<li><a class="fila fila-consulta${actual && c.id === actual.id ? ' activa' : ''}" href="/consultas/${c.id}#resultado"${crudo(actual && c.id === actual.id ? ' aria-current="true"' : '')}>
            <span class="fila-num">${c.id}</span>
            <span class="fila-texto"><span class="fila-nombre">${c.titulo}</span><span class="fila-detalle">${c.tecnica || c.conceptos}</span></span>
          </a></li>`)}
        </ol>`)}
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-b" id="resultado" aria-label="Resultado">
      <div class="pantalla">
        ${actual ? html`
          <div class="pantalla-cabecera">
            <h2 class="titulo-pantalla">Consulta ${actual.id}: ${actual.titulo}</h2>
            ${resultado ? html`<p class="conteo">${plural(resultado.filas.length, 'fila', 'filas')} en ${resultado.ms} ms</p>` : ''}
          </div>
          ${ficha}
          ${actual.explicacion ? html`<p class="descripcion">${actual.explicacion}</p>` : ''}
          <pre class="sql"><code>${sqlResaltado(actual.sql)}</code></pre>
          ${error ? html`<p class="aviso aviso-error">MySQL devolvió un error: ${error}</p>` : ''}
          ${resultado ? (resultado.filas.length ? html`
          <div class="tabla-desplazable">
            <table class="tabla tabla-resultado">
              <thead><tr>${resultado.columnas.map((c) => html`<th scope="col">${c}</th>`)}</tr></thead>
              <tbody>
                ${resultado.filas.slice(0, 200).map((fila) => html`<tr>${resultado.columnas.map((c) => html`<td${crudo(typeof fila[c] === 'number' ? ' class="n"' : '')}>${fila[c] === null ? html`<span class="nulo">NULL</span>` : fila[c]}</td>`)}</tr>`)}
              </tbody>
            </table>
          </div>
          ${resultado.filas.length > 200 ? html`<p class="nota">Se muestran las primeras 200 filas.</p>` : ''}` : vacio('La consulta no devolvió filas.')) : ''}
        ` : html`
          <div class="pantalla-cabecera"><h2 class="titulo-pantalla">Resultado</h2></div>
          ${vacio('Elige una consulta de la lista para ver su SQL y ejecutarla.')}`}
      </div>
    </section>`;
  return { titulo: actual ? `Consulta ${actual.id}: ${actual.titulo}` : 'Consultas SQL', seccion: 'consultas', clase: 'vista-detalle', contenido };
}

// ═════════════════════════════ ACERCA ═════════════════════════════
// Clases de restricción en el orden en que se muestran, con su nombre en la página
const CLASES_DE_REGLA = [['PRIMARY KEY', 'Claves primarias'], ['UNIQUE', 'Claves únicas'], ['FOREIGN KEY', 'Claves foráneas'], ['CHECK', 'Reglas CHECK']];

function acerca({ tablas, integridad, equipo, institucion }) {
  const total = tablas.reduce((s, t) => s + t.filas, 0);
  const cantidad = (lista, clase) => Number((lista.find((r) => r.clase === clase) || {}).cantidad || 0);
  const incumplidas = integridad ? integridad.control.filter((r) => Number(r.incumplimientos) !== 0).length : 0;
  const contenido = html`
    <section class="panel panel-a" aria-label="El proyecto">
      <div class="pantalla pantalla-texto">
        <div class="institucion">
          ${institucion.logo
            ? html`<span class="placa placa-grande"><img src="${institucion.logo}" alt="${institucion.nombre}"></span>`
            : html`<p class="institucion-nombre">${institucion.nombre}</p>`}
        </div>
        <h1 class="titulo-grande">Acerca del proyecto</h1>
        <p class="descripcion">Pokédex construida para la asignatura de ${institucion.asignatura}, ${institucion.nombre}. Toda la información vive en una base MySQL normalizada (3FN y Forma Normal de Boyce-Codd), y cada página se arma en el servidor con consultas SQL.</p>
        ${equipo.length ? html`<h2>Equipo</h2><ul class="vinetas">${equipo.map((n) => html`<li>${n}</li>`)}</ul>` : ''}
        <h2>Cómo funciona</h2>
        <ol class="pasos">
          <li>El navegador pide una página al servidor (Node.js con Express).</li>
          <li>El servidor consulta MySQL con el controlador mysql2: <code>SELECT</code> con <code>JOIN</code>, <code>WHERE</code>, <code>GROUP BY</code>, <code>HAVING</code>, subconsultas, CTE y funciones de ventana. Los valores del usuario viajan como parámetros, nunca pegados al SQL.</li>
          <li>Crear, editar y eliminar llaman a procedimientos almacenados, que usan una transacción; los triggers lo registran en la <a href="/auditoria">auditoría</a>.</li>
          <li>Con las filas arma el HTML y lo devuelve. No se consume ninguna API, ni propia ni externa.</li>
        </ol>
        <h2>Origen de los datos</h2>
        <p>Los datos se cargaron desde archivos CSV estáticos de los repositorios públicos del proyecto PokéAPI en GitHub, y las imágenes y voces desde sus repositorios de archivos. Se descargaron una sola vez; la página funciona sin internet.</p>
        <p class="nota">Pokémon y los nombres de sus personajes son marcas de Nintendo, Creatures Inc. y GAME FREAK inc. Proyecto académico sin ánimo de lucro.</p>
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-b" aria-label="La base de datos">
      <div class="pantalla">
        <div class="pantalla-cabecera">
          <h2 class="titulo-pantalla">La base de datos</h2>
          <p class="conteo">${miles(total)} registros</p>
        </div>
        <table class="tabla tabla-resultado">
          <thead><tr><th scope="col">Tabla</th><th scope="col" class="n">Registros</th></tr></thead>
          <tbody>${tablas.map((t) => html`<tr><th scope="row"><code>${t.tabla}</code></th><td class="n">${miles(t.filas)}</td></tr>`)}</tbody>
        </table>
        ${integridad ? html`
        <h2 class="titulo-bloque">Reglas que MySQL hace cumplir</h2>
        <dl class="datos">
          ${CLASES_DE_REGLA.map(([clase, nombre]) => html`<div><dt>${nombre}</dt><dd>${cantidad(integridad.restricciones, clase)}</dd></div>`)}
          <div><dt>Procedimientos</dt><dd>${cantidad(integridad.rutinas, 'PROCEDURE')}</dd></div>
          <div><dt>Funciones</dt><dd>${cantidad(integridad.rutinas, 'FUNCTION')}</dd></div>
        </dl>
        <p class="nota">Cantidades leídas en vivo del catálogo <code>information_schema</code>. El archivo <code>sql/05_pruebas_de_integridad.sql</code> intenta romper cada clase de regla, y MySQL lo impide.</p>
        <h2 class="titulo-bloque">Control de integridad <small>${incumplidas === 0 ? 'todo en orden' : `${incumplidas} con fallos`}</small></h2>
        <table class="tabla">
          <thead><tr><th scope="col">Regla del modelo</th><th scope="col" class="n">Fallos</th></tr></thead>
          <tbody>${integridad.control.map((r) => html`<tr><td>${r.regla}</td><td class="n">${Number(r.incumplimientos) === 0 ? '0' : html`<b>${miles(Number(r.incumplimientos))}</b>`}</td></tr>`)}</tbody>
        </table>
        <p class="nota">Son reglas que una tabla no puede declarar por sí sola. La vista <code>v_control_de_integridad</code> cuenta las filas que incumplen cada una, y se consulta cada vez que se abre esta página.</p>` : ''}
        <p class="botones-en-linea"><a class="tecla" href="/consultas">Ver las consultas SQL</a> <a class="tecla" href="/auditoria">${ICONO.historial}Ver la auditoría</a></p>
      </div>
    </section>`;
  return { titulo: 'Acerca', seccion: 'acerca', clase: 'vista-detalle', contenido };
}

// ═════════════════════════════ ERRORES ═════════════════════════════
function aviso({ titulo, mensaje, detalle, href = '/', accion = 'Volver a la Pokédex' }) {
  const contenido = html`
    <section class="panel panel-a panel-unico" aria-label="Aviso">
      <div class="pantalla pantalla-texto">
        <h1 class="titulo-grande">${titulo}</h1>
        <p class="descripcion">${mensaje}</p>
        ${detalle ? html`<pre class="sql"><code>${detalle}</code></pre>` : ''}
        <p><a class="tecla tecla-accion" href="${href}">${accion}</a></p>
      </div>
    </section>`;
  return { titulo, seccion: '', clase: 'vista-aviso', contenido };
}

module.exports = { inicio, ficha, formas, ataques, ataque, tipos, regiones, auditoria, consultasSql, acerca, aviso, parametrosListado };
