'use strict';
/**
 * SERVIDOR WEB DE LA POKÉDEX
 *
 *   node src/servidor.js        (o doble clic en iniciar.bat)
 *
 * Cada ruta lee sus parámetros, consulta MySQL (src/consultas.js) y responde con una
 * página HTML armada en el servidor (src/vistas). El navegador solo recibe páginas,
 * hojas de estilo, imágenes y audios: todos los datos salen de la base de datos.
 *
 * Crear, editar y eliminar llegan como formularios (POST) y se hacen con los procedimientos
 * almacenados de la base, que validan los datos, usan una transacción y dejan registro en la
 * auditoría. El usuario de MySQL de la página no puede escribir en las tablas directamente.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const config = require('./config');
const consultas = require('./consultas');
const laboratorio = require('./laboratorio');
const paginas = require('./vistas/paginas');
const formularios = require('./vistas/formularios');
const { pagina, enlace } = require('./vistas/base');

const app = express();
app.disable('x-powered-by');
const PUBLICO = path.join(config.raiz, 'public');

// ───────────────────────────── utilidades ─────────────────────────────
const entero = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 && n < 1e9 ? n : null; };
const listaDeIds = (v, maximo) => [...new Set(String(v || '').split('-').map(entero).filter(Boolean))].slice(0, maximo);
const texto = (v, largo = 40) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, largo);
const uno = (v, permitidos) => (permitidos.includes(v) ? v : '');
/** Envuelve una ruta asíncrona para que cualquier error llegue al manejador de errores. */
const ruta = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Si se pidió una página que ya no existe (más allá de la última), devuelve el número de la última. */
const paginaFueraDeRango = (datos, pagina) => (pagina > 1 && datos.filas.length === 0 && datos.total > 0 ? Math.ceil(datos.total / datos.porPagina) : 0);

let multimediaLista = false;
function faltaMultimedia() {
  if (!multimediaLista) multimediaLista = fs.existsSync(path.join(PUBLICO, 'media', 'imagenes', 'normal', '1.png'));
  return !multimediaLista;
}

/**
 * Datos de la institución para la cabecera y la página "Acerca".
 * El logo es un archivo que pone el equipo: public/img/logo-universidad.png (o .svg, .webp, .jpg).
 * Si no existe, se muestra el nombre de la universidad en texto.
 */
function institucion() {
  let logo = null;
  try {
    const archivo = fs.readdirSync(path.join(PUBLICO, 'img')).find((n) => /^logo-universidad\.(svg|png|webp|jpe?g)$/i.test(n));
    if (archivo) logo = `/img/${archivo}`;
  } catch (e) { /* sin carpeta de imágenes: no hay logo */ }
  return { nombre: config.universidad, asignatura: config.asignatura, logo };
}

/** Envía una página completa dentro de la carcasa del dispositivo. */
async function enviar(res, vista, estado = 200) {
  let totalEspecies = 0;
  try { totalEspecies = (await consultas.catalogos()).totalEspecies; } catch (e) { /* sin base: se muestra el aviso */ }
  res.status(estado).send(pagina({ ...vista, totalEspecies, faltaMultimedia: faltaMultimedia(), institucion: institucion() }));
}

/** Mensaje de la acción anterior (después de crear, editar o eliminar), leído de la dirección. */
function avisoDe(query) {
  const clase = uno(query.aviso, ['creado', 'editado', 'eliminado']);
  return clase ? { clase, nombre: texto(query.nombre, 40), numero: entero(query.numero) } : null;
}

// ───────────────────────────── archivos estáticos y formularios ─────────────────────────────
app.use(express.static(PUBLICO, {
  setHeaders(res, archivo) {
    // Las imágenes, voces y fuentes no cambian: el navegador puede guardarlas un mes
    if (/[\\/](media|fuentes)[\\/]/.test(archivo)) res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
  },
}));
// Los formularios llegan como application/x-www-form-urlencoded; las casillas repetidas, como lista
app.use(express.urlencoded({ extended: false, limit: '64kb', parameterLimit: 2000 }));

