'use strict';
/**
 * VALIDACIÓN: antes de generar el SQL se comprueba en memoria que los datos cumplen
 * las mismas reglas que impone el esquema. Si algo falla, el proceso se detiene y
 * MySQL ni siquiera se toca.
 *
 * Las reglas estructurales (columnas, tipos, nulos, claves primarias, únicas y foráneas)
 * no están escritas aquí: se leen del propio sql/01_esquema.sql (etl/lib/esquema.js).
 * Las reglas CHECK y las del modelo que SQL no puede declarar sí se repiten más abajo,
 * porque son condiciones y no listas de columnas.
 */
const { plegar } = require('./transformar');
const { leerEsquema } = require('./esquema');

/** Reglas de integridad de cada tabla, tal como las declara sql/01_esquema.sql. */
function reglasDelEsquema(esquema = leerEsquema()) {
  const reglas = {};
  for (const t of esquema.tablas) {
    const de = (clase) => t.restricciones.filter((r) => r.clase === clase);
    reglas[t.nombre] = {
      pk: de('PRIMARY KEY')[0].columnas,
      // Las claves únicas con expresión (un solo principal) se validan aparte, como reglas del modelo
      unicas: de('UNIQUE').filter((r) => r.expresiones.length === 0).map((r) => r.columnas),
      exactas: t.columnas.filter((c) => c.binaria).map((c) => c.nombre),
      fk: de('FOREIGN KEY').map((r) => [r.columnas[0], r.tablaPadre, r.columnasPadre[0]]),
    };
  }
  return reglas;
}
const REGLAS = reglasDelEsquema();

/** Dice por qué un valor no cabe en su columna, o null si cabe. */
function noCabe(columna, valor) {
  if (valor === null || valor === undefined) return columna.nulo ? null : 'es nulo';
  switch (columna.clase) {
    case 'texto':
      if (typeof valor !== 'string') return 'no es un texto';
      return [...valor].length > columna.largo ? `mide ${[...valor].length} caracteres` : null;
    case 'entero':
      return Number.isInteger(valor) && valor >= columna.minimo && valor <= columna.maximo ? null : `está fuera de ${columna.minimo}..${columna.maximo}`;
    case 'booleano':
      return valor === 0 || valor === 1 ? null : 'no es 0 ni 1';
    case 'decimal': {
      if (typeof valor !== 'number' || !Number.isFinite(valor)) return 'no es un número';
      const escala = 10 ** columna.decimales;
      if (Math.abs(Math.round(valor * escala) / escala - valor) > 1e-9) return `tiene más de ${columna.decimales} decimales`;
      return Math.abs(valor) <= columna.maximo + 1e-9 ? null : `supera ${columna.maximo}`;
    }
    default:
      return null;
  }
}

