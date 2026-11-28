'use strict';
/**
 * CONSULTAS SQL DE LA APLICACIÓN
 * Cada función ejecuta una o varias consultas contra MySQL y devuelve las filas. Aquí está
 * todo el SQL que usa la página. Los valores que llegan del usuario viajan siempre como
 * parámetros (?) y MySQL los escapa: nunca se pegan dentro del texto de la consulta.
 *
 * Las consultas de la sección 7 del enunciado están marcadas con su número ("Consulta 05");
 * son las mismas de sql/04_consultas.sql, con ? donde allí hay un valor de ejemplo.
 */
const { consultar, consultarUno, consultarConColumnas, llamar } = require('./db');

const POR_PAGINA = 30;

/** Escapa los comodines de LIKE (% y _) en lo que escribe el usuario; "!" es el carácter de escape. */
const paraLike = (texto) => `%${String(texto).replace(/[!%_]/g, '!$&')}%`;
const desplazamiento = (pagina) => (Math.max(1, pagina) - 1) * POR_PAGINA;
const marcas = (lista) => lista.map(() => '?').join(', ');

// ───────────────────────────── catálogos ─────────────────────────────
// Listas que casi no cambian (tipos, regiones, habilidades…): se leen una vez y se guardan en
// memoria. Crear o eliminar un Pokémon las invalida, porque cambian el total y la lista de especies.
let catalogosEnMemoria = null;
function catalogos() {
  if (!catalogosEnMemoria) {
    catalogosEnMemoria = Promise.all([
      consultar('SELECT id_tipo, nombre FROM tipo ORDER BY id_tipo'),
      consultar(`
        SELECT r.id_region, r.nombre, g.id_generacion, g.nombre AS generacion
        FROM region r
        JOIN generacion g ON g.id_generacion = r.id_generacion
        ORDER BY r.id_region`),
      consultar(`
        SELECT pr.id_pokedex, pr.nombre, pr.descripcion, r.id_region, r.nombre AS region
        FROM pokedex_regional pr
        JOIN region r ON r.id_region = pr.id_region
        ORDER BY r.id_region, pr.id_pokedex`),
      consultar('SELECT id_categoria_forma, nombre FROM categoria_forma ORDER BY id_categoria_forma'),
      consultar('SELECT id_categoria_ataque, nombre FROM categoria_ataque ORDER BY id_categoria_ataque'),
      consultar('SELECT id_generacion, nombre FROM generacion ORDER BY id_generacion'),
      consultar('SELECT id_genero, nombre, descripcion FROM genero ORDER BY id_genero'),
      consultar('SELECT id_habilidad, nombre FROM habilidad ORDER BY nombre'),
      consultar('SELECT id_metodo_evolucion, nombre FROM metodo_evolucion ORDER BY id_metodo_evolucion'),
      consultar('SELECT id_objeto, nombre FROM objeto ORDER BY nombre'),
      consultar(`
        SELECT a.id_ataque, a.nombre, a.id_tipo, t.nombre AS tipo, ca.nombre AS categoria, a.potencia
        FROM ataque a
        JOIN tipo t              ON t.id_tipo = a.id_tipo
        JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
        ORDER BY a.nombre, ca.nombre`),
      consultar('SELECT numero_nacional, nombre FROM especie ORDER BY numero_nacional'),
    ]).then(([tipos, regiones, pokedexes, categoriasForma, categoriasAtaque, generaciones, generos, habilidades, metodos, objetos, ataques, especies]) => ({
      tipos, regiones, pokedexes, categoriasForma, categoriasAtaque, generaciones, generos, habilidades, metodos, objetos, ataques, especies,
      totalEspecies: especies.length,
      ultimoNumero: especies.length ? especies[especies.length - 1].numero_nacional : 0,
    })).catch((error) => { catalogosEnMemoria = null; throw error; });
  }
  return catalogosEnMemoria;
}
const olvidarCatalogos = () => { catalogosEnMemoria = null; };

// ───────────────────────────── Pokédex (lista de especies) ─────────────────────────────
// Consulta 01 (JOIN de 3 o más tablas): la especie con su región, género, tipos e imagen.
const DESDE_LISTADO = `
    FROM especie e
    JOIN region r            ON r.id_region = e.id_region
    JOIN genero gn           ON gn.id_genero = e.id_genero
    JOIN pokemon p           ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
    JOIN forma f             ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
    JOIN forma_tipo ft1      ON ft1.id_forma = f.id_forma AND ft1.posicion = 1
    JOIN tipo t1             ON t1.id_tipo = ft1.id_tipo
    LEFT JOIN forma_tipo ft2 ON ft2.id_forma = f.id_forma AND ft2.posicion = 2
    LEFT JOIN tipo t2        ON t2.id_tipo = ft2.id_tipo
    LEFT JOIN imagen i       ON i.id_forma = f.id_forma AND i.es_variocolor = 0`;