// Protección básica contra envíos desde otros sitios: un formulario solo se acepta si viene
// de una página de este mismo servidor (cabecera Origin o, si falta, Referer).
app.use((req, res, next) => {
  if (req.method !== 'POST') return next();
  const procedencia = req.get('origin') || req.get('referer') || '';
  let host = '';
  try { host = new URL(procedencia).host; } catch (e) { /* sin procedencia */ }
  if (host && host === req.get('host')) return next();
  return enviar(res, paginas.aviso({
    titulo: 'Envío rechazado',
    mensaje: 'Por seguridad, la Pokédex solo acepta formularios enviados desde sus propias páginas.',
  }), 403).catch(next);
});

// ───────────────────────────── Pokédex ─────────────────────────────
// Lista de especies con búsqueda y filtros
app.get('/', ruta(async (req, res) => {
  const cat = await consultas.catalogos();
  const f = {
    q: texto(req.query.q),
    tipos: listaDeIds(req.query.tipos, 2).filter((t) => cat.tipos.some((x) => x.id_tipo === t)),
    regiones: listaDeIds(req.query.regiones, 10).filter((r) => cat.regiones.some((x) => x.id_region === r)),
    modo: uno(req.query.modo, ['todas']),
    region: entero(req.query.region),
    pokedex: entero(req.query.pokedex),
    genero: entero(req.query.genero),
    ataque: entero(req.query.ataque),
    evolucion: uno(req.query.evolucion, ['puede', 'final', 'sin']),
    masAtaques: req.query.mas_ataques === '1',
    clase: uno(req.query.clase, ['legendario', 'mitico']),
    orden: uno(req.query.orden, ['numero', 'nombre', 'total', 'ataques']),
    pagina: entero(req.query.pagina) || 1,
  };
  // Las casillas de región llegan una por parámetro (regiones=1&regiones=6) o juntas (regiones=1-6)
  if (Array.isArray(req.query.regiones)) f.regiones = listaDeIds(req.query.regiones.join('-'), 10).filter((r) => cat.regiones.some((x) => x.id_region === r));
  if (!cat.regiones.some((r) => r.id_region === f.region)) f.region = null;
  if (!cat.pokedexes.some((p) => p.id_pokedex === f.pokedex)) f.pokedex = null;
  if (!cat.generos.some((g) => g.id_genero === f.genero)) f.genero = null;
  // El ataque se escribe por nombre (lista con sugerencias) y se busca su número
  const nombreAtaque = texto(req.query.ataque_nombre, 40);
  if (nombreAtaque && !f.ataque) {
    const a = await consultas.ataquePorNombre(nombreAtaque);
    if (a) return res.redirect(enlace('/', paginas.parametrosListado({ ...f, ataque: a.id_ataque })));
    f.ataqueNoEncontrado = nombreAtaque;
  }
  if (f.ataque && !cat.ataques.some((a) => a.id_ataque === f.ataque)) f.ataque = null;
  if (!f.pokedex && f.orden === 'numero') f.orden = '';

  // Escribir solo un número lleva directo a esa entrada, como en el dispositivo original
  const sinFiltros = !f.tipos.length && !f.regiones.length && !f.region && !f.pokedex && !f.clase && !f.genero && !f.ataque && !f.evolucion && !f.masAtaques;
  if (sinFiltros && /^\d+$/.test(f.q) && cat.especies.some((e) => e.numero_nacional === Number(f.q))) {
    return res.redirect(`/pokemon/${Number(f.q)}`);
  }
  const datos = await consultas.listarEspecies(f);
  const ultima = paginaFueraDeRango(datos, f.pagina);
  if (ultima) return res.redirect(enlace('/', paginas.parametrosListado({ ...f, pagina: ultima })));
  return enviar(res, paginas.inicio({ f, datos, cat, aviso: avisoDe(req.query) }));
}));

