'use strict';
/**
 * PASO 4 — VERIFICACIÓN de punta a punta en este computador.
 *
 *   node etl/4_verificar.js          (o doble clic en verificar.bat)
 *
 * Comprueba contra el MySQL real, con el usuario de la página (que solo lee y ejecuta procedimientos):
 *   A. La base de datos: registros por tabla, japonés y tildes; que la estructura instalada sea
 *      la de sql/01_esquema.sql (cada clave y cada regla, por su nombre); las reglas del modelo
 *      (vista v_control_de_integridad); que la página no pueda escribir en las tablas pero sí
 *      ejecutar los procedimientos, y que las búsquedas usen los índices.
 *   B. Las consultas de sql/04_consultas.sql.
 *   C. Las consultas que usa la página (src/consultas.js).
 *   D. La página web: enciende el servidor en un puerto libre y pide sus páginas.
 *   E. La multimedia: que exista cada archivo de imagen y de voz que la base referencia.
 *
 * No modifica nada. El instalador la ejecuta al final; sola, deja el resultado en verificacion.log.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const miles = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const VISTAS = ['v_forma', 'v_pokedex_nacional', 'v_especie_region', 'v_evolucion', 'v_control_de_integridad'];
const NOMBRE_DE_CLASE = { 'PRIMARY KEY': 'claves primarias', UNIQUE: 'claves únicas', 'FOREIGN KEY': 'claves foráneas', CHECK: 'reglas CHECK' };

/** Pide una dirección al servidor local y devuelve estado, tipo de contenido, destino y cuerpo. */
function pedir(url) {
  return new Promise((resolver, rechazar) => {
    const peticion = http.get(url, { agent: false }, (respuesta) => {
      const trozos = [];
      respuesta.on('data', (t) => trozos.push(t));
      respuesta.on('end', () => resolver({
        estado: respuesta.statusCode,
        tipo: String(respuesta.headers['content-type'] || ''),
        destino: respuesta.headers.location || '',
        cuerpo: Buffer.concat(trozos),
      }));
      respuesta.on('error', rechazar);
    });
    peticion.setTimeout(30000, () => peticion.destroy(new Error('el servidor no respondió en 30 segundos')));
    peticion.on('error', rechazar);
  });
}

/**
 * Ejecuta todas las comprobaciones.
 * @param {function} escribir  función que recibe cada línea del informe
 * @returns {{total: number, fallos: string[]}}
 */