// Especies registradas en alguna Pokédex regional de una región (la relación N:M especie-región)
const ESPECIES_DE_REGION = `SELECT nr.numero_nacional
        FROM numero_regional nr
        JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
        WHERE pr.id_region`;

/**
 * Lista paginada de especies con filtros opcionales.
 * @param {object} f  { q, tipos:[id], regiones:[id], modo:'alguna'|'todas', region, pokedex, genero,
 *                      ataque, evolucion:'puede'|'final'|'sin', masAtaques, clase, orden, pagina }
 */
async function listarEspecies(f) {
  const columnasExtra = [];
  const parametrosColumnas = [];
  let desde = DESDE_LISTADO;
  const parametrosDesde = [];
  const condiciones = [];
  const parametros = [];

  // Si se eligió una Pokédex regional se une con su tabla para traer el número regional
  if (f.pokedex) {
    desde += '\n    JOIN numero_regional nr ON nr.numero_nacional = e.numero_nacional AND nr.id_pokedex = ?';
    parametrosDesde.push(f.pokedex);
    columnasExtra.push('nr.numero_regional');
  }
  if (f.q) {
    if (/^\d+$/.test(f.q)) {
      condiciones.push('e.numero_nacional = ?');
      parametros.push(Number(f.q));
    } else {
      condiciones.push("(e.nombre LIKE ? ESCAPE '!' OR e.nombre_romaji LIKE ? ESCAPE '!' OR e.nombre_japones LIKE ? ESCAPE '!')");
      parametros.push(paraLike(f.q), paraLike(f.q), paraLike(f.q));
    }
  }
  for (const tipo of f.tipos || []) {
    condiciones.push('(t1.id_tipo = ? OR t2.id_tipo = ?)');
    parametros.push(tipo, tipo);
  }
  const regiones = f.regiones || [];
  if (regiones.length) {
    if (f.modo === 'todas' && regiones.length > 1) {
      // Consulta 10 (INTERSECT): las especies que aparecen en todas las regiones elegidas
      condiciones.push(`e.numero_nacional IN (\n        ${regiones.map(() => `${ESPECIES_DE_REGION} = ?`).join('\n        INTERSECT\n        ')})`);
      parametros.push(...regiones);
    } else {
      // Consulta 02 (IN sobre varias regiones): las que aparecen en cualquiera de ellas
      condiciones.push(`e.numero_nacional IN (${ESPECIES_DE_REGION} IN (${marcas(regiones)}))`);
      parametros.push(...regiones);
    }
    // En qué regiones de las elegidas aparece cada una
    columnasExtra.push(`(SELECT GROUP_CONCAT(DISTINCT rg.nombre ORDER BY rg.id_region SEPARATOR ', ')
       FROM numero_regional nr2
       JOIN pokedex_regional pr2 ON pr2.id_pokedex = nr2.id_pokedex
       JOIN region rg           ON rg.id_region = pr2.id_region
       WHERE nr2.numero_nacional = e.numero_nacional AND pr2.id_region IN (${marcas(regiones)})) AS aparece_en`);
    parametrosColumnas.push(...regiones);
  }
  if (f.region) { condiciones.push('e.id_region = ?'); parametros.push(f.region); }
  // Consulta 04 (filtro por género)
  if (f.genero) { condiciones.push('e.id_genero = ?'); parametros.push(f.genero); }
  if (f.ataque) {
    condiciones.push('EXISTS (SELECT 1 FROM pokemon_ataque pa WHERE pa.id_pokemon = p.id_pokemon AND pa.id_ataque = ?)');
    parametros.push(f.ataque);
  }
  // Consulta 07 (EXISTS / NOT EXISTS)
  const salen = 'SELECT 1 FROM evolucion ev WHERE ev.numero_preevolucion = e.numero_nacional';
  const llegan = 'SELECT 1 FROM evolucion ev WHERE ev.numero_evolucion = e.numero_nacional';
  if (f.evolucion === 'puede') condiciones.push(`EXISTS (${salen})`);
  if (f.evolucion === 'final') condiciones.push(`NOT EXISTS (${salen})`);
  if (f.evolucion === 'sin') condiciones.push(`NOT EXISTS (${salen}) AND NOT EXISTS (${llegan})`);
  // Consulta 06 (subconsulta en WHERE)
  if (f.masAtaques) {
    condiciones.push(`(SELECT COUNT(*) FROM pokemon_ataque pa WHERE pa.id_pokemon = p.id_pokemon)
        > (SELECT AVG(conteo.ataques) FROM (SELECT COUNT(*) AS ataques FROM pokemon_ataque GROUP BY id_pokemon) AS conteo)`);
    columnasExtra.push('fn_cantidad_ataques(p.id_pokemon) AS ataques');
  }
  if (f.clase === 'legendario') condiciones.push('e.es_legendario = 1');
  if (f.clase === 'mitico') condiciones.push('e.es_mitico = 1');

  const donde = condiciones.length ? `WHERE ${condiciones.join('\n      AND ')}` : '';
  // Orden: dentro de una Pokédex regional se ordena por su número regional, salvo que se pida otro
  let clave = f.orden || (f.pokedex ? 'regional' : 'numero');
  if (clave === 'regional' && !f.pokedex) clave = 'numero';
  if (clave === 'ataques' && !f.masAtaques) clave = 'numero';
  const orden = {
    numero: 'e.numero_nacional',
    regional: 'nr.numero_regional',
    nombre: 'e.nombre',
    total: 'total_base DESC, e.numero_nacional',
    ataques: 'ataques DESC, e.numero_nacional',
  }[clave] || 'e.numero_nacional';

  const sql = `
    SELECT e.numero_nacional, e.nombre, e.nombre_japones, r.nombre AS region, gn.nombre AS genero,
           t1.id_tipo AS id_tipo_1, t1.nombre AS tipo_1, t2.id_tipo AS id_tipo_2, t2.nombre AS tipo_2,
           i.ruta AS imagen, e.es_legendario, e.es_mitico,
           p.ps_base + p.ataque_base + p.defensa_base + p.ataque_especial_base
             + p.defensa_especial_base + p.velocidad_base AS total_base${columnasExtra.map((c) => `,\n           ${c}`).join('')}
    ${desde}
    ${donde}
    ORDER BY ${orden}
    LIMIT ? OFFSET ?`;
  const [conteo, filas] = await Promise.all([
    consultarUno(`SELECT COUNT(*) AS total ${desde} ${donde}`, [...parametrosDesde, ...parametros]),
    consultar(sql, [...parametrosColumnas, ...parametrosDesde, ...parametros, POR_PAGINA, desplazamiento(f.pagina)]),
  ]);
  return { total: conteo.total, filas, porPagina: POR_PAGINA };
}