// ───────────────────────────── crear, editar y eliminar ─────────────────────────────
/** Traduce el error con que MySQL rechazó un cambio a un mensaje para el usuario. */
function mensajeDeError(error) {
  const m = String(error.sqlMessage || error.message || '');
  switch (error.errno) {
    case 1644: return m; // SIGNAL de un procedimiento o trigger: el texto ya está escrito para el usuario
    case 1062:
      if (/uq_especie_nombre_japones/.test(m)) return 'Ya existe otra especie con ese nombre japonés.';
      if (/uq_especie_nombre/.test(m)) return 'Ya existe otra especie con ese nombre.';
      return `Hay un valor repetido que debe ser único (${m}).`;
    case 3819: return `Un valor no cumple una regla de la base de datos (${(m.match(/'(ck_\w+)'/) || [])[1] || 'CHECK'}).`;
    case 1452: return 'Uno de los valores elegidos no existe en su catálogo.';
    case 1406: return 'Uno de los textos es más largo de lo permitido.';
    case 1264: return 'Uno de los números está fuera del rango permitido.';
    case 1048: return 'Falta un dato obligatorio.';
    default: return null;
  }
}

/** Formulario vacío: valores iniciales para crear un Pokémon. */
const formularioVacio = () => ({
  nombre: '', nombre_japones: '', nombre_romaji: '', categoria: 'Pokémon ', descripcion: '',
  id_region: null, id_genero: 3, es_legendario: 0, es_mitico: 0,
  altura_m: '', peso_kg: '', ps_base: 50, ataque_base: 50, defensa_base: 50, ataque_especial_base: 50, defensa_especial_base: 50, velocidad_base: 50,
  id_tipo_1: null, id_tipo_2: null, id_habilidad_1: null, id_habilidad_2: null, id_habilidad_oculta: null,
  ataques: [], pokedexes: [], numero_preevolucion: null, id_metodo_evolucion: null, nivel_minimo: null, id_objeto: null,
});

const lista = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);

/**
 * Lee y valida lo que llegó del formulario. Devuelve { datos, errores, responsable }.
 * Las mismas reglas las vuelve a exigir MySQL (CHECK, claves foráneas y el procedimiento):
 * esta validación solo sirve para mostrar el problema junto al campo.
 */
