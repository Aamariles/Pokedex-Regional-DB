'use strict';
/**
 * TRANSFORMACIÓN: de los archivos CSV de la fuente a las tablas de nuestra base.
 *
 * Entrada : datos/fuente/csv/*.csv        (archivos estáticos bajados de GitHub, sin API)
 *           datos/fuente/listados/*.txt   (nombres de los archivos de imagen y audio que existen)
 *           etl/complementos/*.json       (traducciones que la fuente no trae)
 * Salida  : un objeto { tablas, multimedia, avisos } que luego se convierte en SQL.
 *
 * Cada tabla se devuelve como { columnas: [...], filas: [[...], ...] } en el
 * mismo orden de columnas que el script sql/01_esquema.sql.
 */
const fs = require('fs');
const path = require('path');
const { leerCsv } = require('./csv');

const RAIZ = path.join(__dirname, '..', '..');
const DIR_CSV = path.join(RAIZ, 'datos', 'fuente', 'csv');
const DIR_LISTADOS = path.join(RAIZ, 'datos', 'fuente', 'listados');
const DIR_COMPLEMENTOS = path.join(__dirname, '..', 'complementos');

// Identificadores de idioma en la fuente (languages.csv)
const IDIOMA = { JAPONES_KANA: '1', JAPONES_ROMAJI: '2', ESPANOL: '7', INGLES: '9', ESPANOL_LATINO: '14' };

// Carpetas de imágenes en el repositorio de sprites, en orden de preferencia (mejor calidad primero)
const ESTILOS_IMAGEN = [
  { clave: 'oficial', normal: 'sprites/pokemon/other/official-artwork/', variocolor: 'sprites/pokemon/other/official-artwork/shiny/' },
  { clave: 'home', normal: 'sprites/pokemon/other/home/', variocolor: 'sprites/pokemon/other/home/shiny/' },
  { clave: 'sprite', normal: 'sprites/pokemon/', variocolor: 'sprites/pokemon/shiny/' },
];
const CARPETA_VOZ = { actual: 'cries/pokemon/latest/', clasica: 'cries/pokemon/legacy/' };

const CATEGORIA_FORMA = { BASE: 1, MEGA: 2, GIGAMAX: 3, REGIONAL: 4, ALTERNATIVA: 5 };
const GENERO = { MACHO: 1, HEMBRA: 2, AMBOS: 3, SIN_GENERO: 4 };
const NOMBRES_CATEGORIA_FORMA = [
  [CATEGORIA_FORMA.BASE, 'Forma base'],
  [CATEGORIA_FORMA.MEGA, 'Megaevolución'],
  [CATEGORIA_FORMA.GIGAMAX, 'Gigamax'],
  [CATEGORIA_FORMA.REGIONAL, 'Forma regional'],
  [CATEGORIA_FORMA.ALTERNATIVA, 'Forma alternativa'],
];

// ───────────────────────────── utilidades ─────────────────────────────

const csv = (nombre) => leerCsv(path.join(DIR_CSV, `${nombre}.csv`));
const json = (nombre) => JSON.parse(fs.readFileSync(path.join(DIR_COMPLEMENTOS, nombre), 'utf8'));
const entero = (v) => (v === '' || v === undefined || v === null ? null : parseInt(v, 10));
const booleano = (v) => (v === '1' ? 1 : 0);