/** Busca un ataque por su nombre exacto (sin distinguir mayúsculas ni tildes). */
function ataquePorNombre(nombre) {
  return consultarUno('SELECT id_ataque, nombre FROM ataque WHERE nombre = ? ORDER BY id_ataque LIMIT 1', [nombre]);
}

// ───────────────────────────── Ficha de una especie ─────────────────────────────
async function fichaEspecie(numero, idForma) {
  // Consultas 13 (vista) y 14 (CASE): los datos de la especie, su clase y su etapa en palabras
  const especie = await consultarUno(`
    SELECT v.*,
           CASE WHEN v.es_legendario = 1 THEN 'Legendario'
                WHEN v.es_mitico = 1 THEN 'Mítico'
                ELSE 'Común' END AS clase,
           CASE fn_etapa_evolutiva(v.numero_nacional)
                WHEN 1 THEN 'Básico'
                WHEN 2 THEN 'Primera evolución'
                ELSE 'Segunda evolución' END AS etapa
    FROM v_pokedex_nacional v
    WHERE v.numero_nacional = ?`, [numero]);
  if (!especie) return null;

  // Todas las formas de la especie (base, megas, Gigamax, regionales y alternativas)
  const formas = await consultar(`
    SELECT *
    FROM v_forma
    WHERE numero_nacional = ?
    ORDER BY id_categoria_forma, id_forma`, [numero]);
  const forma = formas.find((x) => x.id_forma === idForma) || formas.find((x) => x.id_forma === especie.id_forma) || formas[0];

  const [voces, numeros, ataques, habilidades, evolucion, vecinos, borrado] = await Promise.all([
    consultar('SELECT es_clasica, ruta FROM voz WHERE id_pokemon = ? ORDER BY es_clasica', [forma.id_pokemon]),
    // Número de la especie en cada Pokédex regional, agrupado luego por región
    consultar(`
      SELECT r.id_region, r.nombre AS region, pr.id_pokedex, pr.nombre AS pokedex, nr.numero_regional
      FROM numero_regional nr
      JOIN pokedex_regional pr ON pr.id_pokedex = nr.id_pokedex
      JOIN region r            ON r.id_region = pr.id_region
      WHERE nr.numero_nacional = ?
      ORDER BY r.id_region, pr.id_pokedex`, [numero]),
    // Consulta 03 (JOIN + ORDER BY): todos sus ataques, del más fuerte al más débil
    consultar(`
      SELECT a.id_ataque, a.nombre, t.id_tipo, t.nombre AS tipo, ca.nombre AS categoria,
             a.potencia, a.precision_pct, a.pp
      FROM pokemon_ataque pa
      JOIN ataque a            ON a.id_ataque = pa.id_ataque
      JOIN tipo t              ON t.id_tipo = a.id_tipo
      JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
      WHERE pa.id_pokemon = ?
      ORDER BY a.potencia IS NULL, a.potencia DESC, a.nombre`, [forma.id_pokemon]),
    // Consulta 16: habilidades del pokémon de la forma elegida
    consultar(`
      SELECT h.id_habilidad, h.nombre, h.descripcion, ph.es_oculta
      FROM pokemon_habilidad ph
      JOIN habilidad h ON h.id_habilidad = ph.id_habilidad
      WHERE ph.id_pokemon = ?
      ORDER BY ph.es_oculta, h.nombre`, [forma.id_pokemon]),
    cadenaEvolutiva(numero),
    consultarUno(`
      SELECT (SELECT MAX(numero_nacional) FROM especie WHERE numero_nacional < ?) AS anterior,
             (SELECT MIN(numero_nacional) FROM especie WHERE numero_nacional > ?) AS siguiente`, [numero, numero]),
    resumenEliminacion(numero),
  ]);
  const nombres = await consultar('SELECT numero_nacional, nombre FROM especie WHERE numero_nacional IN (?, ?)', [vecinos.anterior || 0, vecinos.siguiente || 0]);
  const vecino = (n) => nombres.find((v) => v.numero_nacional === n) || null;
  return {
    especie, formas, forma, voces, numeros, ataques, habilidades, evolucion, borrado,
    anterior: vecino(vecinos.anterior),
    siguiente: vecino(vecinos.siguiente),
  };
}