async function leerFormulario(cuerpo, cat) {
  const errores = {};
  const t = (campo, largo, obligatorio) => {
    const v = String(cuerpo[campo] || '').replace(/\s+/g, ' ').trim();
    if (obligatorio && !v) errores[campo] = 'Este dato es obligatorio.';
    else if ([...v].length > largo) errores[campo] = `Máximo ${largo} caracteres.`;
    return v;
  };
  const n = (campo, { min, max, decimales = 0, obligatorio = true }) => {
    const crudo = String(cuerpo[campo] ?? '').trim().replace(',', '.');
    if (!crudo) { if (obligatorio) errores[campo] = 'Este dato es obligatorio.'; return obligatorio ? crudo : null; }
    const v = Number(crudo);
    const patron = decimales ? new RegExp(`^\\d+(\\.\\d{1,${decimales}})?$`) : /^\d+$/;
    if (!patron.test(crudo) || !Number.isFinite(v)) { errores[campo] = decimales ? `Escribe un número con hasta ${decimales} decimal.` : 'Escribe un número entero.'; return crudo; }
    if (v < min || v > max) { errores[campo] = `Debe estar entre ${String(min).replace('.', ',')} y ${String(max).replace('.', ',')}.`; return crudo; }
    return v;
  };
  const de = (campo, catalogoIds, obligatorio) => {
    const v = entero(cuerpo[campo]);
    if (!v) { if (obligatorio) errores[campo] = 'Elige una opción.'; return null; }
    if (!catalogoIds.includes(v)) { errores[campo] = 'Esa opción no existe.'; return null; }
    return v;
  };
  const ids = (lst, campo) => lst.map((x) => x[campo]);

  const datos = {
    nombre: t('nombre', 30, true),
    nombre_japones: t('nombre_japones', 20, false),
    nombre_romaji: t('nombre_romaji', 30, false),
    categoria: t('categoria', 40, true),
    descripcion: t('descripcion', 300, true),
    id_region: de('id_region', ids(cat.regiones, 'id_region'), true),
    id_genero: de('id_genero', ids(cat.generos, 'id_genero'), true),
    es_legendario: cuerpo.clase === 'legendario' ? 1 : 0,
    es_mitico: cuerpo.clase === 'mitico' ? 1 : 0,
    altura_m: n('altura_m', { min: 0.1, max: 999.9, decimales: 1 }),
    peso_kg: n('peso_kg', { min: 0.1, max: 9999.9, decimales: 1, obligatorio: false }),
    ps_base: n('ps_base', { min: 1, max: 255 }),
    ataque_base: n('ataque_base', { min: 1, max: 255 }),
    defensa_base: n('defensa_base', { min: 1, max: 255 }),
    ataque_especial_base: n('ataque_especial_base', { min: 1, max: 255 }),
    defensa_especial_base: n('defensa_especial_base', { min: 1, max: 255 }),
    velocidad_base: n('velocidad_base', { min: 1, max: 255 }),
    id_tipo_1: de('id_tipo_1', ids(cat.tipos, 'id_tipo'), true),
    id_tipo_2: de('id_tipo_2', ids(cat.tipos, 'id_tipo'), false),
    id_habilidad_1: de('id_habilidad_1', ids(cat.habilidades, 'id_habilidad'), true),
    id_habilidad_2: de('id_habilidad_2', ids(cat.habilidades, 'id_habilidad'), false),
    id_habilidad_oculta: de('id_habilidad_oculta', ids(cat.habilidades, 'id_habilidad'), false),
    ataques: [...new Set(lista(cuerpo.ataques).map(entero).filter((x) => x && cat.ataques.some((a) => a.id_ataque === x)))],
    pokedexes: [...new Set(lista(cuerpo.pokedexes).map(entero).filter((x) => x && cat.pokedexes.some((p) => p.id_pokedex === x)))],
    numero_preevolucion: de('numero_preevolucion', ids(cat.especies, 'numero_nacional'), false),
    id_metodo_evolucion: de('id_metodo_evolucion', ids(cat.metodos, 'id_metodo_evolucion'), false),
    nivel_minimo: n('nivel_minimo', { min: 1, max: 100, obligatorio: false }),
    id_objeto: de('id_objeto', ids(cat.objetos, 'id_objeto'), false),
  };
  const responsable = t('responsable', 60, false);
  if (datos.id_tipo_2 && datos.id_tipo_2 === datos.id_tipo_1) errores.id_tipo_2 = 'Debe ser distinto del tipo primario.';
  const habilidades = [datos.id_habilidad_1, datos.id_habilidad_2, datos.id_habilidad_oculta].filter(Boolean);
  if (new Set(habilidades).size !== habilidades.length) errores.id_habilidad_2 = 'Cada habilidad puede elegirse una sola vez.';
  // "Agregar los ataques de": se suman los que aprende el pokémon principal de esa especie
  const copiarDe = entero(cuerpo.copiar_de);
  if (copiarDe) {
    const otra = await consultas.datosParaEditar(copiarDe);
    if (otra) datos.ataques = [...new Set([...datos.ataques, ...otra.ataques])];
  }
  if (!datos.ataques.length) errores.ataques = 'Elige al menos un ataque (o copia los de otra especie).';
  if (!datos.numero_preevolucion) { datos.id_metodo_evolucion = null; datos.nivel_minimo = null; datos.id_objeto = null; }
  return { datos, errores, responsable };
}

const enteroDeRuta = (v) => (/^\d+$/.test(v) ? entero(v) : null);

app.get('/pokemon/nuevo', ruta(async (req, res) => {
  const cat = await consultas.catalogos();
  return enviar(res, formularios.formularioPokemon({ modo: 'crear', datos: formularioVacio(), errores: {}, cat }));
}));

app.post('/pokemon/nuevo', ruta(async (req, res) => {
  const cat = await consultas.catalogos();
  const { datos, errores, responsable } = await leerFormulario(req.body, cat);
  if (!Object.keys(errores).length) {
    try {
      const numero = await consultas.crearPokemon(datos, responsable);
      return res.redirect(303, enlace(`/pokemon/${numero}`, { aviso: 'creado', nombre: datos.nombre }));
    } catch (error) {
      const mensaje = mensajeDeError(error);
      if (!mensaje) throw error;
      errores.general = mensaje;
    }
  }
  return enviar(res, formularios.formularioPokemon({ modo: 'crear', datos: { ...datos, responsable }, errores, cat }), 422);
}));

