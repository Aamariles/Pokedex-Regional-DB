'use strict';
/**
 * FORMULARIOS: crear y editar un Pokémon, y la alerta de confirmación antes de eliminarlo.
 * El formulario envuelve los dos paneles del dispositivo (display: contents en el CSS), así que
 * un solo botón envía los campos de las dos pantallas.
 */
const { html, crudo, numeroNacional, miles, chipTipo, ICONO } = require('./base');

const bisagra = html`<div class="bisagra" aria-hidden="true"></div>`;
const seleccionado = (a, b) => crudo(String(a ?? '') === String(b ?? '') ? ' selected' : '');
const marcado = (si) => crudo(si ? ' checked' : '');

/** Mensaje de error debajo de un campo. */
const errorDe = (errores, campo) => (errores[campo] ? html`<span class="error-campo" id="error-${campo}">${errores[campo]}</span>` : '');
const invalido = (errores, campo) => crudo(errores[campo] ? ` aria-invalid="true" aria-describedby="error-${campo}"` : '');

function campoTexto({ nombre, etiqueta, valor, errores, largo, obligatorio = false, ayuda = '', ancho = '' }) {
  return html`
    <label class="campo campo-formulario ${ancho}">
      <span>${etiqueta}${obligatorio ? html` <abbr title="obligatorio">*</abbr>` : ''}</span>
      <input name="${nombre}" value="${valor ?? ''}" maxlength="${largo}" autocomplete="off"${crudo(obligatorio ? ' required' : '')}${invalido(errores, nombre)}>
      ${ayuda ? html`<small>${ayuda}</small>` : ''}
      ${errorDe(errores, nombre)}
    </label>`;
}

function campoNumero({ nombre, etiqueta, valor, errores, min, max, paso = 1, obligatorio = true, ancho = '' }) {
  return html`
    <label class="campo campo-formulario ${ancho}">
      <span>${etiqueta}${obligatorio ? html` <abbr title="obligatorio">*</abbr>` : ''}</span>
      <input name="${nombre}" type="number" inputmode="decimal" min="${min}" max="${max}" step="${paso}" value="${valor ?? ''}"${crudo(obligatorio ? ' required' : '')}${invalido(errores, nombre)}>
      ${errorDe(errores, nombre)}
    </label>`;
}

function campoLista({ nombre, etiqueta, valor, errores, opciones, vacio = null, obligatorio = false, ancho = '' }) {
  return html`
    <label class="campo campo-formulario ${ancho}">
      <span>${etiqueta}${obligatorio ? html` <abbr title="obligatorio">*</abbr>` : ''}</span>
      <select name="${nombre}"${crudo(obligatorio ? ' required' : '')}${invalido(errores, nombre)}>
        ${vacio !== null ? html`<option value="">${vacio}</option>` : ''}
        ${opciones.map((o) => html`<option value="${o.valor}"${seleccionado(o.valor, valor)}>${o.texto}</option>`)}
      </select>
      ${errorDe(errores, nombre)}
    </label>`;
}

const ESTADISTICAS = [
  ['ps_base', 'PS'], ['ataque_base', 'Ataque'], ['defensa_base', 'Defensa'],
  ['ataque_especial_base', 'At. especial'], ['defensa_especial_base', 'Def. especial'], ['velocidad_base', 'Velocidad'],
];

/**
 * Formulario de crear o editar.
 * @param {object} o { modo: 'crear'|'editar', numero, datos, errores, cat }
 */