/** Quita saltos de línea, guiones de separación silábica y espacios repetidos. */
function limpiarTexto(t) {
  if (!t) return null;
  const limpio = t
    .replace(/­\s*/g, '')       // guion blando (corte de palabra)
    .replace(/[\f\n\r\t\u000b]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return limpio === '' ? null : limpio;
}

/** Primera letra en mayúscula (para "físico" → "Físico"). */
const capitalizar = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/** Aproximación en JavaScript de la comparación de MySQL sin mayúsculas ni tildes (utf8mb4_0900_ai_ci). */
const plegar = (t) => String(t).normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();

/**
 * Devuelve un Map id → fila usando el primer idioma disponible de la lista.
 * `condicion` permite exigir que la fila tenga dato (p. ej. que el género no esté vacío).
 */
function porIdioma(filas, colId, colIdioma, ordenIdiomas, condicion = () => true) {
  const porLlave = new Map();
  for (const f of filas) {
    if (!condicion(f)) continue;
    porLlave.set(`${f[colId]}|${f[colIdioma]}`, f);
  }
  const ids = new Set(filas.map((f) => f[colId]));
  const resultado = new Map();
  for (const id of ids) {
    for (const idioma of ordenIdiomas) {
      const fila = porLlave.get(`${id}|${idioma}`);
      if (fila) { resultado.set(id, { ...fila, _idioma: idioma }); break; }
    }
  }
  return resultado;
}

// ───────────────────────────── transformación ─────────────────────────────

/**
 * @param {object} opciones
 * @param {'latino'|'espana'} opciones.espanol  Variante de español preferida para ataques y tipos.
 */
function construirTablas(opciones = {}) {
  const variante = opciones.espanol === 'espana' ? 'espana' : 'latino';
  // Orden de preferencia de idiomas para los textos
  const ORDEN_ES = variante === 'latino'
    ? [IDIOMA.ESPANOL_LATINO, IDIOMA.ESPANOL]
    : [IDIOMA.ESPANOL, IDIOMA.ESPANOL_LATINO];
  const ORDEN_ES_EN = [...ORDEN_ES, IDIOMA.INGLES];

  const avisos = [];
  const aviso = (t) => avisos.push(t);

  const compRegiones = json('regiones.json');
  const compFormas = json('formas.json');
  const compEspecies = fs.existsSync(path.join(DIR_COMPLEMENTOS, 'especies.json')) ? json('especies.json') : {};

  // ── 1. generacion ──────────────────────────────────────────────────────
  const generaciones = csv('generations');
  const nombresGeneracion = porIdioma(csv('generation_names'), 'generation_id', 'local_language_id', ORDEN_ES_EN);
  const tGeneracion = generaciones.map((g) => [entero(g.id), nombresGeneracion.get(g.id).name]);

  // ── 2. region ──────────────────────────────────────────────────────────
  // Solo las regiones que tienen al menos una Pokédex regional de la saga principal.
  const pokedexes = csv('pokedexes').filter((p) => p.is_main_series === '1' && p.region_id !== '');
  const regionesConPokedex = new Set(pokedexes.map((p) => p.region_id));
  const gruposVersion = new Map(csv('version_groups').map((v) => [v.id, v]));
  const regionesDeGrupo = new Map(); // grupo de versión → [regiones]
  for (const r of csv('version_group_regions')) {
    if (!regionesDeGrupo.has(r.version_group_id)) regionesDeGrupo.set(r.version_group_id, []);
    regionesDeGrupo.get(r.version_group_id).push(r.region_id);
  }
  // Generación en la que debutó cada región: la que la tiene como región principal;
  // si no es principal de ninguna (Hisui), la del primer juego ambientado en ella.
  const generacionDeRegion = new Map();
  for (const g of generaciones) generacionDeRegion.set(g.main_region_id, entero(g.id));
  for (const [grupo, regiones] of regionesDeGrupo) {
    const gen = entero(gruposVersion.get(grupo).generation_id);
    for (const r of regiones) {
      if (generaciones.some((g) => g.main_region_id === r)) continue;
      if (!generacionDeRegion.has(r) || gen < generacionDeRegion.get(r)) generacionDeRegion.set(r, gen);
    }
  }
  const regiones = csv('regions').filter((r) => regionesConPokedex.has(r.id));
  const tRegion = regiones.map((r) => {
    const nombre = compRegiones[r.identifier];
    if (!nombre) throw new Error(`Falta el nombre en español de la región "${r.identifier}" en complementos/regiones.json`);
    return [entero(r.id), nombre, generacionDeRegion.get(r.id)];
  });

  // ── 3. pokedex_regional (sub-Pokédex de cada región) ───────────────────
  const prosaPokedex = porIdioma(csv('pokedex_prose'), 'pokedex_id', 'local_language_id', ORDEN_ES_EN);
  const tPokedex = pokedexes.map((p) => {
    const prosa = prosaPokedex.get(p.id);
    if (!prosa) throw new Error(`La Pokédex ${p.identifier} no tiene nombre`);
    return [entero(p.id), entero(p.region_id), limpiarTexto(prosa.name), limpiarTexto(prosa.description)];
  });
  const idsPokedex = new Set(tPokedex.map((p) => p[0]));

  // ── 4. tipo ────────────────────────────────────────────────────────────
  // Solo los 18 tipos reales (se excluyen "???", "Sombra" y "Astral", que ningún Pokémon ni ataque normal usa).
  const nombresTipo = porIdioma(csv('type_names'), 'type_id', 'local_language_id', ORDEN_ES_EN);
  const tipos = csv('types').filter((t) => entero(t.id) <= 18);
  const tTipo = tipos.map((t) => [entero(t.id), nombresTipo.get(t.id).name]);
  const idsTipo = new Set(tTipo.map((t) => t[0]));

  // ── 4b. genero (catálogo) ──────────────────────────────────────────────
  // La fuente guarda en cada especie la proporción de hembras en octavos (gender_rate):
  // -1 = sin género, 0 = solo machos, 8 = solo hembras y de 1 a 7, de los dos.
  const tGenero = [
    [GENERO.MACHO, 'Solo macho', 'Todos los ejemplares de la especie son machos'],
    [GENERO.HEMBRA, 'Solo hembra', 'Todos los ejemplares de la especie son hembras'],
    [GENERO.AMBOS, 'Macho y hembra', 'La especie tiene ejemplares machos y hembras'],
    [GENERO.SIN_GENERO, 'Sin género', 'Los ejemplares de la especie no tienen género'],
  ];
  const generoDeTasa = (tasa) => ({ '-1': GENERO.SIN_GENERO, 0: GENERO.MACHO, 8: GENERO.HEMBRA }[tasa] || GENERO.AMBOS);

  // ── 5. especie ─────────────────────────────────────────────────────────
  const especies = csv('pokemon_species');
  const pokemones = csv('pokemon');
  const formas = csv('pokemon_forms');
  const nombresEspecie = csv('pokemon_species_names');
  const nombreEs = porIdioma(nombresEspecie, 'pokemon_species_id', 'local_language_id', ORDEN_ES_EN);
  const nombreJa = porIdioma(nombresEspecie, 'pokemon_species_id', 'local_language_id', [IDIOMA.JAPONES_KANA]);
  const nombreRomaji = porIdioma(nombresEspecie, 'pokemon_species_id', 'local_language_id', [IDIOMA.JAPONES_ROMAJI]);
  const generoEs = porIdioma(nombresEspecie, 'pokemon_species_id', 'local_language_id', ORDEN_ES, (f) => f.genus !== '');
  const generoEn = porIdioma(nombresEspecie, 'pokemon_species_id', 'local_language_id', [IDIOMA.INGLES], (f) => f.genus !== '');

  // Descripción: la del juego más reciente que la tenga en español; si no hay, complemento; si no, inglés.
  const descripcion = { es: new Map(), en: new Map() };
  for (const f of csv('pokemon_species_flavor_text')) {
    const version = entero(f.version_id);
    let destino = null;
    let prioridad = 0;
    if (f.language_id === ORDEN_ES[0]) { destino = descripcion.es; prioridad = 2; }
    else if (f.language_id === ORDEN_ES[1]) { destino = descripcion.es; prioridad = 1; }
    else if (f.language_id === IDIOMA.INGLES) { destino = descripcion.en; prioridad = 1; }
    if (!destino) continue;
    const previa = destino.get(f.species_id);
    if (!previa || version > previa.version || (version === previa.version && prioridad > previa.prioridad)) {
      destino.set(f.species_id, { version, prioridad, texto: f.flavor_text });
    }
  }

  // Región de origen de la especie: la región principal de su generación, salvo que haya
  // debutado en un juego ambientado en otra región nacida en esa misma generación (Hisui).
  const pokemonPorId = new Map(pokemones.map((p) => [p.id, p]));
  // Forma principal de cada pokémon: la que la fuente marca como predeterminada. Unos pocos
  // pokémon (los modos de montura de Koraidon y Miraidon) no marcan ninguna: se toma la primera.
  const idFormaPrincipal = new Map(); // pokemon → id de su forma principal
  {
    const porPokemon = new Map();
    for (const f of formas) {
      if (!porPokemon.has(f.pokemon_id)) porPokemon.set(f.pokemon_id, []);
      porPokemon.get(f.pokemon_id).push(f);
    }
    for (const [pokemon, lista] of porPokemon) {
      const marcada = lista.find((f) => f.is_default === '1');
      const primera = [...lista].sort((a, b) => entero(a.form_order) - entero(b.form_order) || entero(a.id) - entero(b.id))[0];
      idFormaPrincipal.set(pokemon, (marcada || primera).id);
    }
  }
  const esFormaPrincipal = (f) => idFormaPrincipal.get(f.pokemon_id) === f.id;

  const grupoDeDebut = new Map(); // especie → grupo de versión en que apareció su forma base
  for (const f of formas) {
    const p = pokemonPorId.get(f.pokemon_id);
    if (p.is_default === '1' && esFormaPrincipal(f)) grupoDeDebut.set(p.species_id, f.introduced_in_version_group_id);
  }
  const regionPrincipal = new Map(generaciones.map((g) => [g.id, g.main_region_id]));
  function regionDeEspecie(e) {
    const regionesDebut = regionesDeGrupo.get(grupoDeDebut.get(e.id)) || [];
    if (regionesDebut.length === 1) {
      const r = regionesDebut[0];
      if (regionesConPokedex.has(r) && generacionDeRegion.get(r) === entero(e.generation_id)) return entero(r);
    }
    return entero(regionPrincipal.get(e.generation_id));
  }

  let sinCategoriaEs = 0;
  let sinDescripcionEs = 0;
  const tEspecie = especies.map((e) => {
    const comp = compEspecies[e.id] || {};
    let categoria = generoEs.has(e.id) ? generoEs.get(e.id).genus : comp.categoria;
    if (!categoria) { categoria = generoEn.has(e.id) ? generoEn.get(e.id).genus : null; sinCategoriaEs++; }
    let desc = descripcion.es.has(e.id) ? descripcion.es.get(e.id).texto : comp.descripcion;
    if (!desc) { desc = descripcion.en.has(e.id) ? descripcion.en.get(e.id).texto : null; sinDescripcionEs++; }
    return [
      entero(e.id),
      nombreEs.get(e.id).name,
      nombreJa.get(e.id).name,
      nombreRomaji.get(e.id).name,
      limpiarTexto(categoria),
      limpiarTexto(desc),
      regionDeEspecie(e),
      generoDeTasa(e.gender_rate),
      booleano(e.is_legendary),
      booleano(e.is_mythical),
    ];
  });
  if (sinCategoriaEs) aviso(`${sinCategoriaEs} especies no tienen categoría en español en la fuente: se dejó en inglés.`);
  if (sinDescripcionEs) aviso(`${sinDescripcionEs} especies no tienen descripción en español en la fuente: se dejó en inglés.`);
  const nombreDeEspecie = new Map(tEspecie.map((e) => [String(e[0]), e[1]]));

  // ── 6. numero_regional ─────────────────────────────────────────────────
  const tNumeroRegional = csv('pokemon_dex_numbers')
    .filter((n) => idsPokedex.has(entero(n.pokedex_id)))
    .map((n) => [entero(n.pokedex_id), entero(n.species_id), entero(n.pokedex_number)]);

  // ── 6b. metodo_evolucion, objeto y evolucion ───────────────────────────
  // Cada especie evoluciona de una sola (evolves_from_species_id). Cuando la fuente trae varias
  // maneras de lograrlo (según el juego o la forma regional: el Sandslash de Alola evoluciona con
  // Piedra Hielo), se toma la predeterminada del juego más antiguo, que es la manera original.
  // De las condiciones se guardan el método, el nivel mínimo y el objeto (usado o equipado);
  // la amistad, la hora del día o el lugar quedan fuera del modelo.
  const compEvoluciones = json('evoluciones.json');
  const tMetodoEvolucion = Object.entries(compEvoluciones.metodos).map(([id, nombre]) => [entero(id), nombre]).sort((a, b) => a[0] - b[0]);
  const idsMetodo = new Set(tMetodoEvolucion.map((m) => m[0]));
  const evolucionElegida = new Map(); // especie → fila de pokemon_evolution
  const ordenEvolucion = (f) => [f.is_default === '1' ? 0 : 1, entero(f.version_group_id), entero(f.id)];
  const antes = (a, b) => { for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k]; return false; };
  for (const f of csv('pokemon_evolution')) {
    const previa = evolucionElegida.get(f.evolved_species_id);
    if (!previa || antes(ordenEvolucion(f), ordenEvolucion(previa))) evolucionElegida.set(f.evolved_species_id, f);
  }
  const tEvolucion = [];
  const objetosDeEvolucion = new Set();
  for (const e of especies.filter((x) => x.evolves_from_species_id !== '')) {
    const f = evolucionElegida.get(e.id);
    const metodo = f ? entero(f.evolution_trigger_id) : 1;
    if (!idsMetodo.has(metodo)) throw new Error(`Falta el nombre del método de evolución ${metodo} en complementos/evoluciones.json`);
    const objeto = f ? (entero(f.trigger_item_id) || entero(f.held_item_id)) : null;
    if (objeto) objetosDeEvolucion.add(objeto);
    tEvolucion.push([entero(e.id), entero(e.evolves_from_species_id), metodo, f ? entero(f.minimum_level) : null, objeto]);
  }
  const nombresObjeto = porIdioma(csv('item_names'), 'item_id', 'local_language_id', ORDEN_ES_EN);
  const tObjeto = [...objetosDeEvolucion].sort((a, b) => a - b).map((id) => {
    const fila = nombresObjeto.get(String(id));
    if (!fila) throw new Error(`El objeto ${id} no tiene nombre en la fuente`);
    return [id, limpiarTexto(fila.name)];
  });

  // ── 7. pokemon (cada variante con estadísticas propias) ────────────────
  const estadisticas = new Map(); // pokemon → {1..6: valor}
  for (const s of csv('pokemon_stats')) {
    if (!estadisticas.has(s.pokemon_id)) estadisticas.set(s.pokemon_id, {});
    estadisticas.get(s.pokemon_id)[s.stat_id] = entero(s.base_stat);
  }
  const esGigamax = (identificador) => /-gmax$/.test(identificador);
  const tPokemon = pokemones.map((p) => {
    const st = estadisticas.get(p.id);
    if (!st || [1, 2, 3, 4, 5, 6].some((k) => st[k] === undefined)) throw new Error(`Faltan estadísticas del pokémon ${p.identifier}`);
    const altura = entero(p.height) > 0 ? entero(p.height) / 10 : null; // decímetros → metros
    // Los juegos muestran "???" como peso de las formas Gigamax y de Eternatus Dinamax Infinito;
    // la fuente lo guarda como 0 o 10000. Se deja NULL (desconocido).
    const pesoDesconocido = entero(p.weight) === 0 || (esGigamax(p.identifier) && entero(p.weight) === 10000);
    const peso = pesoDesconocido ? null : entero(p.weight) / 10; // hectogramos → kilogramos
    return [entero(p.id), entero(p.species_id), booleano(p.is_default), altura, peso, st[1], st[2], st[3], st[4], st[5], st[6]];
  });

  // ── 8. categoria_forma y 9. forma ──────────────────────────────────────
  const nombresForma = csv('pokemon_form_names');
  const nombreFormaEs = porIdioma(nombresForma, 'pokemon_form_id', 'local_language_id', ORDEN_ES, (f) => f.form_name !== '');
  const nombreFormaEn = porIdioma(nombresForma, 'pokemon_form_id', 'local_language_id', [IDIOMA.INGLES], (f) => f.form_name !== '');

  // Se excluye la única forma cuyo tipo no existe en los juegos actuales (Arceus tipo "???").
  const tiposDeForma = new Map(); // forma → [{slot, tipo}]
  for (const t of csv('pokemon_form_types')) {
    if (!tiposDeForma.has(t.pokemon_form_id)) tiposDeForma.set(t.pokemon_form_id, []);
    tiposDeForma.get(t.pokemon_form_id).push({ posicion: entero(t.slot), tipo: entero(t.type_id) });
  }
  const formasValidas = formas.filter((f) => {
    const propios = tiposDeForma.get(f.id);
    if (propios && propios.some((t) => !idsTipo.has(t.tipo))) {
      aviso(`Se excluyó la forma "${f.identifier}" porque su tipo no es uno de los 18 tipos.`);
      return false;
    }
    return true;
  });

  // Nombre en español que ya tienen otras formas con el mismo identificador de forma
  // (p. ej. los motivos de Scatterbug se llaman igual que los de Vivillon).
  const nombresPorIdentificador = new Map();
  for (const f of formasValidas) {
    if (!f.form_identifier || !nombreFormaEs.has(f.id)) continue;
    if (!nombresPorIdentificador.has(f.form_identifier)) nombresPorIdentificador.set(f.form_identifier, new Set());
    nombresPorIdentificador.get(f.form_identifier).add(nombreFormaEs.get(f.id).form_name);
  }
  const formasDeEspecie = new Map(); // especie → [formas]
  for (const f of formasValidas) {
    const especie = pokemonPorId.get(f.pokemon_id).species_id;
    if (!formasDeEspecie.has(especie)) formasDeEspecie.set(especie, []);
    formasDeEspecie.get(especie).push(f);
  }

  const sinTraduccion = [];
  /** Nombre en español de una forma a partir de su identificador de forma dentro de una especie. */
  function nombrePorIdentificador(identForma, especie, forma) {
    if (forma && nombreFormaEs.has(forma.id)) return nombreFormaEs.get(forma.id).form_name;
    if (compFormas.por_identificador_de_forma[identForma]) return compFormas.por_identificador_de_forma[identForma];
    const hermana = (formasDeEspecie.get(especie) || []).find((f) => f.form_identifier === identForma && nombreFormaEs.has(f.id));
    if (hermana) return nombreFormaEs.get(hermana.id).form_name;
    const candidatos = nombresPorIdentificador.get(identForma);
    if (candidatos && candidatos.size === 1) return [...candidatos][0];
    return null;
  }

  const identificadorDeEspecie = new Map(especies.map((e) => [e.id, e.identifier]));
  const tipoPorIdentificador = new Map(tipos.map((t) => [t.identifier, t.id]));

  function nombreDeForma(f) {
    const ident = f.form_identifier;
    const especie = pokemonPorId.get(f.pokemon_id).species_id;
    if (!ident) return 'Forma base';
    if (compFormas.por_identificador[f.identifier]) return compFormas.por_identificador[f.identifier];

    // Lo que sigue al nombre de la especie en el identificador completo:
    // "tatsugiri-curly-mega" → "curly-mega", "toxtricity-amped-gmax" → "amped-gmax"
    const prefijo = `${identificadorDeEspecie.get(especie)}-`;
    const resto = f.identifier.startsWith(prefijo) ? f.identifier.slice(prefijo.length) : ident;

    // Megaevoluciones: "Mega-Charizard X", "Mega-Tatsugiri (Forma Curvada)"
    if (f.is_mega === '1') {
      if (nombreFormaEs.has(f.id)) return nombreFormaEs.get(f.id).form_name;
      // Puede ser "mega", "mega-x", "curly-mega" o "male-mega"
      const m = resto.match(/^(?:(.+)-)?mega(?:-(.+))?$/);
      if (m) {
        let nombre = `Mega-${nombreDeEspecie.get(especie)}`;
        const letra = m[2] && /^[xyz]$/.test(m[2]) ? m[2] : null;
        const calificador = m[1] || (letra ? null : m[2]);
        if (letra) nombre += ` ${letra.toUpperCase()}`;
        if (calificador) {
          const base = nombrePorIdentificador(calificador, especie, null);
          nombre += ` (${base || calificador})`;
          if (!base) sinTraduccion.push(f.identifier);
        }
        return nombre;
      }
    }

    // Gigamax: "Gigamax", "Gigamax (Estilo Brusco)"
    const g = resto.match(/^(?:(.+)-)?gmax$/);
    if (g) {
      if (!g[1]) return 'Gigamax';
      const base = nombrePorIdentificador(g[1], especie, null);
      if (!base) sinTraduccion.push(f.identifier);
      return `Gigamax (${base || g[1]})`;
    }

    // Alcremie: crema + confite ("Crema de Vainilla · Confite Fresa")
    for (const [sufijo, confite] of Object.entries(compFormas.confites_alcremie)) {
      if (ident.endsWith(`-${sufijo}`)) {
        const crema = ident.slice(0, -sufijo.length - 1);
        const conFresa = (formasDeEspecie.get(especie) || []).find((x) => x.form_identifier === `${crema}-strawberry-sweet`);
        if (conFresa && nombreFormaEs.has(conFresa.id)) return `${nombreFormaEs.get(conFresa.id).form_name} · ${confite}`;
      }
    }

    // Minior: las formas meteorito solo se distinguen por el color del núcleo que llevan dentro
    const meteorito = ident.match(/^(.+)-meteor$/);
    if (meteorito && nombreFormaEs.has(f.id)) {
      const nucleo = nombrePorIdentificador(meteorito[1], especie, null);
      if (nucleo) return `${nombreFormaEs.get(f.id).form_name} (${nucleo})`;
    }

    // Arceus y Silvally: una forma por tipo. Se nombra con el nombre del tipo de nuestra tabla
    // para que coincida con la variante de español elegida ("Tipo Insecto" / "Tipo Bicho").
    if (tipoPorIdentificador.has(ident) && nombreFormaEs.has(f.id) && /^Tipo:? /.test(nombreFormaEs.get(f.id).form_name)) {
      return `Tipo ${nombresTipo.get(tipoPorIdentificador.get(ident)).name}`;
    }

    const nombre = nombrePorIdentificador(ident, especie, f);
    if (nombre) return nombre;
    sinTraduccion.push(f.identifier);
    return nombreFormaEn.has(f.id) ? nombreFormaEn.get(f.id).form_name : ident;
  }

  function categoriaDeForma(f) {
    const ident = f.form_identifier;
    const p = pokemonPorId.get(f.pokemon_id);
    if (f.is_mega === '1') return CATEGORIA_FORMA.MEGA;
    if (/(^|-)gmax$/.test(ident)) return CATEGORIA_FORMA.GIGAMAX;
    // Formas regionales: Alola, Galar, Hisui o Paldea (las "gorras" de Pikachu no lo son)
    if (/(^|-)(alola|galar|hisui|paldea)(-|$)/.test(ident) && !/cap$/.test(ident)) return CATEGORIA_FORMA.REGIONAL;
    if (p.is_default === '1' && esFormaPrincipal(f)) return CATEGORIA_FORMA.BASE;
    return CATEGORIA_FORMA.ALTERNATIVA;
  }

  const tCategoriaForma = NOMBRES_CATEGORIA_FORMA.map((c) => [...c]);
  const tForma = formasValidas.map((f) => [
    entero(f.id), entero(f.pokemon_id), nombreDeForma(f), categoriaDeForma(f), esFormaPrincipal(f) ? 1 : 0,
  ]);
  if (sinTraduccion.length) aviso(`${sinTraduccion.length} formas sin nombre en español (quedaron en inglés): ${sinTraduccion.slice(0, 15).join(', ')}${sinTraduccion.length > 15 ? '…' : ''}`);

  // ── 10. forma_tipo ─────────────────────────────────────────────────────
  // Los tipos se guardan por forma: casi todas heredan los del pokémon, pero las formas de
  // Arceus y Silvally cambian de tipo, así que el tipo depende de la forma y no del pokémon.
  const tiposDePokemon = new Map();
  for (const t of csv('pokemon_types')) {
    if (!tiposDePokemon.has(t.pokemon_id)) tiposDePokemon.set(t.pokemon_id, []);
    tiposDePokemon.get(t.pokemon_id).push({ posicion: entero(t.slot), tipo: entero(t.type_id) });
  }
  const tFormaTipo = [];
  for (const f of formasValidas) {
    const lista = tiposDeForma.get(f.id) || tiposDePokemon.get(f.pokemon_id);
    if (!lista || lista.length === 0) throw new Error(`La forma ${f.identifier} no tiene tipos`);
    for (const t of [...lista].sort((a, b) => a.posicion - b.posicion)) tFormaTipo.push([entero(f.id), t.posicion, t.tipo]);
  }

  // ── 11. imagen y 12. voz (rutas de archivos) ───────────────────────────
  const listadoSprites = new Set(fs.readFileSync(path.join(DIR_LISTADOS, 'sprites.txt'), 'utf8').split(/\r?\n/).filter(Boolean));
  const listadoVoces = new Set(fs.readFileSync(path.join(DIR_LISTADOS, 'voces.txt'), 'utf8').split(/\r?\n/).filter(Boolean));
  const multimedia = []; // { repositorio, origen, destino }

  /** Nombres de archivo posibles para una forma dentro del repositorio de sprites. */
  function candidatosImagen(f) {
    const p = pokemonPorId.get(f.pokemon_id);
    const lista = [];
    if (esFormaPrincipal(f)) lista.push(`${p.id}.png`);
    if (f.form_identifier) {
      lista.push(`${p.id}-${f.form_identifier}.png`);
      lista.push(`${p.species_id}-${f.form_identifier}.png`);
    }
    return lista;
  }
  function buscarImagen(f, carpeta) {
    for (const archivo of candidatosImagen(f)) if (listadoSprites.has(carpeta + archivo)) return carpeta + archivo;
    return null;
  }

  const imagenDeForma = new Map(); // forma → { normal, variocolor } (rutas locales)
  const estadisticaEstilos = {};
  const pendientes = [];
  for (const f of formasValidas) {
    // Se prefiere el estilo que tenga las dos versiones (normal y variocolor) para que coincidan.
    let elegido = null;
    for (const estilo of ESTILOS_IMAGEN) {
      const normal = buscarImagen(f, estilo.normal);
      const vario = buscarImagen(f, estilo.variocolor);
      if (normal && vario) { elegido = { estilo: estilo.clave, normal, vario }; break; }
    }
    if (!elegido) {
      for (const estilo of ESTILOS_IMAGEN) {
        const normal = buscarImagen(f, estilo.normal);
        if (normal) { elegido = { estilo: estilo.clave, normal, vario: null }; break; }
      }
    }
    if (!elegido) { pendientes.push(f); continue; }
    estadisticaEstilos[elegido.estilo] = (estadisticaEstilos[elegido.estilo] || 0) + 1;
    const rutas = { normal: `media/imagenes/normal/${f.id}.png`, variocolor: null };
    multimedia.push({ repositorio: 'sprites', origen: elegido.normal, destino: rutas.normal });
    if (elegido.vario) {
      rutas.variocolor = `media/imagenes/variocolor/${f.id}.png`;
      multimedia.push({ repositorio: 'sprites', origen: elegido.vario, destino: rutas.variocolor });
    }
    imagenDeForma.set(f.id, rutas);
  }
  // Formas sin imagen propia (su aspecto es igual al de la forma principal): comparten su imagen.
  const formaPrincipalDePokemon = new Map();
  for (const f of formasValidas) if (esFormaPrincipal(f)) formaPrincipalDePokemon.set(f.pokemon_id, f);
  const pokemonPrincipalDeEspecie = new Map();
  for (const p of pokemones) if (p.is_default === '1') pokemonPrincipalDeEspecie.set(p.species_id, p);
  let compartidas = 0;
  const sinImagen = [];
  for (const f of pendientes) {
    const p = pokemonPorId.get(f.pokemon_id);
    const opciones = [formaPrincipalDePokemon.get(p.id), formaPrincipalDePokemon.get(pokemonPrincipalDeEspecie.get(p.species_id).id)];
    const origen = opciones.find((o) => o && imagenDeForma.has(o.id));
    if (origen) { imagenDeForma.set(f.id, imagenDeForma.get(origen.id)); compartidas++; } else sinImagen.push(f.identifier);
  }
  if (compartidas) aviso(`${compartidas} formas no tienen ilustración propia (se ven igual que la forma principal) y comparten su imagen.`);
  if (sinImagen.length) aviso(`${sinImagen.length} formas quedaron sin imagen: ${sinImagen.join(', ')}`);

  const tImagen = [];
  let sinVariocolor = 0;
  for (const f of formasValidas) {
    const rutas = imagenDeForma.get(f.id);
    if (!rutas) continue;
    tImagen.push([entero(f.id), 0, rutas.normal]);
    if (rutas.variocolor) tImagen.push([entero(f.id), 1, rutas.variocolor]); else sinVariocolor++;
  }
  if (sinVariocolor) aviso(`${sinVariocolor} formas no tienen imagen variocolor en la fuente.`);

  const tVoz = [];
  for (const p of pokemones) {
    const actual = `${CARPETA_VOZ.actual}${p.id}.ogg`;
    const clasica = `${CARPETA_VOZ.clasica}${p.id}.ogg`;
    if (listadoVoces.has(actual)) {
      const destino = `media/voces/actual/${p.id}.ogg`;
      tVoz.push([entero(p.id), 0, destino]);
      multimedia.push({ repositorio: 'voces', origen: actual, destino });
    }
    if (listadoVoces.has(clasica)) {
      const destino = `media/voces/clasica/${p.id}.ogg`;
      tVoz.push([entero(p.id), 1, destino]);
      multimedia.push({ repositorio: 'voces', origen: clasica, destino });
    }
  }

  // ── 13. categoria_ataque y 14. ataque ──────────────────────────────────
  const prosaCategoria = porIdioma(csv('move_damage_class_prose'), 'move_damage_class_id', 'local_language_id', ORDEN_ES_EN);
  const tCategoriaAtaque = [...prosaCategoria.entries()]
    .map(([id, f]) => [entero(id), capitalizar(f.name)])
    .sort((a, b) => a[0] - b[0]);

  // Se excluyen los 18 "ataques sombra" (id ≥ 10000) de los juegos derivados Colosseum/XD.
  const ataques = csv('moves').filter((m) => entero(m.id) < 10000);
  const nombresAtaque = porIdioma(csv('move_names'), 'move_id', 'local_language_id', ORDEN_ES_EN);
  const tAtaque = ataques.map((m) => {
    if (!idsTipo.has(entero(m.type_id))) throw new Error(`El ataque ${m.identifier} tiene un tipo desconocido`);
    return [
      entero(m.id), nombresAtaque.get(m.id).name, entero(m.type_id), entero(m.damage_class_id),
      // En los ataques más recientes la fuente usa 0 para "sin valor": se guarda como NULL,
      // igual que el resto (ataques de estado sin potencia, ataques que nunca fallan).
      entero(m.power) || null, entero(m.accuracy) || null, entero(m.pp), entero(m.generation_id),
    ];
  });
  const idsAtaque = new Set(tAtaque.map((a) => a[0]));

  // ── 15. pokemon_ataque ─────────────────────────────────────────────────
  // "Todos los ataques que puede aprender en cualquier juego": se toma cada pareja
  // (pokémon, ataque) una sola vez, sin importar juego, nivel ni método.
  const ataquesDePokemon = new Map(); // pokemon → Set(ataques)
  {
    const texto = fs.readFileSync(path.join(DIR_CSV, 'pokemon_moves.csv'), 'utf8');
    let inicio = texto.indexOf('\n') + 1; // se salta el encabezado: pokemon_id,version_group_id,move_id,...
    while (inicio < texto.length) {
      let fin = texto.indexOf('\n', inicio);
      if (fin === -1) fin = texto.length;
      const c1 = texto.indexOf(',', inicio);
      const c2 = texto.indexOf(',', c1 + 1);
      const c3 = texto.indexOf(',', c2 + 1);
      if (c1 !== -1 && c3 !== -1 && c3 < fin) {
        const pokemon = parseInt(texto.slice(inicio, c1), 10);
        const ataque = parseInt(texto.slice(c2 + 1, c3), 10);
        if (idsAtaque.has(ataque)) {
          if (!ataquesDePokemon.has(pokemon)) ataquesDePokemon.set(pokemon, new Set());
          ataquesDePokemon.get(pokemon).add(ataque);
        }
      }
      inicio = fin + 1;
    }
  }
  // Las variantes sin lista propia en la fuente (Gigamax y megaevoluciones recientes) usan
  // en combate los mismos ataques que el pokémon principal de su especie: se los heredamos.
  let heredados = 0;
  const tPokemonAtaque = [];
  for (const p of pokemones) {
    const id = entero(p.id);
    let lista = ataquesDePokemon.get(id);
    if (!lista) {
      const principal = pokemonPrincipalDeEspecie.get(p.species_id);
      lista = ataquesDePokemon.get(entero(principal.id));
      if (lista) heredados++;
    }
    if (!lista) { aviso(`El pokémon ${p.identifier} no tiene ataques en la fuente.`); continue; }
    for (const a of [...lista].sort((x, y) => x - y)) tPokemonAtaque.push([id, a]);
  }
  if (heredados) aviso(`${heredados} variantes (Gigamax y megas recientes) no traen lista de ataques y heredan la del pokémon principal de su especie.`);

  // ── 16. habilidad y 17. pokemon_habilidad ──────────────────────────────
  // Solo las habilidades de la saga principal (la fuente trae también las de juegos derivados).
  const compHabilidades = json('habilidades.json');
  const habilidades = csv('abilities').filter((a) => a.is_main_series === '1' && entero(a.id) < 10000);
  const nombresHabilidad = porIdioma(csv('ability_names'), 'ability_id', 'local_language_id', ORDEN_ES);
  // Descripción: la del grupo de versiones más reciente que la tenga en español
  const descripcionHabilidad = new Map();
  for (const f of csv('ability_flavor_text')) {
    const prioridad = f.language_id === ORDEN_ES[0] ? 2 : f.language_id === ORDEN_ES[1] ? 1 : 0;
    if (!prioridad) continue;
    const version = entero(f.version_group_id);
    const previa = descripcionHabilidad.get(f.ability_id);
    if (!previa || version > previa.version || (version === previa.version && prioridad > previa.prioridad)) {
      descripcionHabilidad.set(f.ability_id, { version, prioridad, texto: f.flavor_text });
    }
  }
  let habilidadesSinDescripcion = 0;
  let habilidadesConNombreIngles = 0;
  const tHabilidad = habilidades.map((a) => {
    const propio = nombresHabilidad.get(a.id);
    const nombre = compHabilidades.nombres[a.id] || (propio && propio.name);
    if (!nombre) throw new Error(`La habilidad ${a.identifier} no tiene nombre en español: agrégalo a complementos/habilidades.json`);
    if (!propio) habilidadesConNombreIngles++;
    let desc = descripcionHabilidad.has(a.id) ? descripcionHabilidad.get(a.id).texto : compHabilidades.descripciones[a.id];
    if (!descripcionHabilidad.has(a.id)) habilidadesSinDescripcion++;
    if (!desc) desc = null;
    return [entero(a.id), nombre, limpiarTexto(desc), entero(a.generation_id)];
  });
  if (habilidadesSinDescripcion) aviso(`${habilidadesSinDescripcion} habilidades no tienen descripción en español en la fuente: se usó la traducción propia de complementos/habilidades.json.`);
  if (habilidadesConNombreIngles) aviso(`${habilidadesConNombreIngles} habilidades no tienen nombre en español en la fuente y conservan el nombre en inglés.`);
  const idsHabilidad = new Set(tHabilidad.map((h) => h[0]));

  const habilidadesDePokemon = new Map(); // pokemon → [[habilidad, es_oculta]]
  for (const r of csv('pokemon_abilities')) {
    if (!idsHabilidad.has(entero(r.ability_id))) continue;
    if (!habilidadesDePokemon.has(r.pokemon_id)) habilidadesDePokemon.set(r.pokemon_id, []);
    habilidadesDePokemon.get(r.pokemon_id).push([entero(r.ability_id), booleano(r.is_hidden), entero(r.slot)]);
  }
  // Las megaevoluciones más recientes no traen sus habilidades en la fuente: heredan las del
  // pokémon principal de su especie, igual que los ataques.
  let habilidadesHeredadas = 0;
  const tPokemonHabilidad = [];
  for (const p of pokemones) {
    let lista = habilidadesDePokemon.get(p.id);
    if (!lista) {
      lista = habilidadesDePokemon.get(pokemonPrincipalDeEspecie.get(p.species_id).id);
      if (lista) habilidadesHeredadas++;
    }
    if (!lista) { aviso(`El pokémon ${p.identifier} no tiene habilidades en la fuente.`); continue; }
    for (const [habilidad, oculta] of [...lista].sort((x, y) => x[2] - y[2])) tPokemonHabilidad.push([entero(p.id), habilidad, oculta]);
  }
  if (habilidadesHeredadas) aviso(`${habilidadesHeredadas} megaevoluciones recientes no traen sus habilidades y heredan las del pokémon principal de su especie.`);

  // ───────────────────────────── resultado ─────────────────────────────
  const tablas = {
    generacion: { columnas: ['id_generacion', 'nombre'], filas: tGeneracion },
    region: { columnas: ['id_region', 'nombre', 'id_generacion'], filas: tRegion },
    pokedex_regional: { columnas: ['id_pokedex', 'id_region', 'nombre', 'descripcion'], filas: tPokedex },
    tipo: { columnas: ['id_tipo', 'nombre'], filas: tTipo },
    genero: { columnas: ['id_genero', 'nombre', 'descripcion'], filas: tGenero },
    especie: {
      columnas: ['numero_nacional', 'nombre', 'nombre_japones', 'nombre_romaji', 'categoria', 'descripcion', 'id_region', 'id_genero', 'es_legendario', 'es_mitico'],
      filas: tEspecie,
    },
    numero_regional: { columnas: ['id_pokedex', 'numero_nacional', 'numero_regional'], filas: tNumeroRegional },
    metodo_evolucion: { columnas: ['id_metodo_evolucion', 'nombre'], filas: tMetodoEvolucion },
    objeto: { columnas: ['id_objeto', 'nombre'], filas: tObjeto },
    evolucion: { columnas: ['numero_evolucion', 'numero_preevolucion', 'id_metodo_evolucion', 'nivel_minimo', 'id_objeto'], filas: tEvolucion },
    pokemon: {
      columnas: ['id_pokemon', 'numero_nacional', 'es_principal', 'altura_m', 'peso_kg', 'ps_base', 'ataque_base', 'defensa_base', 'ataque_especial_base', 'defensa_especial_base', 'velocidad_base'],
      filas: tPokemon,
    },
    categoria_forma: { columnas: ['id_categoria_forma', 'nombre'], filas: tCategoriaForma },
    forma: { columnas: ['id_forma', 'id_pokemon', 'nombre', 'id_categoria_forma', 'es_principal'], filas: tForma },
    forma_tipo: { columnas: ['id_forma', 'posicion', 'id_tipo'], filas: tFormaTipo },
    imagen: { columnas: ['id_forma', 'es_variocolor', 'ruta'], filas: tImagen },
    voz: { columnas: ['id_pokemon', 'es_clasica', 'ruta'], filas: tVoz },
    categoria_ataque: { columnas: ['id_categoria_ataque', 'nombre'], filas: tCategoriaAtaque },
    ataque: {
      columnas: ['id_ataque', 'nombre', 'id_tipo', 'id_categoria_ataque', 'potencia', 'precision_pct', 'pp', 'id_generacion'],
      filas: tAtaque,
    },
    pokemon_ataque: { columnas: ['id_pokemon', 'id_ataque'], filas: tPokemonAtaque },
    habilidad: { columnas: ['id_habilidad', 'nombre', 'descripcion', 'id_generacion'], filas: tHabilidad },
    pokemon_habilidad: { columnas: ['id_pokemon', 'id_habilidad', 'es_oculta'], filas: tPokemonHabilidad },
    // La auditoría empieza vacía: la llenan los triggers cuando se crea, cambia o borra algo
    auditoria: { columnas: ['id_auditoria', 'fecha', 'usuario_bd', 'responsable', 'accion', 'tabla', 'id_registro', 'descripcion'], filas: [] },
  };

  return { tablas, multimedia, avisos, variante, estadisticaEstilos };
}

module.exports = { construirTablas, plegar, CATEGORIA_FORMA, GENERO };