/** Consulta 11 (CTE recursiva): la familia evolutiva completa, desde la primera etapa. */
function cadenaEvolutiva(numero) {
  return consultar(`
    WITH RECURSIVE
    ancestros (numero_nacional, nivel) AS (
      SELECT ?, 0
      UNION ALL
      SELECT ev.numero_preevolucion, a.nivel + 1
      FROM ancestros a
      JOIN evolucion ev ON ev.numero_evolucion = a.numero_nacional
      WHERE a.nivel < 10
    ),
    cadena (numero_nacional, etapa) AS (
      SELECT a.numero_nacional, 1
      FROM ancestros a
      WHERE a.nivel = (SELECT MAX(x.nivel) FROM ancestros x)
      UNION ALL
      SELECT ev.numero_evolucion, c.etapa + 1
      FROM cadena c
      JOIN evolucion ev ON ev.numero_preevolucion = c.numero_nacional
      WHERE c.etapa < 10
    )
    SELECT c.etapa, c.numero_nacional, v.nombre, v.imagen, v.id_tipo_1, v.tipo_1, v.id_tipo_2, v.tipo_2,
           ve.numero_preevolucion, ve.preevolucion AS evoluciona_de, ve.como_evoluciona
    FROM cadena c
    JOIN v_pokedex_nacional v ON v.numero_nacional = c.numero_nacional
    LEFT JOIN v_evolucion ve  ON ve.numero_evolucion = c.numero_nacional
    ORDER BY c.etapa, c.numero_nacional`, [numero]);
}

/** Lo que se borraría junto con una especie: para la alerta de confirmación. */
async function resumenEliminacion(numero) {
  return consultarUno(`
    SELECT e.numero_nacional, e.nombre,
           (SELECT COUNT(*) FROM pokemon p WHERE p.numero_nacional = e.numero_nacional) AS pokemon,
           (SELECT COUNT(*) FROM forma f JOIN pokemon p ON p.id_pokemon = f.id_pokemon
            WHERE p.numero_nacional = e.numero_nacional) AS formas,
           (SELECT COUNT(*) FROM imagen i JOIN forma f ON f.id_forma = i.id_forma JOIN pokemon p ON p.id_pokemon = f.id_pokemon
            WHERE p.numero_nacional = e.numero_nacional) AS imagenes,
           (SELECT COUNT(*) FROM voz vz JOIN pokemon p ON p.id_pokemon = vz.id_pokemon
            WHERE p.numero_nacional = e.numero_nacional) AS voces,
           (SELECT COUNT(*) FROM pokemon_ataque pa JOIN pokemon p ON p.id_pokemon = pa.id_pokemon
            WHERE p.numero_nacional = e.numero_nacional) AS ataques,
           (SELECT COUNT(*) FROM pokemon_habilidad ph JOIN pokemon p ON p.id_pokemon = ph.id_pokemon
            WHERE p.numero_nacional = e.numero_nacional) AS habilidades,
           (SELECT COUNT(*) FROM numero_regional nr WHERE nr.numero_nacional = e.numero_nacional) AS numeros_regionales,
           (SELECT GROUP_CONCAT(x.nombre ORDER BY x.numero_nacional SEPARATOR ', ')
            FROM evolucion ev JOIN especie x ON x.numero_nacional = ev.numero_evolucion
            WHERE ev.numero_preevolucion = e.numero_nacional) AS evoluciones,
           (SELECT x.nombre FROM evolucion ev JOIN especie x ON x.numero_nacional = ev.numero_preevolucion
            WHERE ev.numero_evolucion = e.numero_nacional) AS preevolucion
    FROM especie e
    WHERE e.numero_nacional = ?`, [numero]);
}