function formularioPokemon({ modo, numero, datos: d, errores, cat }) {
  const editar = modo === 'editar';
  const accion = editar ? `/pokemon/${numero}/editar` : '/pokemon/nuevo';
  const titulo = editar ? `Editar ${numeroNacional(numero)} ${d.nombre}` : 'Nuevo Pokémon';
  const clase = d.es_legendario ? 'legendario' : d.es_mitico ? 'mitico' : 'comun';
  const ataquesMarcados = new Set((d.ataques || []).map(Number));
  const pokedexesMarcadas = new Set((d.pokedexes || []).map(Number));
  const opcionesTipo = cat.tipos.map((t) => ({ valor: t.id_tipo, texto: t.nombre }));
  const opcionesHabilidad = cat.habilidades.map((h) => ({ valor: h.id_habilidad, texto: h.nombre }));
  const opcionesEspecie = cat.especies.filter((e) => e.numero_nacional !== numero).map((e) => ({ valor: e.numero_nacional, texto: `${numeroNacional(e.numero_nacional)} ${e.nombre}` }));
  const cantidadErrores = Object.keys(errores).filter((k) => k !== 'general').length;
  const total = ESTADISTICAS.reduce((s, [c]) => s + (Number(d[c]) || 0), 0);

  const contenido = html`
    <form class="formulario-completo" id="formulario-pokemon" action="${accion}" method="post" novalidate>
    <section class="panel panel-a" aria-label="Datos del Pokémon">
      <div class="pantalla pantalla-formulario">
        <div class="pantalla-cabecera">
          <h1 class="titulo-pantalla">${titulo}</h1>
          <p class="conteo">${editar ? 'Edición' : 'Alta'}</p>
        </div>
        ${errores.general || cantidadErrores ? html`
        <div class="aviso aviso-error" role="alert">
          ${errores.general ? html`<p><strong>MySQL no aceptó el cambio:</strong> ${errores.general}</p>` : ''}
          ${cantidadErrores ? html`<p>Revisa ${cantidadErrores === 1 ? 'el campo marcado' : `los ${cantidadErrores} campos marcados`}.</p>` : ''}
        </div>` : ''}
        <p class="descripcion">${editar
          ? 'Los cambios se guardan con el procedimiento sp_editar_pokemon en una sola transacción: o se guarda todo, o nada. El trigger de auditoría registra qué cambió.'
          : html`El nuevo Pokémon recibe el número nacional ${numeroNacional(cat.ultimoNumero + 1)}. Se guarda con el procedimiento sp_crear_pokemon en una sola transacción.`}</p>

        <fieldset class="grupo">
          <legend>Identidad</legend>
          <div class="rejilla">
            ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: d.nombre, errores, largo: 30, obligatorio: true })}
            ${campoTexto({ nombre: 'categoria', etiqueta: 'Categoría', valor: d.categoria, errores, largo: 40, obligatorio: true, ayuda: 'Como en la Pokédex: «Pokémon Semilla».' })}
            ${campoTexto({ nombre: 'nombre_japones', etiqueta: 'Nombre japonés', valor: d.nombre_japones, errores, largo: 20 })}
            ${campoTexto({ nombre: 'nombre_romaji', etiqueta: 'Nombre japonés en letras latinas', valor: d.nombre_romaji, errores, largo: 30 })}
          </div>
          <label class="campo campo-formulario">
            <span>Descripción <abbr title="obligatorio">*</abbr></span>
            <textarea name="descripcion" rows="3" maxlength="300" required${invalido(errores, 'descripcion')}>${d.descripcion || ''}</textarea>
            ${errorDe(errores, 'descripcion')}
          </label>
        </fieldset>

        <fieldset class="grupo">
          <legend>Clasificación</legend>
          <div class="rejilla">
            ${campoLista({ nombre: 'id_region', etiqueta: 'Región de origen', valor: d.id_region, errores, obligatorio: true, vacio: 'Elige una región', opciones: cat.regiones.map((r) => ({ valor: r.id_region, texto: r.nombre })) })}
            ${campoLista({ nombre: 'id_genero', etiqueta: 'Género', valor: d.id_genero, errores, obligatorio: true, opciones: cat.generos.map((g) => ({ valor: g.id_genero, texto: g.nombre })) })}
            ${campoLista({ nombre: 'id_tipo_1', etiqueta: 'Tipo primario', valor: d.id_tipo_1, errores, obligatorio: true, vacio: 'Elige un tipo', opciones: opcionesTipo })}
            ${campoLista({ nombre: 'id_tipo_2', etiqueta: 'Tipo secundario', valor: d.id_tipo_2, errores, vacio: 'Ninguno', opciones: opcionesTipo })}
          </div>
          <div class="opciones-en-linea" role="radiogroup" aria-label="Clase">
            <span class="opciones-titulo">Clase</span>
            <label><input type="radio" name="clase" value="comun"${marcado(clase === 'comun')}> Común</label>
            <label><input type="radio" name="clase" value="legendario"${marcado(clase === 'legendario')}> Legendario</label>
            <label><input type="radio" name="clase" value="mitico"${marcado(clase === 'mitico')}> Mítico</label>
          </div>
        </fieldset>

        <fieldset class="grupo">
          <legend>Habilidades</legend>
          <div class="rejilla rejilla-3">
            ${campoLista({ nombre: 'id_habilidad_1', etiqueta: 'Habilidad', valor: d.id_habilidad_1, errores, obligatorio: true, vacio: 'Elige una', opciones: opcionesHabilidad })}
            ${campoLista({ nombre: 'id_habilidad_2', etiqueta: 'Segunda habilidad', valor: d.id_habilidad_2, errores, vacio: 'Ninguna', opciones: opcionesHabilidad })}
            ${campoLista({ nombre: 'id_habilidad_oculta', etiqueta: 'Habilidad oculta', valor: d.id_habilidad_oculta, errores, vacio: 'Ninguna', opciones: opcionesHabilidad })}
          </div>
        </fieldset>

        <fieldset class="grupo">
          <legend>Medidas y estadísticas base</legend>
          <div class="rejilla rejilla-2">
            ${campoNumero({ nombre: 'altura_m', etiqueta: 'Altura (m)', valor: d.altura_m, errores, min: 0.1, max: 999.9, paso: 0.1 })}
            ${campoNumero({ nombre: 'peso_kg', etiqueta: 'Peso (kg)', valor: d.peso_kg, errores, min: 0.1, max: 9999.9, paso: 0.1, obligatorio: false })}
          </div>
          <div class="rejilla rejilla-3 estadisticas" data-total>
            ${ESTADISTICAS.map(([c, etiqueta]) => campoNumero({ nombre: c, etiqueta, valor: d[c], errores, min: 1, max: 255 }))}
          </div>
          <p class="nota">Total: <strong id="total-estadisticas">${total}</strong>. Cada estadística va de 1 a 255.</p>
        </fieldset>
      </div>
    </section>
    ${bisagra}
    <section class="panel panel-b" aria-label="Ataques, regiones y evolución">
      <div class="pantalla pantalla-formulario">
        <fieldset class="grupo">
          <legend>Ataques que puede aprender <abbr title="obligatorio">*</abbr> <b id="conteo-marcados">${ataquesMarcados.size}</b></legend>
          ${errorDe(errores, 'ataques')}
          ${campoLista({ nombre: 'copiar_de', etiqueta: 'Agregar todos los ataques que aprende…', valor: '', errores, vacio: 'Ninguna especie', opciones: opcionesEspecie })}
          <label class="campo campo-formulario">
            <span>Buscar en la lista</span>
            <input type="search" id="filtro-casillas" placeholder="Nombre, tipo o categoría" autocomplete="off">
          </label>
          <label class="solo-marcados"><input type="checkbox" id="solo-marcados"> Mostrar solo los marcados</label>
          <div class="casillas" id="casillas-ataques" role="group" aria-label="Ataques">
            ${cat.ataques.map((a) => html`<label class="casilla"><input type="checkbox" name="ataques" value="${a.id_ataque}"${marcado(ataquesMarcados.has(a.id_ataque))}><span class="casilla-nombre">${a.nombre}</span>${chipTipo(a.id_tipo, a.tipo)}<small>${a.categoria}${a.potencia ? ` · ${a.potencia}` : ''}</small></label>`)}
          </div>
        </fieldset>

        <fieldset class="grupo">
          <legend>Pokédex regionales donde aparece</legend>
          <p class="nota">En cada Pokédex marcada queda al final de la numeración. Así se registra en qué regiones aparece (relación N:M).</p>
          <div class="regiones-casillas">
            ${cat.regiones.map((r) => html`
              <div class="region-casillas">
                <p>${r.nombre}</p>
                ${cat.pokedexes.filter((p) => p.id_region === r.id_region).map((p) => html`<label><input type="checkbox" name="pokedexes" value="${p.id_pokedex}"${marcado(pokedexesMarcadas.has(p.id_pokedex))}> ${p.nombre}</label>`)}
              </div>`)}
          </div>
        </fieldset>

        <fieldset class="grupo">
          <legend>Evolución</legend>
          <div class="rejilla">
            ${campoLista({ nombre: 'numero_preevolucion', etiqueta: 'Evoluciona de', valor: d.numero_preevolucion, errores, vacio: 'No evoluciona de ninguna', opciones: opcionesEspecie, ancho: 'ancho-completo' })}
            ${campoLista({ nombre: 'id_metodo_evolucion', etiqueta: 'Cómo evoluciona', valor: d.id_metodo_evolucion, errores, vacio: 'Subir de nivel', opciones: cat.metodos.map((m) => ({ valor: m.id_metodo_evolucion, texto: m.nombre })) })}
            ${campoNumero({ nombre: 'nivel_minimo', etiqueta: 'Nivel mínimo', valor: d.nivel_minimo, errores, min: 1, max: 100, obligatorio: false })}
            ${campoLista({ nombre: 'id_objeto', etiqueta: 'Objeto', valor: d.id_objeto, errores, vacio: 'Ninguno', opciones: cat.objetos.map((o) => ({ valor: o.id_objeto, texto: o.nombre })), ancho: 'ancho-completo' })}
          </div>
        </fieldset>

        <fieldset class="grupo">
          <legend>Registro</legend>
          ${campoTexto({ nombre: 'responsable', etiqueta: 'Tu nombre (queda en la auditoría)', valor: d.responsable, errores, largo: 60 })}
        </fieldset>

        <div class="botones-formulario">
          <button class="tecla tecla-accion" type="submit">${ICONO.mas}${editar ? 'Guardar los cambios' : 'Crear el Pokémon'}</button>
          <a class="tecla" href="${editar ? `/pokemon/${numero}` : '/'}">Cancelar</a>
        </div>
      </div>
    </section>
    </form>`;
  return { titulo, seccion: 'pokedex', clase: 'vista-detalle vista-formulario', contenido };
}