app.get('/pokemon/:numero/editar', ruta(async (req, res) => {
  const numero = enteroDeRuta(req.params.numero);
  const [cat, datos] = await Promise.all([consultas.catalogos(), numero ? consultas.datosParaEditar(numero) : null]);
  if (!datos) return enviar(res, paginas.aviso({ titulo: 'Entrada no registrada', mensaje: 'No hay ninguna especie con ese número.' }), 404);
  return enviar(res, formularios.formularioPokemon({ modo: 'editar', numero, datos, errores: {}, cat }));
}));

app.post('/pokemon/:numero/editar', ruta(async (req, res) => {
  const numero = enteroDeRuta(req.params.numero);
  const cat = await consultas.catalogos();
  if (!numero || !cat.especies.some((e) => e.numero_nacional === numero)) {
    return enviar(res, paginas.aviso({ titulo: 'Entrada no registrada', mensaje: 'No hay ninguna especie con ese número.' }), 404);
  }
  const { datos, errores, responsable } = await leerFormulario(req.body, cat);
  if (datos.numero_preevolucion === numero) errores.numero_preevolucion = 'Una especie no puede evolucionar de sí misma.';
  if (!Object.keys(errores).length) {
    try {
      await consultas.editarPokemon(numero, datos, responsable);
      return res.redirect(303, enlace(`/pokemon/${numero}`, { aviso: 'editado', nombre: datos.nombre }));
    } catch (error) {
      const mensaje = mensajeDeError(error);
      if (!mensaje) throw error;
      errores.general = mensaje;
    }
  }
  return enviar(res, formularios.formularioPokemon({ modo: 'editar', numero, datos: { ...datos, responsable }, errores, cat }), 422);
}));

// Confirmación antes de borrar (funciona también sin JavaScript)
app.get('/pokemon/:numero/eliminar', ruta(async (req, res) => {
  const numero = enteroDeRuta(req.params.numero);
  const resumen = numero ? await consultas.resumenEliminacion(numero) : null;
  if (!resumen) return enviar(res, paginas.aviso({ titulo: 'Entrada no registrada', mensaje: 'No hay ninguna especie con ese número.' }), 404);
  return enviar(res, formularios.confirmarEliminacion({ resumen, error: null }));
}));

app.post('/pokemon/:numero/eliminar', ruta(async (req, res) => {
  const numero = enteroDeRuta(req.params.numero);
  const resumen = numero ? await consultas.resumenEliminacion(numero) : null;
  if (!resumen) return enviar(res, paginas.aviso({ titulo: 'Entrada no registrada', mensaje: 'No hay ninguna especie con ese número.' }), 404);
  const responsable = texto(req.body.responsable, 60);
  if (req.body.confirmar !== 'si') {
    return enviar(res, formularios.confirmarEliminacion({ resumen, error: 'Marca la casilla para confirmar que quieres eliminarlo.', responsable }), 422);
  }
  try {
    await consultas.eliminarPokemon(numero, responsable);
  } catch (error) {
    const mensaje = mensajeDeError(error);
    if (!mensaje) throw error;
    return enviar(res, formularios.confirmarEliminacion({ resumen, error: mensaje, responsable }), 422);
  }
  return res.redirect(303, enlace('/', { aviso: 'eliminado', nombre: resumen.nombre, numero }));
}));

// Ficha de una especie (con ?forma=ID se muestra otra de sus formas)
app.get('/pokemon/:numero', ruta(async (req, res) => {
  const numero = enteroDeRuta(req.params.numero);
  const d = numero ? await consultas.fichaEspecie(numero, entero(req.query.forma)) : null;
  if (!d) {
    return enviar(res, paginas.aviso({
      titulo: 'Entrada no registrada',
      mensaje: 'La Pokédex Nacional no tiene ninguna especie con ese número. Vuelve a la lista y elige una.',
    }), 404);
  }
  return enviar(res, paginas.ficha({ d, aviso: avisoDe(req.query) }));
}));

// ───────────────────────────── otras secciones ─────────────────────────────
// Todas las formas: megaevoluciones, Gigamax, regionales y alternativas
app.get('/formas', ruta(async (req, res) => {
  const cat = await consultas.catalogos();
  const f = {
    q: texto(req.query.q),
    categoria: entero(req.query.categoria),
    tipos: listaDeIds(req.query.tipos, 2).filter((t) => cat.tipos.some((x) => x.id_tipo === t)),
    pagina: entero(req.query.pagina) || 1,
  };
  if (!cat.categoriasForma.some((c) => c.id_categoria_forma === f.categoria)) f.categoria = null;
  const datos = await consultas.listarFormas(f);
  const ultima = paginaFueraDeRango(datos, f.pagina);
  if (ultima) return res.redirect(enlace('/formas', { ...f, pagina: ultima }));
  return enviar(res, paginas.formas({ f, datos, cat }));
}));