// ───────────────────────────── Formas ─────────────────────────────
async function listarFormas(f) {
  const condiciones = [];
  const parametros = [];
  if (f.categoria) { condiciones.push('vf.id_categoria_forma = ?'); parametros.push(f.categoria); }
  for (const tipo of f.tipos || []) {
    condiciones.push('(vf.id_tipo_1 = ? OR vf.id_tipo_2 = ?)');
    parametros.push(tipo, tipo);
  }
  if (f.q) {
    condiciones.push("(vf.nombre_especie LIKE ? ESCAPE '!' OR vf.nombre_forma LIKE ? ESCAPE '!')");
    parametros.push(paraLike(f.q), paraLike(f.q));
  }
  const donde = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';

  const [conteo, filas, porCategoria] = await Promise.all([
    consultarUno(`SELECT COUNT(*) AS total FROM v_forma vf ${donde}`, parametros),
    consultar(`
      SELECT vf.id_forma, vf.nombre_forma, vf.categoria_forma, vf.id_categoria_forma,
             vf.numero_nacional, vf.nombre_especie, vf.imagen,
             vf.id_tipo_1, vf.tipo_1, vf.id_tipo_2, vf.tipo_2
      FROM v_forma vf
      ${donde}
      ORDER BY vf.numero_nacional, vf.id_categoria_forma, vf.id_forma
      LIMIT ? OFFSET ?`, [...parametros, POR_PAGINA, desplazamiento(f.pagina)]),
    // Cuántas formas hay en cada categoría (LEFT JOIN + GROUP BY)
    consultar(`
      SELECT cf.id_categoria_forma, cf.nombre, COUNT(fo.id_forma) AS total
      FROM categoria_forma cf
      LEFT JOIN forma fo ON fo.id_categoria_forma = cf.id_categoria_forma
      GROUP BY cf.id_categoria_forma, cf.nombre
      ORDER BY cf.id_categoria_forma`),
  ]);
  return { total: conteo.total, filas, porCategoria, porPagina: POR_PAGINA };
}

// ───────────────────────────── Ataques ─────────────────────────────
async function listarAtaques(f) {
  const condiciones = [];
  const parametros = [];
  let desde = `FROM ataque a
      JOIN tipo t              ON t.id_tipo = a.id_tipo
      JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque`;
  if (f.q) { condiciones.push("a.nombre LIKE ? ESCAPE '!'"); parametros.push(paraLike(f.q)); }
  if (f.tipos && f.tipos.length) { condiciones.push('a.id_tipo = ?'); parametros.push(f.tipos[0]); }
  if (f.categoria) { condiciones.push('a.id_categoria_ataque = ?'); parametros.push(f.categoria); }
  if (f.generacion) { condiciones.push('a.id_generacion = ?'); parametros.push(f.generacion); }
  // Ataques que ningún pokémon aprende: LEFT JOIN para hallar faltantes
  if (f.nadie) {
    desde += '\n      LEFT JOIN pokemon_ataque pa ON pa.id_ataque = a.id_ataque';
    condiciones.push('pa.id_ataque IS NULL');
  }
  const donde = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const orden = f.orden === 'potencia' ? 'a.potencia IS NULL, a.potencia DESC, a.nombre' : 'a.nombre, ca.nombre';

  const [conteo, filas] = await Promise.all([
    consultarUno(`SELECT COUNT(*) AS total ${desde} ${donde}`, parametros),
    consultar(`
      SELECT a.id_ataque, a.nombre, t.id_tipo, t.nombre AS tipo, ca.nombre AS categoria,
             a.potencia, a.precision_pct, a.pp
      ${desde}
      ${donde}
      ORDER BY ${orden}
      LIMIT ? OFFSET ?`, [...parametros, POR_PAGINA, desplazamiento(f.pagina)]),
  ]);
  return { total: conteo.total, filas, porPagina: POR_PAGINA };
}

async function detalleAtaque(idAtaque, pagina) {
  const ataque = await consultarUno(`
    SELECT a.id_ataque, a.nombre, t.id_tipo, t.nombre AS tipo, ca.nombre AS categoria,
           a.potencia, a.precision_pct, a.pp, g.nombre AS generacion,
           (SELECT COUNT(*) + 1 FROM ataque a2 WHERE a2.id_tipo = a.id_tipo AND a2.potencia > a.potencia) AS puesto_en_su_tipo
    FROM ataque a
    JOIN tipo t              ON t.id_tipo = a.id_tipo
    JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
    JOIN generacion g        ON g.id_generacion = a.id_generacion
    WHERE a.id_ataque = ?`, [idAtaque]);
  if (!ataque) return null;

  const [conteo, pokemones] = await Promise.all([
    consultarUno('SELECT COUNT(*) AS total FROM pokemon_ataque WHERE id_ataque = ?', [idAtaque]),
    // Pokémon que lo aprenden, cada uno con su forma principal
    consultar(`
      SELECT vf.id_forma, vf.nombre_forma, vf.id_categoria_forma, vf.numero_nacional, vf.nombre_especie,
             vf.imagen, vf.id_tipo_1, vf.tipo_1, vf.id_tipo_2, vf.tipo_2
      FROM pokemon_ataque pa
      JOIN v_forma vf ON vf.id_pokemon = pa.id_pokemon AND vf.es_forma_principal = 1
      WHERE pa.id_ataque = ?
      ORDER BY vf.numero_nacional, vf.id_forma
      LIMIT ? OFFSET ?`, [idAtaque, POR_PAGINA, desplazamiento(pagina)]),
  ]);
  return { ataque, total: conteo.total, pokemones, porPagina: POR_PAGINA };
}