/** Lista de lo que se borra junto con la especie (la usan la página de confirmación y el diálogo de la ficha). */
function loQueSeBorra(r) {
  const linea = (n, uno, varios, extra = '') => (n ? html`<li><strong>${miles(n)}</strong> ${n === 1 ? uno : varios}${extra}</li>` : '');
  return html`
    <ul class="lista-borrado">
      <li><strong>La especie</strong> ${numeroNacional(r.numero_nacional)} ${r.nombre}</li>
      ${linea(r.pokemon, 'pokémon (su variante principal)', 'pokémon (la variante principal, megaevoluciones, Gigamax…)')}
      ${linea(r.formas, 'forma', 'formas')}
      ${linea(r.imagenes, 'ruta de imagen', 'rutas de imagen')}
      ${linea(r.voces, 'ruta de voz', 'rutas de voz')}
      ${linea(r.ataques, 'vínculo con un ataque', 'vínculos con ataques', ' (los ataques siguen en el catálogo)')}
      ${linea(r.habilidades, 'habilidad asignada', 'habilidades asignadas')}
      ${linea(r.numeros_regionales, 'número en una Pokédex regional', 'números en Pokédex regionales')}
      ${r.preevolucion ? html`<li>Su vínculo evolutivo con <strong>${r.preevolucion}</strong>, de quien evoluciona</li>` : ''}
      ${r.evoluciones ? html`<li>Sus evoluciones (<strong>${r.evoluciones}</strong>) se conservan, pero quedan sin preevolución</li>` : ''}
    </ul>`;
}