// Catálogo de ataques
app.get('/ataques', ruta(async (req, res) => {
  const cat = await consultas.catalogos();
  const f = {
    q: texto(req.query.q),
    tipos: listaDeIds(req.query.tipos, 1).filter((t) => cat.tipos.some((x) => x.id_tipo === t)),
    categoria: entero(req.query.categoria),
    generacion: entero(req.query.generacion),
    nadie: req.query.nadie === '1' ? 1 : '',
    orden: uno(req.query.orden, ['potencia']),
    pagina: entero(req.query.pagina) || 1,
  };
  if (!cat.categoriasAtaque.some((c) => c.id_categoria_ataque === f.categoria)) f.categoria = null;
  if (!cat.generaciones.some((g) => g.id_generacion === f.generacion)) f.generacion = null;
  const datos = await consultas.listarAtaques(f);
  const ultima = paginaFueraDeRango(datos, f.pagina);
  if (ultima) return res.redirect(enlace('/ataques', { ...f, pagina: ultima }));
  return enviar(res, paginas.ataques({ f, datos, cat }));
}));

// Un ataque y los pokémon que lo aprenden
app.get('/ataques/:id', ruta(async (req, res) => {
  const id = enteroDeRuta(req.params.id);
  const paginaActual = entero(req.query.pagina) || 1;
  const d = id ? await consultas.detalleAtaque(id, paginaActual) : null;
  if (!d) {
    return enviar(res, paginas.aviso({
      titulo: 'Ataque no registrado',
      mensaje: 'No hay ningún ataque con ese número. Búscalo por nombre en el catálogo.',
      href: '/ataques',
      accion: 'Ir al catálogo de ataques',
    }), 404);
  }
  return enviar(res, paginas.ataque({ d, pagina: paginaActual }));
}));

// Regiones, sus Pokédex regionales y sus tipos
app.get('/regiones', ruta(async (req, res) => {
  const minimo = [5, 10, 15, 20, 30].includes(Number(req.query.n)) ? Number(req.query.n) : 10;
  const d = await consultas.regionesConPokedex(entero(req.query.region), minimo);
  return enviar(res, paginas.regiones({ d }));
}));

// Tipos: resumen con agregaciones y ranking de ataques
app.get('/tipos', ruta(async (req, res) => {
  const cat = await consultas.catalogos();
  const idTipo = cat.tipos.some((t) => t.id_tipo === entero(req.query.tipo)) ? entero(req.query.tipo) : null;
  const [resumen, ranking] = await Promise.all([consultas.resumenTipos(), consultas.rankingAtaques(idTipo)]);
  return enviar(res, paginas.tipos({ resumen, ranking, idTipo, cat }));
}));

// Auditoría: lo que registraron los triggers
app.get('/auditoria', ruta(async (req, res) => {
  const f = { accion: uno(req.query.accion, ['INSERT', 'UPDATE', 'DELETE']), pagina: entero(req.query.pagina) || 1 };
  const datos = await consultas.auditoria(f);
  return enviar(res, paginas.auditoria({ f, datos }));
}));

// Consultas SQL de sql/04_consultas.sql, ejecutadas en vivo
app.get('/consultas', ruta(async (req, res) => enviar(res, paginas.consultasSql({ secciones: laboratorio.secciones(), actual: null }))));
app.get('/consultas/:id', ruta(async (req, res) => {
  const actual = laboratorio.buscar(req.params.id);
  if (!actual) return res.redirect('/consultas');
  let resultado = null;
  let error = null;
  const inicio = Date.now();
  try {
    resultado = await consultas.ejecutarEjemplo(actual.sql);
    resultado.ms = Date.now() - inicio;
  } catch (e) {
    error = e.sqlMessage || e.message;
  }
  return enviar(res, paginas.consultasSql({ secciones: laboratorio.secciones(), actual, resultado, error }));
}));