// ───────────────────────────── Regiones ─────────────────────────────
async function regionesConPokedex(idRegion, minimo) {
  const [regiones, pokedexes] = await Promise.all([
    // Especies originarias de cada región
    consultar(`
      SELECT r.id_region, r.nombre, g.nombre AS generacion, COUNT(e.numero_nacional) AS especies
      FROM region r
      JOIN generacion g   ON g.id_generacion = r.id_generacion
      LEFT JOIN especie e ON e.id_region = r.id_region
      GROUP BY r.id_region, r.nombre, g.nombre
      ORDER BY r.id_region`),
    // Especies registradas en cada Pokédex regional
    consultar(`
      SELECT pr.id_pokedex, pr.id_region, pr.nombre, pr.descripcion, COUNT(nr.numero_nacional) AS especies
      FROM pokedex_regional pr
      LEFT JOIN numero_regional nr ON nr.id_pokedex = pr.id_pokedex
      GROUP BY pr.id_pokedex, pr.id_region, pr.nombre, pr.descripcion
      ORDER BY pr.id_region, pr.id_pokedex`),
  ]);
  const actual = regiones.find((r) => r.id_region === idRegion) || regiones[0];
  const [tiposFrecuentes, tiposQueFaltan, masPesado, apariciones] = await Promise.all([
    // Consulta 05 (GROUP BY + HAVING): tipos con más de N especies originarias de la región
    consultar(`
      SELECT t.id_tipo, t.nombre AS tipo, COUNT(*) AS especies
      FROM especie e
      JOIN region r      ON r.id_region = e.id_region
      JOIN pokemon p     ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
      JOIN forma f       ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
      JOIN forma_tipo ft ON ft.id_forma = f.id_forma
      JOIN tipo t        ON t.id_tipo = ft.id_tipo
      WHERE e.id_region = ?
      GROUP BY r.id_region, r.nombre, t.id_tipo, t.nombre
      HAVING COUNT(*) > ?
      ORDER BY especies DESC, tipo`, [actual.id_region, minimo]),
    // Consulta 08 (LEFT JOIN para hallar faltantes): tipos sin ninguna especie originaria de la región
    consultar(`
      SELECT t.id_tipo, t.nombre AS tipo_que_falta
      FROM tipo t
      LEFT JOIN (SELECT DISTINCT ft.id_tipo
                 FROM especie e
                 JOIN pokemon p     ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
                 JOIN forma f       ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
                 JOIN forma_tipo ft ON ft.id_forma = f.id_forma
                 WHERE e.id_region = ?) AS presentes ON presentes.id_tipo = t.id_tipo
      WHERE presentes.id_tipo IS NULL
      ORDER BY t.id_tipo`, [actual.id_region]),
    // Consulta 15 (subconsulta correlacionada): el más pesado de la región
    consultar(`
      SELECT e.numero_nacional, e.nombre, p.peso_kg
      FROM especie e
      JOIN pokemon p ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
      WHERE e.id_region = ?
        AND p.peso_kg = (SELECT MAX(p2.peso_kg)
                         FROM especie e2
                         JOIN pokemon p2 ON p2.numero_nacional = e2.numero_nacional AND p2.es_principal = 1
                         WHERE e2.id_region = e.id_region)
      ORDER BY e.nombre`, [actual.id_region]),
    // Especies que aparecen en la región (vista de la relación N:M)
    consultarUno('SELECT COUNT(*) AS especies FROM v_especie_region WHERE id_region = ?', [actual.id_region]),
  ]);
  return { regiones, pokedexes, actual, tiposFrecuentes, tiposQueFaltan, masPesado, aparecen: apariciones.especies, minimo };
}

// ───────────────────────────── Tipos ─────────────────────────────
// Consulta 09 (funciones de agregación): resumen de cada tipo
function resumenTipos() {
  return consultar(`
    SELECT t.id_tipo, t.nombre AS tipo,
           COUNT(*) AS pokemon,
           ROUND(AVG(p.peso_kg), 1) AS peso_promedio_kg,
           MAX(p.peso_kg) AS peso_maximo_kg,
           ataques.cantidad AS ataques_del_tipo,
           ataques.mayor_poder
    FROM tipo t
    JOIN forma_tipo ft ON ft.id_tipo = t.id_tipo
    JOIN forma f       ON f.id_forma = ft.id_forma AND f.es_principal = 1
    JOIN pokemon p     ON p.id_pokemon = f.id_pokemon AND p.es_principal = 1
    JOIN (SELECT a.id_tipo, COUNT(*) AS cantidad, MAX(a.potencia) AS mayor_poder
          FROM ataque a
          GROUP BY a.id_tipo) AS ataques ON ataques.id_tipo = t.id_tipo
    GROUP BY t.id_tipo, t.nombre, ataques.cantidad, ataques.mayor_poder
    ORDER BY t.nombre`);
}