function validar(tablas) {
  const errores = [];
  const esquema = leerEsquema();
  const indice = (tabla, col) => tablas[tabla].columnas.indexOf(col);

  // ── Columnas y tipos: los datos deben caber en lo que declara el esquema ──
  for (const t of esquema.tablas) {
    const datos = tablas[t.nombre];
    if (!datos) { errores.push(`Falta la tabla ${t.nombre}`); continue; }
    const esperadas = t.columnas.map((c) => c.nombre).join(', ');
    if (datos.columnas.join(', ') !== esperadas) {
      errores.push(`${t.nombre}: las columnas de la carga (${datos.columnas.join(', ')}) no son las del esquema (${esperadas})`);
      continue;
    }
    t.columnas.forEach((columna, i) => {
      let malos = 0;
      let ejemplo = '';
      for (const fila of datos.filas) {
        const motivo = noCabe(columna, fila[i]);
        if (motivo && !malos++) ejemplo = `${JSON.stringify(fila[i])} ${motivo}`;
      }
      if (malos) errores.push(`${t.nombre}.${columna.nombre}: ${malos} valores no caben en ${columna.tipo}${columna.nulo ? '' : ' NOT NULL'} (ej.: ${ejemplo})`);
    });
  }
  for (const nombre of Object.keys(tablas)) if (!REGLAS[nombre]) errores.push(`La carga trae la tabla ${nombre}, que no existe en el esquema`);
  if (errores.length) return errores;

  for (const [nombre, regla] of Object.entries(REGLAS)) {
    const t = tablas[nombre];
    const exactas = new Set(regla.exactas || []);
    const llave = (fila, cols) => cols.map((c) => {
      const v = fila[indice(nombre, c)];
      return typeof v === 'string' && !exactas.has(c) ? plegar(v) : v;
    }).join('\u0001');

    // Clave primaria y claves únicas: sin repetidos y sin nulos
    for (const cols of [regla.pk, ...regla.unicas]) {
      const vistos = new Map();
      for (const fila of t.filas) {
        if (cols.some((c) => fila[indice(nombre, c)] === null || fila[indice(nombre, c)] === undefined)) {
          errores.push(`${nombre}: valor nulo en la clave (${cols.join(', ')})`);
          break;
        }
        const k = llave(fila, cols);
        if (vistos.has(k)) { errores.push(`${nombre}: valor repetido en (${cols.join(', ')}): ${k.replace(/\u0001/g, ' | ')}`); if (errores.length > 40) return errores; }
        vistos.set(k, true);
      }
    }
    // Claves foráneas: el valor debe existir en la tabla referenciada
    for (const [col, tablaRef, colRef] of regla.fk) {
      const validos = new Set(tablas[tablaRef].filas.map((f) => f[indice(tablaRef, colRef)]));
      const i = indice(nombre, col);
      const huerfanos = t.filas.filter((f) => f[i] !== null && !validos.has(f[i]));
      if (huerfanos.length) errores.push(`${nombre}.${col}: ${huerfanos.length} valores no existen en ${tablaRef}.${colRef} (ej.: ${huerfanos[0][i]})`);
    }
  }

  // ── Las mismas restricciones CHECK que declara el esquema ──
  const filtro = (tabla, col, malo) => tablas[tabla].filas.filter((f) => malo(f[indice(tabla, col)]));
  const revisar = (tabla, col, malo, regla) => {
    const malos = filtro(tabla, col, malo);
    if (malos.length) errores.push(`${tabla}.${col}: ${malos.length} valores no cumplen "${regla}" (ej.: ${malos[0].slice(0, 3).join(' | ')})`);
  };
  // Números con rango
  revisar('especie', 'numero_nacional', (v) => !(v > 0), 'numero_nacional > 0');
  revisar('ataque', 'potencia', (v) => v !== null && !(v > 0), 'potencia IS NULL OR potencia > 0');
  revisar('ataque', 'precision_pct', (v) => v !== null && !(v >= 1 && v <= 100), 'precision_pct IS NULL OR BETWEEN 1 AND 100');
  revisar('ataque', 'pp', (v) => !(v > 0), 'pp > 0');
  revisar('pokemon', 'altura_m', (v) => !(v > 0), 'altura_m > 0');
  revisar('pokemon', 'peso_kg', (v) => v !== null && !(v > 0), 'peso_kg IS NULL OR peso_kg > 0');
  for (const col of ['ps_base', 'ataque_base', 'defensa_base', 'ataque_especial_base', 'defensa_especial_base', 'velocidad_base']) {
    revisar('pokemon', col, (v) => !(v > 0), `${col} > 0`);
  }
  revisar('forma_tipo', 'posicion', (v) => v !== 1 && v !== 2, 'posicion IN (1, 2)');
  // Textos obligatorios: ni en blanco ni con espacios sobrantes (la carga es más exigente que el CHECK)
  for (const t of esquema.tablas) {
    for (const columna of t.columnas.filter((c) => c.clase === 'texto' && c.nombre !== 'ruta')) {
      revisar(t.nombre, columna.nombre, (v) => v !== null && (v.trim() === '' || v !== v.trim() || /\s{2,}|[\n\r\t]/.test(v)), `TRIM(${columna.nombre}) <> '' y sin espacios sobrantes`);
    }
  }
  // Rutas de archivo
  revisar('imagen', 'ruta', (v) => !/^media\/imagenes\/[\w/-]+\.png$/.test(v), "ruta LIKE 'media/imagenes/%.png'");
  revisar('voz', 'ruta', (v) => !/^media\/voces\/[\w/-]+\.ogg$/.test(v), "ruta LIKE 'media/voces/%.ogg'");
  // Una especie no puede ser legendaria y mítica a la vez
  const iLeg = indice('especie', 'es_legendario');
  const iMit = indice('especie', 'es_mitico');
  if (tablas.especie.filas.some((f) => f[iLeg] && f[iMit])) errores.push('especie: hay especies legendarias y míticas a la vez');
  // Nivel de evolución entre 1 y 100, booleanos de las habilidades
  revisar('evolucion', 'nivel_minimo', (v) => v !== null && !(v >= 1 && v <= 100), 'nivel_minimo IS NULL OR BETWEEN 1 AND 100');
  for (const [tabla, col] of [['especie', 'es_legendario'], ['especie', 'es_mitico'], ['pokemon', 'es_principal'], ['forma', 'es_principal'], ['imagen', 'es_variocolor'], ['voz', 'es_clasica'], ['pokemon_habilidad', 'es_oculta']]) {
    revisar(tabla, col, (v) => v !== 0 && v !== 1, `${col} IN (0, 1)`);
  }

  // ── Reglas del modelo que SQL no puede declarar (las mismas de la vista v_control_de_integridad) ──
  const contar = (tabla, colGrupo, filtroFila = () => true) => {
    const m = new Map();
    const i = indice(tabla, colGrupo);
    for (const f of tablas[tabla].filas) if (filtroFila(f)) m.set(f[i], (m.get(f[i]) || 0) + 1);
    return m;
  };
  // 1. Cada especie tiene exactamente un pokémon principal
  const iPrincipalP = indice('pokemon', 'es_principal');
  const principales = contar('pokemon', 'numero_nacional', (f) => f[iPrincipalP] === 1);
  for (const e of tablas.especie.filas) if (principales.get(e[0]) !== 1) errores.push(`La especie ${e[0]} tiene ${principales.get(e[0]) || 0} pokémon principales (debe ser 1)`);
  // 2. Cada pokémon tiene exactamente una forma principal
  const iPrincipalF = indice('forma', 'es_principal');
  const formasPrincipales = contar('forma', 'id_pokemon', (f) => f[iPrincipalF] === 1);
  for (const p of tablas.pokemon.filas) if (formasPrincipales.get(p[0]) !== 1) errores.push(`El pokémon ${p[0]} tiene ${formasPrincipales.get(p[0]) || 0} formas principales (debe ser 1)`);
  // 3. Cada forma tiene 1 o 2 tipos, con el primario en la posición 1
  const tiposPorForma = new Map();
  for (const [forma, posicion] of tablas.forma_tipo.filas) {
    if (!tiposPorForma.has(forma)) tiposPorForma.set(forma, []);
    tiposPorForma.get(forma).push(posicion);
  }
  for (const f of tablas.forma.filas) {
    const pos = (tiposPorForma.get(f[0]) || []).sort().join(',');
    if (pos !== '1' && pos !== '1,2') errores.push(`La forma ${f[0]} tiene posiciones de tipo inválidas: [${pos}]`);
  }
  // 4. Todo pokémon aprende al menos un ataque
  const conAtaques = new Set(tablas.pokemon_ataque.filas.map((f) => f[0]));
  const sinAtaques = tablas.pokemon.filas.filter((p) => !conAtaques.has(p[0]));
  if (sinAtaques.length) errores.push(`${sinAtaques.length} pokémon no tienen ningún ataque (ej.: ${sinAtaques[0][0]})`);
  // 5. Toda forma tiene imagen normal e imagen variocolor
  const imagenes = contar('imagen', 'id_forma');
  const sinImagenes = tablas.forma.filas.filter((f) => imagenes.get(f[0]) !== 2);
  if (sinImagenes.length) errores.push(`${sinImagenes.length} formas no tienen sus dos imágenes (ej.: ${sinImagenes[0][0]})`);
  // 6. Todo pokémon tiene voz actual
  const iClasica = indice('voz', 'es_clasica');
  const conVoz = new Set(tablas.voz.filas.filter((f) => f[iClasica] === 0).map((f) => f[0]));
  const sinVoz = tablas.pokemon.filas.filter((p) => !conVoz.has(p[0]));
  if (sinVoz.length) errores.push(`${sinVoz.length} pokémon no tienen voz actual (ej.: ${sinVoz[0][0]})`);
  // 7. Una forma es "Forma base" si y solo si es la forma principal del pokémon principal
  const pokemonPrincipal = new Set(tablas.pokemon.filas.filter((p) => p[iPrincipalP] === 1).map((p) => p[0]));
  const filaBase = tablas.categoria_forma.filas.find((c) => c[1] === 'Forma base');
  const iCategoria = indice('forma', 'id_categoria_forma');
  const iPokemonDeForma = indice('forma', 'id_pokemon');
  const descuadradas = tablas.forma.filas.filter((f) => (f[iCategoria] === (filaBase && filaBase[0])) !== (f[iPrincipalF] === 1 && pokemonPrincipal.has(f[iPokemonDeForma])));
  if (!filaBase) errores.push('categoria_forma: falta la categoría "Forma base"');
  if (descuadradas.length) errores.push(`${descuadradas.length} formas no cumplen que "Forma base" sea la forma principal del pokémon principal (ej.: ${descuadradas[0][0]})`);
  // 8. Toda región tiene al menos una Pokédex regional, 9. cada una registra alguna especie
  //    y 10. sus números son consecutivos
  const pokedexPorRegion = contar('pokedex_regional', 'id_region');
  for (const r of tablas.region.filas) if (!pokedexPorRegion.get(r[0])) errores.push(`La región ${r[1]} no tiene ninguna Pokédex regional`);
  const numerosPorPokedex = new Map();
  for (const [pokedex, , numero] of tablas.numero_regional.filas) {
    if (!numerosPorPokedex.has(pokedex)) numerosPorPokedex.set(pokedex, []);
    numerosPorPokedex.get(pokedex).push(numero);
  }
  for (const p of tablas.pokedex_regional.filas) {
    const numeros = numerosPorPokedex.get(p[0]) || [];
    if (!numeros.length) errores.push(`La Pokédex regional ${p[2]} no registra ninguna especie`);
    else if (Math.max(...numeros) - Math.min(...numeros) + 1 !== numeros.length) errores.push(`Los números de la Pokédex regional ${p[2]} no son consecutivos`);
  }
  // 11. Cada pokémon tiene una o dos habilidades normales y, como mucho, una oculta
  const iOculta = indice('pokemon_habilidad', 'es_oculta');
  const normales = contar('pokemon_habilidad', 'id_pokemon', (f) => f[iOculta] === 0);
  const ocultas = contar('pokemon_habilidad', 'id_pokemon', (f) => f[iOculta] === 1);
  const malHabilidades = tablas.pokemon.filas.filter((p) => !(normales.get(p[0]) >= 1 && normales.get(p[0]) <= 2) || (ocultas.get(p[0]) || 0) > 1);
  if (malHabilidades.length) errores.push(`${malHabilidades.length} pokémon no tienen entre una y dos habilidades normales y como mucho una oculta (ej.: ${malHabilidades[0][0]})`);
  // 12. Ninguna especie evoluciona de sí misma ni forma un ciclo de evoluciones
  const preDe = new Map(tablas.evolucion.filas.map((f) => [f[0], f[1]]));
  for (const [evolucion] of tablas.evolucion.filas) {
    let actual = preDe.get(evolucion);
    for (let pasos = 0; actual !== undefined && pasos < 20; pasos++) {
      if (actual === evolucion) { errores.push(`La especie ${evolucion} forma un ciclo de evoluciones`); break; }
      actual = preDe.get(actual);
    }
  }

  return errores;
}

/** Longitud máxima de cada columna de texto (sirve para dimensionar los VARCHAR del esquema). */
function longitudesMaximas(tablas) {
  const res = {};
  for (const [nombre, t] of Object.entries(tablas)) {
    t.columnas.forEach((col, i) => {
      let max = 0;
      let esTexto = false;
      for (const f of t.filas) if (typeof f[i] === 'string') { esTexto = true; if (f[i].length > max) max = f[i].length; }
      if (esTexto) res[`${nombre}.${col}`] = max;
    });
  }
  return res;
}

module.exports = { validar, longitudesMaximas, REGLAS, reglasDelEsquema };