// Acerca del proyecto, tamaño de la base y estado de sus reglas de integridad
app.get('/acerca', ruta(async (req, res) => {
  const tablas = await consultas.resumenTablas();
  let integridad = null;
  try {
    integridad = await consultas.integridad();
  } catch (e) {
    // La base se instaló con una versión anterior, sin la vista de control: se omite el apartado
    console.error('  ⚠ No se pudo leer el control de integridad:', e.code || e.message, '(ejecuta instalar.bat para actualizar la base)');
  }
  return enviar(res, paginas.acerca({ tablas, integridad, equipo: config.equipo, institucion: institucion() }));
}));

// ───────────────────────────── errores ─────────────────────────────
app.use((req, res, next) => {
  enviar(res, paginas.aviso({
    titulo: 'Página no encontrada',
    mensaje: 'Esa dirección no existe en la Pokédex. Usa las secciones de abajo para seguir navegando.',
  }), 404).catch(next);
});

// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  console.error('✖', req.method, req.originalUrl, '→', error.code || '', error.message);
  const sinConexion = ['ECONNREFUSED', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ENOTFOUND', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST'].includes(error.code);
  const sinPermiso = [1142, 1370].includes(error.errno);
  const vista = paginas.aviso(sinConexion ? {
    titulo: 'Sin conexión con MySQL',
    mensaje: 'La página no pudo leer la base de datos. Revisa que el servicio de MySQL esté encendido y que los datos de conexión del archivo .env sean correctos; si aún no instalaste la base, ejecuta instalar.bat.',
    detalle: `${error.code}: ${error.message}`,
    href: req.originalUrl,
    accion: 'Reintentar',
  } : sinPermiso ? {
    titulo: 'La base de datos no permitió el cambio',
    mensaje: 'El usuario de la página no tiene permiso para esa operación. Ejecuta instalar.bat para actualizar la base y sus permisos.',
    detalle: error.sqlMessage || error.message,
  } : {
    titulo: 'Algo falló al armar la página',
    mensaje: 'Ocurrió un error inesperado. El detalle quedó en la ventana del servidor.',
    detalle: error.message,
  });
  res.status(500).send(pagina({ ...vista, totalEspecies: 0, faltaMultimedia: false, institucion: institucion() }));
});

// ───────────────────────────── arranque ─────────────────────────────
function direccionesDeRed() {
  const lista = [];
  for (const interfaces of Object.values(os.networkInterfaces())) {
    for (const i of interfaces || []) if (i.family === 'IPv4' && !i.internal) lista.push(i.address);
  }
  return lista;
}

async function iniciar() {
  try {
    const cat = await consultas.catalogos();
    console.log(`\n  Base de datos lista: ${cat.totalEspecies} especies en MySQL (${config.db.host}:${config.db.port}/${config.db.database})`);
  } catch (e) {
    console.error(`\n  ⚠ No se pudo leer la base de datos (${e.code || e.message}).`);
    console.error('    Revisa que MySQL esté encendido y que hayas ejecutado instalar.bat.');
  }
  const servidor = app.listen(config.puerto, '0.0.0.0', (error) => {
    if (error) return; // el aviso lo da el manejador de 'error' de abajo
    console.log('\n  POKÉDEX NACIONAL en marcha\n');
    console.log(`    En este computador:   http://localhost:${config.puerto}`);
    for (const ip of direccionesDeRed()) console.log(`    Desde un celular:     http://${ip}:${config.puerto}   (misma red Wi-Fi)`);
    if (faltaMultimedia()) console.log('\n    ⚠ Faltan las imágenes y voces: ejecuta descargar-multimedia.bat');
    console.log('\n  Para detener el servidor cierra esta ventana o pulsa Ctrl + C.\n');
  });
  servidor.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`\n  ✖ El puerto ${config.puerto} ya está en uso: la Pokédex ya está abierta en otra ventana,`);
      console.error('    o lo ocupa otro programa. Cierra esa ventana o cambia PUERTO en el archivo .env.\n');
    } else {
      console.error(`\n  ✖ No se pudo iniciar el servidor: ${error.message}\n`);
    }
    process.exitCode = 1;
  });
}

if (require.main === module) iniciar();

module.exports = app;