/**
 * Consulta 12 (función de ventana): ranking de ataques por poder dentro de cada tipo.
 * Sin tipo: los tres primeros puestos de cada tipo. Con tipo: el ranking completo de ese tipo.
 */
function rankingAtaques(idTipo) {
  const ranking = `
    WITH ranking AS (
      SELECT a.id_tipo, t.nombre AS tipo, a.id_ataque, a.nombre AS ataque, ca.nombre AS categoria, a.potencia AS poder,
             RANK() OVER (PARTITION BY a.id_tipo ORDER BY a.potencia DESC) AS puesto
      FROM ataque a
      JOIN tipo t              ON t.id_tipo = a.id_tipo
      JOIN categoria_ataque ca ON ca.id_categoria_ataque = a.id_categoria_ataque
      WHERE a.potencia IS NOT NULL
    )`;
  if (idTipo) {
    return consultar(`${ranking}
    SELECT id_tipo, tipo, puesto, id_ataque, ataque, categoria, poder
    FROM ranking
    WHERE id_tipo = ?
    ORDER BY puesto, ataque, categoria`, [idTipo]);
  }
  return consultar(`${ranking}
    SELECT id_tipo, tipo, puesto, id_ataque, ataque, categoria, poder
    FROM ranking
    WHERE puesto <= 3
    ORDER BY tipo, puesto, ataque, categoria`);
}

// ───────────────────────────── Auditoría ─────────────────────────────
async function auditoria({ accion, pagina }) {
  const condiciones = [];
  const parametros = [];
  if (accion) { condiciones.push('a.accion = ?'); parametros.push(accion); }
  const donde = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const [conteo, filas, porAccion] = await Promise.all([
    consultarUno(`SELECT COUNT(*) AS total FROM auditoria a ${donde}`, parametros),
    consultar(`
      SELECT a.id_auditoria, a.fecha, a.usuario_bd, a.responsable, a.accion, a.tabla, a.id_registro, a.descripcion
      FROM auditoria a
      ${donde}
      ORDER BY a.id_auditoria DESC
      LIMIT ? OFFSET ?`, [...parametros, POR_PAGINA, desplazamiento(pagina)]),
    consultar('SELECT a.accion, COUNT(*) AS total FROM auditoria a GROUP BY a.accion'),
  ]);
  return { total: conteo.total, filas, porAccion, porPagina: POR_PAGINA };
}

// ───────────────────────────── Crear, editar y eliminar ─────────────────────────────
/** Valores actuales de una especie para llenar el formulario de edición. */
async function datosParaEditar(numero) {
  const base = await consultarUno(`
    SELECT e.numero_nacional, e.nombre, e.nombre_japones, e.nombre_romaji, e.categoria, e.descripcion,
           e.id_region, e.id_genero, e.es_legendario, e.es_mitico,
           p.id_pokemon, p.altura_m, p.peso_kg, p.ps_base, p.ataque_base, p.defensa_base,
           p.ataque_especial_base, p.defensa_especial_base, p.velocidad_base,
           ft1.id_tipo AS id_tipo_1, ft2.id_tipo AS id_tipo_2,
           ev.numero_preevolucion, ev.id_metodo_evolucion, ev.nivel_minimo, ev.id_objeto
    FROM especie e
    JOIN pokemon p           ON p.numero_nacional = e.numero_nacional AND p.es_principal = 1
    JOIN forma f             ON f.id_pokemon = p.id_pokemon AND f.es_principal = 1
    JOIN forma_tipo ft1      ON ft1.id_forma = f.id_forma AND ft1.posicion = 1
    LEFT JOIN forma_tipo ft2 ON ft2.id_forma = f.id_forma AND ft2.posicion = 2
    LEFT JOIN evolucion ev   ON ev.numero_evolucion = e.numero_nacional
    WHERE e.numero_nacional = ?`, [numero]);
  if (!base) return null;
  const [habilidades, ataques, pokedexes] = await Promise.all([
    consultar('SELECT id_habilidad, es_oculta FROM pokemon_habilidad WHERE id_pokemon = ? ORDER BY es_oculta, id_habilidad', [base.id_pokemon]),
    consultar('SELECT id_ataque FROM pokemon_ataque WHERE id_pokemon = ?', [base.id_pokemon]),
    consultar('SELECT id_pokedex FROM numero_regional WHERE numero_nacional = ?', [numero]),
  ]);
  const normales = habilidades.filter((h) => !h.es_oculta).map((h) => h.id_habilidad);
  const oculta = habilidades.find((h) => h.es_oculta);
  return {
    ...base,
    id_habilidad_1: normales[0] || null,
    id_habilidad_2: normales[1] || null,
    id_habilidad_oculta: oculta ? oculta.id_habilidad : null,
    ataques: ataques.map((a) => a.id_ataque),
    pokedexes: pokedexes.map((p) => p.id_pokedex),
  };
}