async function verificar(escribir = console.log) {
  const fallos = [];
  const avisos = [];
  let total = 0;
  const bien = (texto) => { total++; escribir(`     ✔ ${texto}`); };
  /** Una comprobación que pasa con una advertencia (no cuenta como fallo). */
  const advertir = (texto) => { total++; avisos.push(texto); escribir(`     ⚠ ${texto}`); };
  const mal = (texto, detalle) => {
    total++;
    fallos.push(texto);
    escribir(`     ✖ ${texto}`);
    if (detalle) escribir(`         → ${String(detalle).replace(/\s+/g, ' ').slice(0, 400)}`);
  };
  const exigir = (condicion, mensaje) => { if (!condicion) throw new Error(mensaje); };
  /** Una comprobación: `fn` devuelve un texto corto si todo va bien, o lanza un error. */
  const probar = async (nombre, fn) => {
    try {
      const detalle = await fn();
      bien(detalle ? `${nombre}: ${detalle}` : nombre);
      return true;
    } catch (error) {
      mal(nombre, error.sqlMessage || error.message);
      return false;
    }
  };
  const versionDe = (paquete) => {
    try { return JSON.parse(fs.readFileSync(path.join(RAIZ, 'node_modules', paquete, 'package.json'), 'utf8')).version; } catch (e) { return 'desconocida'; }
  };

  escribir(`     Node ${process.version} · express ${versionDe('express')} · mysql2 ${versionDe('mysql2')}`);

  const { consultar, consultarUno, pool } = require('../src/db');
  const consultas = require('../src/consultas');
  const laboratorio = require('../src/laboratorio');
  let servidor = null;

  try {
    // ── A. Base de datos ─────────────────────────────────────────────────
    escribir('\n   A. Base de datos');
    const conectado = await probar('Conexión con el usuario de la página', async () => {
      const s = await consultarUno('SELECT VERSION() AS version, @@character_set_database AS juego, @@collation_database AS colacion, CURRENT_USER() AS usuario');
      return `MySQL ${s.version}, ${s.juego} / ${s.colacion}, usuario ${s.usuario}`;
    });
    if (!conectado) {
      escribir('     No se puede seguir sin conexión. Ejecuta instalar.bat y revisa que MySQL esté encendido.');
      return { total, fallos };
    }

    {
      // La auditoría no se compara: la llenan los triggers. Si la página ya creó o borró Pokémon,
      // los conteos cambian a propósito y queda como advertencia, no como fallo.
      const nombre = 'Registros por tabla iguales a los que produce la carga';
      try {
        const { construirTablas } = require('./lib/transformar');
        const { tablas } = construirTablas();
        const filas = await consultas.resumenTablas();
        const reales = new Map(filas.map((f) => [f.tabla, Number(f.filas)]));
        const distintas = Object.entries(tablas)
          .filter(([tabla, t]) => tabla !== 'auditoria' && reales.get(tabla) !== t.filas.length)
          .map(([tabla, t]) => `${tabla}: ${reales.get(tabla)} en MySQL y ${t.filas.length} en la carga`);
        const resumen = `${filas.length} tablas, ${miles(filas.reduce((s, f) => s + Number(f.filas), 0))} registros`;
        if (!distintas.length) bien(`${nombre}: ${resumen}`);
        else {
          const cambios = await consultarUno("SELECT COUNT(*) AS n FROM auditoria WHERE accion IN ('INSERT', 'DELETE') AND usuario_bd LIKE 'pokedex\\_app@%'");
          if (Number(cambios.n) > 0) advertir(`${nombre}: difieren porque desde la página se crearon o borraron Pokémon (${cambios.n} registros en la auditoría). ${distintas.join('; ')}`);
          else mal(nombre, distintas.join('; '));
        }
      } catch (error) {
        mal(nombre, error.sqlMessage || error.message);
      }
    }

    await probar('Texto japonés guardado sin daños', async () => {
      const f = await consultarUno('SELECT nombre_japones, CHAR_LENGTH(nombre_japones) AS letras, HEX(nombre_japones) AS hex FROM especie WHERE numero_nacional = 25');
      exigir(f && f.nombre_japones === 'ピカチュウ' && Number(f.letras) === 5, `se leyó "${f && f.nombre_japones}" (${f && f.letras} letras, hex ${f && f.hex})`);
      return `${f.nombre_japones} (Pikachu)`;
    });

    await probar('Búsqueda sin distinguir tildes ni mayúsculas', async () => {
      const f = await consultarUno("SELECT COUNT(*) AS n FROM especie WHERE nombre LIKE '%flabebe%'");
      exigir(Number(f.n) === 1, `"flabebe" encontró ${f.n} especies y debía encontrar 1 (Flabébé)`);
      return '"flabebe" encuentra a Flabébé';
    });

    // La estructura instalada debe ser exactamente la que declara sql/01_esquema.sql
    const { leerEsquema } = require('./lib/esquema');
    const esquema = leerEsquema();
    const ACTUALIZAR = 'La base se creó con otra versión de los scripts: ejecuta instalar.bat';

    await probar('Claves y reglas instaladas, las mismas de sql/01_esquema.sql', async () => {
      const filas = await consultar(`
        SELECT tc.TABLE_NAME AS tabla, tc.CONSTRAINT_NAME AS nombre, tc.CONSTRAINT_TYPE AS clase, tc.ENFORCED AS vigente
        FROM information_schema.TABLE_CONSTRAINTS tc
        WHERE tc.CONSTRAINT_SCHEMA = DATABASE()`);
      // MySQL llama PRIMARY a toda clave primaria; las demás conservan el nombre del script.
      // Se compara en minúsculas: en Windows MySQL no distingue mayúsculas en estos nombres.
      const clave = (tabla, nombre, clase) => `${clase} ${tabla}.${clase === 'PRIMARY KEY' ? 'PRIMARY' : nombre}`.toLowerCase();
      const esperadas = new Set(esquema.restricciones.map((r) => clave(r.tabla, r.nombre, r.clase)));
      const instaladas = new Set(filas.map((f) => clave(f.tabla, f.nombre, f.clase)));
      const faltan = [...esperadas].filter((c) => !instaladas.has(c));
      const sobran = [...instaladas].filter((c) => !esperadas.has(c));
      exigir(!faltan.length && !sobran.length, `${faltan.length ? `faltan ${faltan.join(', ')}. ` : ''}${sobran.length ? `sobran ${sobran.join(', ')}. ` : ''}${ACTUALIZAR}`);
      const apagadas = filas.filter((f) => String(f.vigente).toUpperCase() !== 'YES').map((f) => f.nombre);
      exigir(!apagadas.length, `restricciones declaradas pero sin efecto (NOT ENFORCED): ${apagadas.join(', ')}`);
      return Object.entries(NOMBRE_DE_CLASE).map(([clase, nombre]) => `${filas.filter((f) => String(f.clase).toUpperCase() === clase).length} ${nombre}`).join(', ');
    });

    await probar('Acción de cada clave foránea al borrar y al actualizar', async () => {
      const filas = await consultar(`
        SELECT rc.CONSTRAINT_NAME AS nombre, rc.UPDATE_RULE AS al_actualizar, rc.DELETE_RULE AS al_borrar
        FROM information_schema.REFERENTIAL_CONSTRAINTS rc
        WHERE rc.CONSTRAINT_SCHEMA = DATABASE()`);
      const instaladas = new Map(filas.map((f) => [String(f.nombre).toLowerCase(), `${f.al_actualizar}/${f.al_borrar}`.toUpperCase()]));
      const foraneas = esquema.restricciones.filter((r) => r.clase === 'FOREIGN KEY');
      const distintas = foraneas.filter((r) => instaladas.get(r.nombre) !== `${r.alActualizar}/${r.alBorrar}`)
        .map((r) => `${r.nombre}: ${instaladas.get(r.nombre) || 'no existe'} y se esperaba ${r.alActualizar}/${r.alBorrar}`);
      exigir(!distintas.length, `${distintas.join('; ')}. ${ACTUALIZAR}`);
      const cascada = foraneas.filter((r) => r.alBorrar === 'CASCADE').length;
      return `${cascada} borran en cascada (ON DELETE CASCADE) y ${foraneas.length - cascada} lo impiden (ON DELETE RESTRICT)`;
    });

    await probar('Tablas en InnoDB y con el juego de caracteres utf8mb4', async () => {
      const filas = await consultar(`
        SELECT t.TABLE_NAME AS tabla, t.ENGINE AS motor, t.TABLE_COLLATION AS colacion
        FROM information_schema.TABLES t
        WHERE t.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE = 'BASE TABLE'`);
      const esperadas = esquema.tablas.map((t) => t.nombre).sort().join(', ');
      const instaladas = filas.map((f) => String(f.tabla).toLowerCase()).sort().join(', ');
      exigir(instaladas === esperadas, `las tablas instaladas son ${instaladas}. ${ACTUALIZAR}`);
      const otras = filas.filter((f) => String(f.motor).toLowerCase() !== 'innodb' || !/^utf8mb4_/.test(String(f.colacion)));
      exigir(!otras.length, otras.map((f) => `${f.tabla}: ${f.motor}, ${f.colacion}`).join('; '));
      return `${filas.length} tablas, ${[...new Set(filas.map((f) => f.colacion))].join(' y ')}`;
    });

    await probar('Vistas instaladas', async () => {
      const instaladas = (await consultar(`
        SELECT t.TABLE_NAME AS vista
        FROM information_schema.TABLES t
        WHERE t.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE = 'VIEW'`)).map((f) => String(f.vista).toLowerCase());
      const faltan = VISTAS.filter((v) => !instaladas.includes(v));
      exigir(!faltan.length, `faltan las vistas ${faltan.join(', ')}. ${ACTUALIZAR}`);
      // La clase de seguridad solo se puede leer si MySQL deja ver la definición de la vista
      const filas = await consultar(`
        SELECT v.TABLE_NAME AS vista, v.SECURITY_TYPE AS seguridad
        FROM information_schema.VIEWS v
        WHERE v.TABLE_SCHEMA = DATABASE()`);
      const ajenas = filas.filter((f) => String(f.seguridad).toUpperCase() !== 'INVOKER').map((f) => f.vista);
      exigir(!ajenas.length, `no son SQL SECURITY INVOKER: ${ajenas.join(', ')}. ${ACTUALIZAR}`);
      return `${instaladas.sort().join(', ')}${filas.length ? ' (SQL SECURITY INVOKER: se ejecutan con los permisos de quien consulta)' : ''}`;
    });

    await probar('Las vistas devuelven una fila por forma y una fila por especie', async () => {
      const [v] = await consultar(`
        SELECT (SELECT COUNT(*) FROM forma) AS formas,
               (SELECT COUNT(*) FROM v_forma) AS filas_de_v_forma,
               (SELECT COUNT(*) FROM especie) AS especies,
               (SELECT COUNT(*) FROM v_pokedex_nacional) AS filas_de_v_pokedex_nacional`);
      exigir(Number(v.filas_de_v_forma) === Number(v.formas), `v_forma devuelve ${v.filas_de_v_forma} filas y hay ${v.formas} formas`);
      exigir(Number(v.filas_de_v_pokedex_nacional) === Number(v.especies), `v_pokedex_nacional devuelve ${v.filas_de_v_pokedex_nacional} filas y hay ${v.especies} especies`);
      return `v_forma ${miles(v.filas_de_v_forma)}, v_pokedex_nacional ${miles(v.filas_de_v_pokedex_nacional)}`;
    });

    // Reglas del modelo que SQL no puede declarar: las comprueba la vista de control
    let control = [];
    await probar('Vista de control de integridad', async () => {
      control = await consultar('SELECT c.id_regla, c.regla, c.incumplimientos FROM v_control_de_integridad c ORDER BY c.id_regla');
      exigir(control.length > 0, 'la vista no devolvió ninguna regla');
      return `${control.length} reglas del modelo`;
    });
    for (const regla of control) {
      await probar(`Regla ${regla.id_regla}: ${regla.regla}`, async () => {
        exigir(Number(regla.incumplimientos) === 0, `${regla.incumplimientos} filas la incumplen`);
        return '';
      });
    }

    await probar('La página no puede escribir en las tablas ni cambiar la estructura', async () => {
      // Las sentencias llevan WHERE 1 = 0 o nombran una tabla que no existe: aunque tuviera
      // permiso, no tocarían nada
      const intentos = [
        ['UPDATE', 'UPDATE tipo SET nombre = nombre WHERE 1 = 0'],
        ['DELETE', 'DELETE FROM tipo WHERE 1 = 0'],
        ['INSERT', 'INSERT INTO tipo (id_tipo, nombre) SELECT t.id_tipo, t.nombre FROM tipo t WHERE 1 = 0'],
        ['DROP', 'DROP TABLE tabla_que_no_existe_para_probar_permisos'],
        ['ALTER', 'ALTER TABLE tipo COMMENT = \'Los 18 tipos elementales\''],
      ];
      const permitidos = [];
      for (const [orden, sql] of intentos) {
        try {
          await consultar(sql);
          permitidos.push(orden);
        } catch (error) {
          // 1142: orden denegada a ese usuario sobre esa tabla (1143, 1044 y 1227 son otras formas de "acceso denegado")
          if (![1142, 1143, 1044, 1227].includes(error.errno)) { permitidos.push(`${orden} (${error.errno})`); }
        }
      }
      exigir(!permitidos.length, `el usuario de la página puede ejecutar ${permitidos.join(', ')}: debería tener solo SELECT y EXECUTE`);
      return 'UPDATE, DELETE, INSERT, DROP y ALTER denegados';
    });

    await probar('La página puede ejecutar los procedimientos y funciones de la base', async () => {
      const rutinas = await consultar(`
        SELECT r.ROUTINE_TYPE AS clase, r.ROUTINE_NAME AS nombre
        FROM information_schema.ROUTINES r
        WHERE r.ROUTINE_SCHEMA = DATABASE()`);
      const nombres = rutinas.map((r) => String(r.nombre).toLowerCase());
      const faltan = ['sp_crear_pokemon', 'sp_editar_pokemon', 'sp_eliminar_pokemon', 'fn_cantidad_ataques', 'fn_etapa_evolutiva'].filter((n) => !nombres.includes(n));
      exigir(!faltan.length, `no ve ${faltan.join(', ')}: ${ACTUALIZAR}`);
      const f = await consultarUno('SELECT fn_cantidad_ataques(6) AS ataques, fn_etapa_evolutiva(3) AS etapa');
      exigir(Number(f.etapa) === 3 && Number(f.ataques) > 50, `fn_etapa_evolutiva(3) = ${f.etapa} y fn_cantidad_ataques(6) = ${f.ataques}`);
      // Un borrado de un número que no existe: el procedimiento lo rechaza con su propio mensaje
      // (error 1644). Si faltara el permiso EXECUTE, MySQL respondería 1370.
      let rechazo = null;
      try { await consultar('CALL sp_eliminar_pokemon(65000, ?)', ['verificación']); } catch (error) { rechazo = error; }
      exigir(rechazo && rechazo.errno === 1644, rechazo ? `respondió ${rechazo.errno}: ${rechazo.sqlMessage}` : 'el procedimiento no rechazó un número inexistente');
      return `${rutinas.length} rutinas; sp_eliminar_pokemon responde "${rechazo.sqlMessage}"`;
    });

    await probar('Las búsquedas por pokémon, ataque, tipo, habilidad y evolución usan un índice', async () => {
      const planes = [
        ['ataques de un pokémon', 'SELECT pa.id_ataque FROM pokemon_ataque pa WHERE pa.id_pokemon = 6'],
        ['pokémon que aprenden un ataque', 'SELECT pa.id_pokemon FROM pokemon_ataque pa WHERE pa.id_ataque = 57'],
        ['formas de un tipo', 'SELECT ft.id_forma FROM forma_tipo ft WHERE ft.id_tipo = 10'],
        ['pokémon con una habilidad', 'SELECT ph.id_pokemon FROM pokemon_habilidad ph WHERE ph.id_habilidad = 65'],
        ['evoluciones de una especie', 'SELECT ev.numero_evolucion FROM evolucion ev WHERE ev.numero_preevolucion = 133'],
        ['regiones de una especie', 'SELECT nr.id_pokedex FROM numero_regional nr WHERE nr.numero_nacional = 25'],
      ];
      const usados = [];
      for (const [nombre, sql] of planes) {
        const [plan] = await consultar(`EXPLAIN FORMAT=TRADITIONAL ${sql}`);
        exigir(plan && plan.key, `"${nombre}" recorre la tabla completa: EXPLAIN no muestra ningún índice (${JSON.stringify(plan)})`);
        usados.push(`${nombre}: ${plan.key}`);
      }
      return usados.join('; ');
    });

    // ── B. Consultas de ejemplo ──────────────────────────────────────────
    escribir('\n   B. Consultas (sql/04_consultas.sql)');
    for (const c of laboratorio.cargar()) {
      await probar(`Consulta ${c.id}, ${c.titulo}`, async () => {
        const inicio = Date.now();
        const r = await consultas.ejecutarEjemplo(c.sql);
        exigir(r.filas.length > 0, 'no devolvió ninguna fila');
        return `${r.filas.length} filas en ${Date.now() - inicio} ms`;
      });
    }

    // ── C. Consultas de la página ────────────────────────────────────────
    escribir('\n   C. Consultas de la página (src/consultas.js)');
    let ficha = null;
    let megaX = null;

    await probar('Catálogos', async () => {
      const cat = await consultas.catalogos();
      exigir(cat.tipos.length === 18 && cat.regiones.length > 0 && cat.pokedexes.length > 0 && cat.generaciones.length > 0, `tipos ${cat.tipos.length}, regiones ${cat.regiones.length}, Pokédex ${cat.pokedexes.length}`);
      return `${cat.tipos.length} tipos, ${cat.regiones.length} regiones, ${cat.pokedexes.length} Pokédex regionales, ${miles(cat.totalEspecies)} especies`;
    });

    const lista = (nombre, filtros, esperado) => probar(nombre, async () => {
      const r = await consultas.listarEspecies({ q: '', tipos: [], regiones: [], pagina: 1, ...filtros });
      exigir(r.filas.length > 0, 'no devolvió filas');
      if (esperado) exigir(r.filas.some((f) => f.nombre === esperado), `no aparece ${esperado}; salieron ${r.filas.slice(0, 4).map((f) => f.nombre).join(', ')}`);
      return `${miles(r.total)} especies`;
    });
    await lista('Pokédex, primera página', {}, 'Bulbasaur');
    await lista('Búsqueda por nombre "char"', { q: 'char' }, 'Charizard');
    await lista('Búsqueda en japonés "ピカ"', { q: 'ピカ' }, 'Pikachu');
    await lista('Búsqueda sin tilde "flabebe"', { q: 'flabebe' }, 'Flabébé');
    await lista('Filtro por dos tipos, Fuego y Volador', { tipos: [10, 3] }, 'Charizard');
    await lista('Filtro por región de origen, Kanto', { region: 1 }, 'Bulbasaur');
    await lista('Varias regiones a la vez con IN: Kanto, Kalos o Paldea', { regiones: [1, 6, 10] }, 'Bulbasaur');
    await lista('Varias regiones a la vez con INTERSECT: Kanto y Johto', { regiones: [1, 2], modo: 'todas' }, 'Bulbasaur');
    await lista('Filtro por género: sin género', { genero: 4 }, 'Magnemite');
    await lista('Filtro por ataque: aprende Surf', { ataque: 57 }, 'Squirtle');
    await lista('Filtro por evolución: no evoluciona (NOT EXISTS)', { evolucion: 'final' }, 'Venusaur');
    await lista('Filtro: más ataques que el promedio (subconsulta en WHERE)', { masAtaques: true, orden: 'ataques' }, 'Mew');
    await lista('Pokédex regional en su propio orden, Kalos Centro', { pokedex: 12 }, 'Chespin');
    await lista('Legendarios ordenados por estadísticas', { clase: 'legendario', orden: 'total' });
    await lista('Orden por nombre', { orden: 'nombre' }, 'Abra');

    await probar('Ficha de Charizard', async () => {
      ficha = await consultas.fichaEspecie(6, null);
      exigir(ficha && ficha.especie.nombre === 'Charizard', 'no se encontró la especie 6');
      exigir(ficha.especie.nombre_japones === 'リザードン', `nombre japonés "${ficha.especie.nombre_japones}"`);
      exigir(ficha.especie.genero === 'Macho y hembra' && ficha.especie.etapa === 'Segunda evolución', `género "${ficha.especie.genero}", etapa "${ficha.especie.etapa}"`);
      megaX = ficha.formas.find((f) => f.nombre_forma === 'Mega-Charizard X') || null;
      exigir(ficha.formas.length >= 4 && megaX, `formas: ${ficha.formas.map((f) => f.nombre_forma).join(', ')}`);
      exigir(ficha.ataques.length > 50 && ficha.voces.length >= 1 && ficha.numeros.length >= 1, `ataques ${ficha.ataques.length}, voces ${ficha.voces.length}, números regionales ${ficha.numeros.length}`);
      exigir(ficha.ataques[0].potencia >= ficha.ataques[1].potencia, 'los ataques no salen del más fuerte al más débil');
      exigir(ficha.habilidades.length >= 2 && ficha.evolucion.length === 3, `habilidades ${ficha.habilidades.length}, cadena evolutiva de ${ficha.evolucion.length}`);
      exigir(typeof ficha.forma.altura_m === 'number' && typeof ficha.forma.total_base === 'number', `la altura llega como ${typeof ficha.forma.altura_m} y el total como ${typeof ficha.forma.total_base}`);
      return `${ficha.formas.length} formas, ${ficha.ataques.length} ataques, ${ficha.habilidades.length} habilidades, cadena de ${ficha.evolucion.length}, ${ficha.voces.length} voces`;
    });

    await probar('Cadena evolutiva con ramas (CTE recursiva): Eevee', async () => {
      const c = await consultas.cadenaEvolutiva(134);
      exigir(c.length === 9 && c[0].nombre === 'Eevee', `${c.length} especies, primera ${c[0] && c[0].nombre}`);
      return c.map((x) => x.nombre).join(', ');
    });

    await probar('Ficha de una megaevolución, Mega-Charizard X', async () => {
      exigir(megaX, 'no existe la forma Mega-Charizard X');
      const d = await consultas.fichaEspecie(6, megaX.id_forma);
      exigir(d.forma.id_forma === megaX.id_forma && d.forma.tipo_2 === 'Dragón', `se mostró ${d.forma.nombre_forma} con tipos ${d.forma.tipo_1} y ${d.forma.tipo_2}`);
      return `tipos ${d.forma.tipo_1} y ${d.forma.tipo_2}, total ${d.forma.total_base}`;
    });

    await probar('Fichas de Unown (28 formas) y de la última especie', async () => {
      const unown = await consultas.fichaEspecie(201, null);
      exigir(unown && unown.formas.length === 28, `Unown tiene ${unown && unown.formas.length} formas`);
      const ultimo = (await consultas.catalogos()).totalEspecies;
      const d = await consultas.fichaEspecie(ultimo, null);
      exigir(d && d.anterior && d.siguiente === null, 'la última especie no enlaza bien con sus vecinas');
      return `última especie: ${d.especie.nombre}`;
    });

    await probar('Formas por categoría, megaevoluciones', async () => {
      const r = await consultas.listarFormas({ q: '', categoria: 2, tipos: [], pagina: 1 });
      exigir(r.filas.length > 0 && r.porCategoria.length === 5, `filas ${r.filas.length}, categorías ${r.porCategoria.length}`);
      return r.porCategoria.map((c) => `${c.nombre} ${c.total}`).join(', ');
    });

    await probar('Formas con búsqueda y filtro de tipo', async () => {
      const r = await consultas.listarFormas({ q: 'alola', categoria: null, tipos: [15], pagina: 1 });
      exigir(r.filas.length > 0, 'no devolvió filas');
      return `${r.total} formas de Alola de tipo Hielo`;
    });

    await probar('Catálogo de ataques con filtros y orden', async () => {
      const a = await consultas.listarAtaques({ q: 'rayo', tipos: [], pagina: 1 });
      const b = await consultas.listarAtaques({ q: '', tipos: [10], orden: 'potencia', pagina: 1 });
      const c = await consultas.listarAtaques({ q: '', tipos: [], categoria: 1, generacion: 9, pagina: 1 });
      exigir(a.filas.length > 0 && b.filas.length > 1 && c.filas.length > 0, `resultados: ${a.total}, ${b.total} y ${c.total}`);
      exigir(b.filas[0].potencia >= b.filas[1].potencia, 'el orden por potencia no es descendente');
      return `"rayo" ${a.total}; Fuego por potencia ${b.total}; de estado de la generación IX ${c.total}`;
    });

    await probar('Detalle de un ataque, Surf', async () => {
      const d = await consultas.detalleAtaque(57, 1);
      exigir(d && d.ataque.nombre === 'Surf' && d.total > 100 && d.pokemones.length > 0, `ataque ${d && d.ataque.nombre}, lo aprenden ${d && d.total}`);
      return `lo aprenden ${d.total} pokémon`;
    });

    await probar('Regiones con sus Pokédex regionales, tipos frecuentes y tipos que faltan', async () => {
      const r = await consultas.regionesConPokedex(1, 10);
      const kalos = r.regiones.find((x) => x.nombre === 'Kalos');
      exigir(kalos && r.pokedexes.filter((p) => p.id_region === kalos.id_region).length > 1, 'Kalos no aparece con sus Pokédex regionales');
      exigir(r.tiposFrecuentes.length > 0 && r.tiposQueFaltan.some((t) => t.tipo_que_falta === 'Siniestro') && r.masPesado.length > 0, `Kanto: ${r.tiposFrecuentes.length} tipos con más de 10, faltan ${r.tiposQueFaltan.map((t) => t.tipo_que_falta).join(', ')}`);
      return `${r.regiones.length} regiones y ${r.pokedexes.length} Pokédex regionales; a Kanto le falta ${r.tiposQueFaltan.map((t) => t.tipo_que_falta).join(', ')}`;
    });

    await probar('Tipos: agregaciones y ranking con RANK', async () => {
      const [resumen, ranking, fuego] = await Promise.all([consultas.resumenTipos(), consultas.rankingAtaques(null), consultas.rankingAtaques(10)]);
      exigir(resumen.length === 18 && ranking.length >= 54 && fuego.length > 10 && fuego[0].puesto === 1, `tipos ${resumen.length}, ranking ${ranking.length}, Fuego ${fuego.length}`);
      return `${resumen.length} tipos; ${ranking.length} ataques en los tres primeros puestos; el más poderoso de Fuego es ${fuego[0].ataque}`;
    });

    await probar('Auditoría y datos para editar', async () => {
      const [a, editar, borrar] = await Promise.all([consultas.auditoria({ pagina: 1 }), consultas.datosParaEditar(6), consultas.resumenEliminacion(6)]);
      exigir(editar && editar.ataques.length > 50 && editar.id_tipo_1 === 10 && editar.id_habilidad_1, 'no se leyeron los datos de Charizard para editarlo');
      exigir(borrar && borrar.pokemon >= 4 && borrar.preevolucion === 'Charmeleon', 'el resumen de lo que se borraría no cuadra');
      return `${a.total} registros en la auditoría; borrar Charizard se llevaría ${borrar.pokemon} pokémon y ${borrar.formas} formas`;
    });

    // ── D. Página web ────────────────────────────────────────────────────
    escribir('\n   D. Página web (servidor en un puerto libre de este equipo)');
    let base = null;
    const encendido = await probar('El servidor web arranca', async () => {
      const app = require('../src/servidor');
      servidor = await new Promise((resolver, rechazar) => {
        const s = app.listen(0, '127.0.0.1');
        s.once('listening', () => resolver(s));
        s.once('error', rechazar);
      });
      base = `http://127.0.0.1:${servidor.address().port}`;
      return base;
    });

    if (encendido) {
      // [dirección, estado esperado, texto que debe aparecer]
      const paginas = [
        ['/', 200, 'Bulbasaur'],
        ['/', 200, 'Nuevo Pokémon'],
        ['/?q=char', 200, 'Charizard'],
        [`/?q=${encodeURIComponent('ピカ')}`, 200, 'Pikachu'],
        ['/?tipos=10-3', 200, 'Charizard'],
        ['/?regiones=1-6-10', 200, 'Aparece en'],
        ['/?regiones=1&regiones=2&modo=todas', 200, 'Kanto y Johto'],
        ['/?genero=4', 200, 'Sin género'],
        ['/?ataque=57', 200, 'Aprende Surf'],
        ['/?ataque_nombre=surf', 302, ''],
        ['/?evolucion=final', 200, 'No evoluciona'],
        ['/?mas_ataques=1&orden=ataques', 200, 'Más ataques que el promedio'],
        ['/?pokedex=12', 200, 'Chespin'],
        ['/?q=25', 302, ''],
        ['/?pagina=999', 302, ''],
        ['/pokemon/6', 200, 'リザードン'],
        ['/pokemon/6', 200, 'Mar de Llamas'],
        ['/pokemon/6', 200, 'dialogo-eliminar'],
        megaX ? [`/pokemon/6?forma=${megaX.id_forma}`, 200, 'Mega-Charizard X'] : null,
        ['/pokemon/134', 200, 'Cadena evolutiva'],
        ['/pokemon/201', 200, 'Unown'],
        ['/pokemon/99999', 404, 'Entrada no registrada'],
        ['/pokemon/nuevo', 200, 'Nuevo Pokémon'],
        ['/pokemon/6/editar', 200, 'Guardar los cambios'],
        ['/pokemon/6/eliminar', 200, '¿Eliminar a Charizard?'],
        ['/formas?categoria=2', 200, 'Mega-'],
        ['/ataques?q=surf', 200, 'Surf'],
        ['/ataques?nadie=1', 200, 'Ningún pokémon lo aprende'],
        ['/ataques/57', 200, 'Surf'],
        ['/tipos', 200, 'Los más poderosos de cada tipo'],
        ['/tipos?tipo=10', 200, 'Ataques de tipo Fuego'],
        ['/regiones', 200, 'Kanto'],
        ['/regiones?region=1', 200, 'Siniestro'],
        ['/auditoria', 200, 'Auditoría'],
        ['/consultas', 200, 'Sección 7 del enunciado'],
        ['/consultas/01', 200, 'Dónde se usa en la aplicación'],
        ['/consultas/10', 200, 'tabla-resultado'],
        ['/consultas/11', 200, 'Eevee'],
        ['/consultas/E2', 200, 'Fuego / Volador'],
        ['/consultas/P16', 200, 'tabla-resultado'],
        ['/consultas/C1', 200, 'Se cumple'],
        ['/consultas/C5', 200, 'ck_ataque_potencia'],
        ['/acerca', 200, 'pokemon_habilidad'],
        ['/acerca', 200, 'Control de integridad'],
        ['/no-existe', 404, 'Página no encontrada'],
      ].filter(Boolean);
      let correctas = 0;
      for (const [url, estado, texto] of paginas) {
        try {
          const r = await pedir(base + url);
          const cuerpo = r.cuerpo.toString('utf8');
          const detalle = (cuerpo.match(/<pre class="sql"><code>([\s\S]*?)<\/code>/) || [])[1] || '';
          exigir(r.estado === estado, `respondió ${r.estado} y se esperaba ${estado}. ${detalle}`);
          if (estado === 200 || estado === 404) exigir(/<\/html>\s*$/.test(cuerpo), 'la página llegó incompleta');
          if (texto) exigir(cuerpo.includes(texto), `no aparece "${texto}" en la página`);
          const errorSql = (cuerpo.match(/MySQL devolvió un error: ([^<]*)/) || [])[1];
          exigir(!errorSql, `la consulta falló en MySQL: ${errorSql}`);
          total++;
          correctas++;
        } catch (error) {
          mal(`Página ${decodeURI(url)}`, error.message);
        }
      }
      if (correctas) escribir(`     ✔ ${correctas} de ${paginas.length} páginas respondieron con el contenido esperado`);

      // Archivos estáticos: [dirección, parte del tipo de contenido]
      const estaticos = [
        ['/css/pokedex.css', 'text/css'],
        ['/js/pokedex.js', 'javascript'],
        ['/fuentes/pixel.woff', 'font/woff'],
        ficha && ficha.forma.imagen ? [`/${ficha.forma.imagen}`, 'image/png'] : null,
        ficha && ficha.forma.imagen_variocolor ? [`/${ficha.forma.imagen_variocolor}`, 'image/png'] : null,
        ficha && ficha.voces[0] ? [`/${ficha.voces[0].ruta}`, 'audio/ogg'] : null,
      ].filter(Boolean);
      for (const [url, tipo] of estaticos) {
        await probar(`Archivo ${url}`, async () => {
          const r = await pedir(base + url);
          exigir(r.estado === 200, `respondió ${r.estado}`);
          exigir(r.tipo.includes(tipo), `tipo de contenido "${r.tipo}" y se esperaba ${tipo}`);
          exigir(r.cuerpo.length > 0, 'el archivo llegó vacío');
          return `${miles(r.cuerpo.length)} bytes, ${r.tipo}`;
        });
      }
    }

    // ── E. Multimedia en disco ───────────────────────────────────────────
    escribir('\n   E. Imágenes y voces');
    await probar('Cada archivo que la base referencia existe en public/', async () => {
      const filas = await consultar('SELECT ruta FROM imagen UNION SELECT ruta FROM voz');
      const faltan = filas.map((f) => f.ruta).filter((ruta) => {
        try { return fs.statSync(path.join(RAIZ, 'public', ruta)).size === 0; } catch (e) { return true; }
      });
      exigir(faltan.length === 0, `faltan ${miles(faltan.length)} de ${miles(filas.length)} (p. ej. ${faltan.slice(0, 3).join(', ')}). Ejecuta descargar-multimedia.bat`);
      return `${miles(filas.length)} archivos`;
    });
  } finally {
    if (servidor) {
      servidor.close();
      if (typeof servidor.closeAllConnections === 'function') servidor.closeAllConnections();
    }
    await pool.end().catch(() => {});
  }

  escribir('');
  escribir(fallos.length === 0
    ? `   Resultado: las ${total} comprobaciones pasaron${avisos.length ? ` (${avisos.length} con advertencia)` : ''}.`
    : `   Resultado: ${fallos.length} de ${total} comprobaciones fallaron.`);
  return { total, fallos, avisos };
}

if (require.main === module) {
  const registro = path.join(RAIZ, 'verificacion.log');
  fs.writeFileSync(registro, `Verificación iniciada: ${new Date().toISOString()}\n`);
  const escribir = (texto = '') => { console.log(texto); fs.appendFileSync(registro, `${texto}\n`); };
  escribir('\n  POKÉDEX NACIONAL · verificación\n');
  verificar(escribir)
    .then((r) => {
      escribir('   El detalle quedó en verificacion.log\n');
      process.exitCode = r.fallos.length ? 2 : 0;
    })
    .catch((error) => {
      escribir(`\n  ✖ La verificación se detuvo: ${error.message}\n`);
      fs.appendFileSync(registro, `${error.stack || error}\n`);
      process.exitCode = 1;
    });
}

module.exports = { verificar };