/** El formulario de confirmación: casilla obligatoria, nombre del responsable y botón de borrar. */
function formularioBorrado(r, { error = null, responsable = '' } = {}) {
  return html`
    <form class="formulario-borrado" action="/pokemon/${r.numero_nacional}/eliminar" method="post">
      ${error ? html`<p class="aviso aviso-error" role="alert">${error}</p>` : ''}
      <label class="campo campo-formulario">
        <span>Tu nombre (queda en la auditoría)</span>
        <input name="responsable" value="${responsable}" maxlength="60" autocomplete="name">
      </label>
      <label class="confirmacion"><input type="checkbox" name="confirmar" value="si" required><span>Entiendo que se eliminará <strong>${r.nombre}</strong> con todo lo anterior y que no se puede deshacer.</span></label>
      <div class="botones-formulario">
        <button class="tecla tecla-peligro" type="submit">${ICONO.borrar}Eliminar definitivamente</button>
        <a class="tecla" href="/pokemon/${r.numero_nacional}" data-cerrar-dialogo>Cancelar</a>
      </div>
    </form>`;
}

/** Página de confirmación antes de eliminar: la alerta que dice qué se va a borrar. */
function confirmarEliminacion({ resumen: r, error, responsable }) {
  const contenido = html`
    <section class="panel panel-a panel-unico" aria-label="Confirmar eliminación">
      <div class="pantalla pantalla-texto pantalla-alerta" role="alertdialog" aria-labelledby="titulo-alerta" aria-describedby="detalle-alerta">
        <p class="alerta-icono" aria-hidden="true">${ICONO.alerta}</p>
        <h1 class="titulo-grande" id="titulo-alerta">¿Eliminar a ${r.nombre}?</h1>
        <div id="detalle-alerta">
          <p class="descripcion">Vas a borrar la especie ${numeroNacional(r.numero_nacional)} de la base de datos. Por las claves foráneas con <code>ON DELETE CASCADE</code>, con ella se borra también:</p>
          ${loQueSeBorra(r)}
          <p class="nota">El trigger <code>trg_especie_antes_borrar</code> dejará en la auditoría quién lo borró, cuándo y qué se llevó.</p>
        </div>
        ${formularioBorrado(r, { error, responsable })}
      </div>
    </section>`;
  return { titulo: `Eliminar ${r.nombre}`, seccion: 'pokedex', clase: 'vista-aviso', contenido };
}

/** Diálogo modal de la ficha: la misma alerta, sin cambiar de página (necesita JavaScript). */
function dialogoEliminacion(r) {
  return html`
    <dialog class="dialogo-alerta" id="dialogo-eliminar" aria-labelledby="titulo-dialogo">
      <div class="pantalla pantalla-texto pantalla-alerta">
        <p class="alerta-icono" aria-hidden="true">${ICONO.alerta}</p>
        <h2 class="titulo-grande" id="titulo-dialogo">¿Eliminar a ${r.nombre}?</h2>
        <p class="descripcion">Se borrará de la base de datos la especie ${numeroNacional(r.numero_nacional)} y, en cascada:</p>
        ${loQueSeBorra(r)}
        ${formularioBorrado(r)}
      </div>
    </dialog>`;
}

module.exports = { formularioPokemon, confirmarEliminacion, dialogoEliminacion, loQueSeBorra };