/** Parámetros comunes de sp_crear_pokemon y sp_editar_pokemon, en el orden en que los declaran. */
const parametrosPokemon = (d, responsable) => [
  d.nombre, d.nombre_japones, d.nombre_romaji, d.categoria, d.descripcion,
  d.id_region, d.id_genero, d.es_legendario, d.es_mitico,
  d.altura_m, d.peso_kg, d.ps_base, d.ataque_base, d.defensa_base, d.ataque_especial_base, d.defensa_especial_base, d.velocidad_base,
  d.id_tipo_1, d.id_tipo_2, d.id_habilidad_1, d.id_habilidad_2, d.id_habilidad_oculta,
  d.ataques.join(','), d.pokedexes.join(','),
  d.numero_preevolucion, d.id_metodo_evolucion, d.nivel_minimo, d.id_objeto,
  responsable,
];

/** Crea una especie con sp_crear_pokemon (una transacción) y devuelve su número nacional. */
async function crearPokemon(datos, responsable) {
  const salida = await llamar('sp_crear_pokemon', parametrosPokemon(datos, responsable), ['numero_nacional']);
  olvidarCatalogos();
  return salida.numero_nacional;
}

/** Cambia una especie con sp_editar_pokemon (una transacción). */
async function editarPokemon(numero, datos, responsable) {
  await llamar('sp_editar_pokemon', [numero, ...parametrosPokemon(datos, responsable)]);
  olvidarCatalogos();
}

/** Borra una especie con sp_eliminar_pokemon; el trigger de auditoría lo registra. */
async function eliminarPokemon(numero, responsable) {
  await llamar('sp_eliminar_pokemon', [numero, responsable]);
  olvidarCatalogos();
}

// ───────────────────────────── Resumen de la base ─────────────────────────────
const TABLAS = [
  'especie', 'pokemon', 'forma', 'forma_tipo', 'imagen', 'voz', 'ataque', 'pokemon_ataque',
  'habilidad', 'pokemon_habilidad', 'evolucion', 'numero_regional',
  'tipo', 'genero', 'region', 'pokedex_regional', 'generacion', 'categoria_forma', 'categoria_ataque',
  'metodo_evolucion', 'objeto', 'auditoria',
];
function resumenTablas() {
  // Una sola consulta con UNION ALL: una fila por tabla con su cantidad de registros
  return consultar(TABLAS.map((t) => `SELECT '${t}' AS tabla, COUNT(*) AS filas FROM ${t}`).join('\nUNION ALL\n'));
}

// ───────────────────────────── Integridad ─────────────────────────────
/**
 * Lo que la propia base dice de sus reglas:
 *  - restricciones: cuántas hay declaradas de cada clase, leídas del catálogo de MySQL;
 *  - rutinas: los procedimientos y funciones que la página puede ejecutar;
 *  - control: la vista v_control_de_integridad, con las reglas que SQL no puede declarar.
 */
async function integridad() {
  const [restricciones, rutinas, control] = await Promise.all([
    consultar(`
      SELECT tc.CONSTRAINT_TYPE AS clase, COUNT(*) AS cantidad
      FROM information_schema.TABLE_CONSTRAINTS tc
      WHERE tc.CONSTRAINT_SCHEMA = DATABASE()
      GROUP BY tc.CONSTRAINT_TYPE`),
    consultar(`
      SELECT r.ROUTINE_TYPE AS clase, COUNT(*) AS cantidad
      FROM information_schema.ROUTINES r
      WHERE r.ROUTINE_SCHEMA = DATABASE()
      GROUP BY r.ROUTINE_TYPE`),
    consultar(`
      SELECT c.id_regla, c.regla, c.incumplimientos
      FROM v_control_de_integridad c
      ORDER BY c.id_regla`),
  ]);
  return { restricciones, rutinas, control };
}

/** Ejecuta una de las consultas de sql/04_consultas.sql (texto fijo, no escrito por el usuario). */
function ejecutarEjemplo(sql) {
  return consultarConColumnas(sql);
}

module.exports = {
  POR_PAGINA, catalogos, olvidarCatalogos, listarEspecies, ataquePorNombre, fichaEspecie, cadenaEvolutiva,
  resumenEliminacion, listarFormas, listarAtaques, detalleAtaque, regionesConPokedex, resumenTipos,
  rankingAtaques, auditoria, datosParaEditar, crearPokemon, editarPokemon, eliminarPokemon,
  resumenTablas, integridad, ejecutarEjemplo, TABLAS,
};
