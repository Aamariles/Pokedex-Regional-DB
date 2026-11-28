/* POKÉDEX NACIONAL · comportamiento en el navegador
   Solo mejora páginas que ya llegan completas desde el servidor: abre filtros, cambia
   de pestaña, alterna la imagen variocolor, reproduce voces, abre la alerta antes de
   eliminar y ayuda a llenar el formulario. No pide datos a nadie. */
(function () {
  'use strict';
  var d = document;
  var uno = function (sel, raiz) { return (raiz || d).querySelector(sel); };
  var todos = function (sel, raiz) { return Array.prototype.slice.call((raiz || d).querySelectorAll(sel)); };

  // ── Imágenes que aún no se han descargado: se muestra un marcador ──
  function marcador(img) {
    if (img.dataset.marcador) return;
    img.dataset.marcador = '1';
    img.src = '/img/sin-imagen.svg';
  }
  d.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'IMG') marcador(e.target); }, true);
  todos('img').forEach(function (img) { if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) marcador(img); });

  // ── Filtros plegables (en celular) ──
  todos('.filtros-boton').forEach(function (boton) {
    var panel = d.getElementById(boton.getAttribute('aria-controls'));
    if (!panel) return;
    boton.addEventListener('click', function () {
      var abierto = panel.classList.toggle('abierto');
      boton.setAttribute('aria-expanded', abierto ? 'true' : 'false');
    });
  });

  // ── Listas desplegables: aplican el filtro al cambiar ──
  todos('form[data-autoenviar] select').forEach(function (sel) {
    sel.addEventListener('change', function () { sel.form.submit(); });
  });

  // ── Pestañas de la ficha ──
  var pestanas = todos('.pestana');
  var teclas = todos('[data-pestana]');
  if (pestanas.length && teclas.length) {
    d.body.classList.add('con-pestanas');
    var mostrar = function (id, recordar) {
      if (!d.getElementById(id)) id = pestanas[0].id;
      pestanas.forEach(function (p) { p.classList.toggle('visible', p.id === id); });
      teclas.forEach(function (t) {
        var activa = t.dataset.pestana === id;
        t.classList.toggle('activa', activa);
        if (activa) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current');
      });
      // Los enlaces a otras formas conservan la pestaña abierta
      todos('a.conserva-pestana').forEach(function (a) { a.hash = id; });
      if (recordar && history.replaceState) history.replaceState(null, '', '#' + id);
    };
    teclas.forEach(function (t) {
      t.addEventListener('click', function (e) { e.preventDefault(); mostrar(t.dataset.pestana, true); });
    });
    mostrar((location.hash || '').slice(1) || pestanas[0].id, false);
  }

  // ── Interruptor variocolor ──
  var escenario = d.getElementById('escenario');
  var interruptor = d.getElementById('interruptor-color');
  if (escenario && interruptor && !interruptor.disabled) {
    var imagen = uno('img', escenario);
    var estado = d.getElementById('estado-color');
    var altNormal = imagen.alt;
    var precarga = new Image();
    precarga.src = escenario.dataset.variocolor;
    var poner = function (vario) {
      interruptor.setAttribute('aria-checked', vario ? 'true' : 'false');
      escenario.classList.add('cambiando');
      setTimeout(function () {
        delete imagen.dataset.marcador;
        imagen.src = vario ? escenario.dataset.variocolor : escenario.dataset.normal;
        imagen.alt = altNormal + (vario ? ', variocolor' : '');
        escenario.classList.toggle('variocolor', vario);
        escenario.classList.remove('cambiando');
        if (estado) estado.textContent = vario ? 'Variocolor' : 'Color normal';
      }, 160);
      try { sessionStorage.setItem('pokedex-variocolor', vario ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
    };
    interruptor.addEventListener('click', function () { poner(interruptor.getAttribute('aria-checked') !== 'true'); });
    try { if (sessionStorage.getItem('pokedex-variocolor') === '1') poner(true); } catch (e) { /* sin almacenamiento */ }
  }

  // ── Voces ──
  var audio = null;
  todos('.boton-voz').forEach(function (boton) {
    boton.addEventListener('click', function () {
      if (audio) { audio.pause(); todos('.boton-voz.sonando').forEach(function (b) { b.classList.remove('sonando'); }); }
      audio = new Audio(boton.dataset.voz);
      audio.addEventListener('ended', function () { boton.classList.remove('sonando'); });
      audio.addEventListener('error', function () {
        boton.classList.remove('sonando');
        boton.classList.add('sin-archivo');
        boton.setAttribute('aria-label', 'El archivo de voz no está disponible en este dispositivo');
        uno('span', boton).textContent = 'Sin audio';
      });
      boton.classList.add('sonando');
      var promesa = audio.play();
      if (promesa && promesa.catch) promesa.catch(function () { boton.classList.remove('sonando'); });
    });
  });

  // ── Filtro de la tabla de ataques (sobre las filas ya cargadas) ──
  var filtro = d.getElementById('filtro-ataques');
  if (filtro) {
    var filas = todos('#ataques tbody tr');
    var conteo = d.getElementById('conteo-ataques');
    var plegar = function (t) { return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
    var textos = filas.map(function (f) { return plegar(f.textContent); });
    filtro.addEventListener('input', function () {
      var q = plegar(filtro.value.trim());
      var visibles = 0;
      filas.forEach(function (f, i) { var ok = textos[i].indexOf(q) !== -1; f.hidden = !ok; if (ok) visibles++; });
      if (conteo) conteo.textContent = q ? visibles + ' de ' + filas.length + ' ataques' : filas.length + ' ataques en todos los juegos';
    });
  }

  // ── Alerta de confirmación antes de eliminar: se abre como ventana modal sobre la ficha.
  //    Sin JavaScript, el mismo botón lleva a la página de confirmación. ──
  todos('[data-abrir-dialogo]').forEach(function (boton) {
    var dialogo = d.getElementById(boton.dataset.abrirDialogo);
    if (!dialogo || typeof dialogo.showModal !== 'function') return;
    boton.addEventListener('click', function (e) {
      e.preventDefault();
      dialogo.showModal();
      var casilla = uno('input[name="confirmar"]', dialogo);
      if (casilla) casilla.focus();
    });
    todos('[data-cerrar-dialogo]', dialogo).forEach(function (cerrar) {
      cerrar.addEventListener('click', function (e) { e.preventDefault(); dialogo.close(); });
    });
    // Un clic fuera del recuadro cierra la alerta sin borrar nada
    dialogo.addEventListener('click', function (e) { if (e.target === dialogo) dialogo.close(); });
  });
  if (location.hash === '#confirmar-eliminacion') {
    var abrir = uno('[data-abrir-dialogo]');
    if (abrir) abrir.click();
  }

  // ── Formulario de crear y editar: lista de ataques ──
  var casillas = d.getElementById('casillas-ataques');
  if (casillas) {
    var etiquetas = todos('.casilla', casillas);
    var buscar = d.getElementById('filtro-casillas');
    var soloMarcados = d.getElementById('solo-marcados');
    var conteoMarcados = d.getElementById('conteo-marcados');
    var plegarTexto = function (t) { return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
    var textosCasillas = etiquetas.map(function (l) { return plegarTexto(l.textContent); });
    var aplicar = function () {
      var q = buscar ? plegarTexto(buscar.value.trim()) : '';
      var solo = soloMarcados && soloMarcados.checked;
      etiquetas.forEach(function (l, i) {
        var marcada = l.querySelector('input').checked;
        l.hidden = (q && textosCasillas[i].indexOf(q) === -1) || (solo && !marcada);
      });
      if (conteoMarcados) conteoMarcados.textContent = String(etiquetas.filter(function (l) { return l.querySelector('input').checked; }).length);
    };
    if (buscar) buscar.addEventListener('input', aplicar);
    if (soloMarcados) soloMarcados.addEventListener('change', aplicar);
    casillas.addEventListener('change', aplicar);
    // Enter en el buscador no envía el formulario
    if (buscar) buscar.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });
  }

  // ── Formulario: total de estadísticas mientras se escribe ──
  var estadisticas = uno('[data-total]');
  var total = d.getElementById('total-estadisticas');
  if (estadisticas && total) {
    estadisticas.addEventListener('input', function () {
      total.textContent = String(todos('input', estadisticas).reduce(function (s, i) { return s + (parseInt(i.value, 10) || 0); }, 0));
    });
  }

  // ── Flechas del teclado: entrada o página anterior y siguiente ──
  d.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    var destino = e.key === 'ArrowLeft' ? uno('a[rel="prev"]') : e.key === 'ArrowRight' ? uno('a[rel="next"]') : null;
    if (destino) { e.preventDefault(); location.href = destino.href + (d.body.classList.contains('con-pestanas') ? location.hash : ''); }
  });
})();
