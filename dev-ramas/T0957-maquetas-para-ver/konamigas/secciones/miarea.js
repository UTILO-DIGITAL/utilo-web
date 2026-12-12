/*
 * Partidos y «Tú» del área de jugadora de Konamigas · T0338 (K7) · clientes/konamigas/modulos/miarea de utilo-apps
 *
 * Lo primero que ve una jugadora o una capitana al entrar con su código, como la maqueta aprobada por Javi el 11/12/2026
 * (https://claude.ai/artifact/J58fi5SmxG25f2Q7kTkwhL):
 * - Partidos: «Próximos» (el siguiente, grande, con el puesto del rival; debajo, los demás de todos sus equipos por fecha)
 *   y «Jugados» (esta temporada, con el resultado y sus goles). Al tocar uno, su ficha: cuándo, dónde (con «Cómo llegar»),
 *   la liga y cómo viene el rival (puesto, puntos, últimos resultados, goles por partido, su goleadora y la última vez).
 * - Sin calendario todavía (inscrita, con la liga sin cerrar) o sin equipo esta temporada: lo dice, con qué hacer.
 * - «Tú», en el Perfil del marco (bajo su nombre): sus goles y los partidos de su equipo esta temporada, el puesto de cada
 *   equipo, todas sus temporadas y su ficha (solo leer; los correos, en «Tus correos» del marco).
 * Todo lo calcula la base (public.mi_area, 20261211200000_mi_area.sql); aquí solo se ordena y se pinta. Se pinta al momento
 * con lo guardado en este dispositivo y se pone al día por detrás. El equipo, en miequipo.js. Prueba: herramientas/probar-miarea.js.
 */
(function () {
  'use strict';

  /* ======================= cálculos (sin pantalla: los prueba probar-miarea.js) ======================= */

  var DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  var DIAS_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function texto(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fecha(s) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function dias(a, b) { var x = fecha(a), y = fecha(b); return x && y ? Math.round((y - x) / 864e5) : null; }
  /** «lun 8 mar». */
  function corta(s) { var d = fecha(s); return d ? DIAS[d.getDay()] + ' ' + d.getDate() + ' ' + MESES[d.getMonth()] : ''; }
  /** «lunes 8 de marzo». */
  function larga(s) { var d = fecha(s); return d ? DIAS_L[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES_L[d.getMonth()] : ''; }
  /** Cuándo es, en palabras, desde hoy: «Hoy», «Mañana», «Este sábado» (en 6 días o menos) o «Sábado 13 de marzo». */
  function cuando(f, hoy) {
    var n = dias(hoy, f), d = fecha(f);
    if (n === null) return '';
    if (n === 0) return 'Hoy';
    if (n === 1) return 'Mañana';
    if (n > 1 && n <= 6) return 'Este ' + DIAS_L[d.getDay()];
    var l = larga(f);
    return l.charAt(0).toUpperCase() + l.slice(1);
  }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  /** «2,4»: goles por partido con una cifra decimal. */
  function media(goles, pj) { return pj ? (Math.round(goles / pj * 10) / 10).toString().replace('.', ',') : null; }
  function puesto(p) { return p ? p + '.ª' : ''; }
  /** «611 00 00 02»: un teléfono español para leerlo (sin el +34); otro, tal cual. */
  function telefono(t) { var n = String(t || '').replace(/[^\d+]/g, '').replace(/^\+34/, ''); return /^\d{9}$/.test(n) ? n.replace(/(\d{3})(\d{2})(\d{2})(\d{2})/, '$1 $2 $3 $4') : String(t || ''); }

  /** Los próximos: programados de hoy en adelante, por fecha y hora. */
  function proximos(d) {
    var hoy = d.hoy;
    return (d.partidos || []).filter(function (p) { return p.estado === 'Programado' && String(p.fecha) >= hoy; })
      .sort(function (a, b) { return (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')); });
  }
  /** Los jugados (y los que ya pasaron sin resultado, aplazados o suspendidos), del más nuevo al más viejo. */
  function jugados(d) {
    var hoy = d.hoy;
    return (d.partidos || []).filter(function (p) { return !(p.estado === 'Programado' && String(p.fecha) >= hoy); })
      .sort(function (a, b) { return (b.fecha + (b.hora || '')).localeCompare(a.fecha + (a.hora || '')); });
  }
  /** Ganado, empate o perdido (G, E, P) de un partido jugado, o '' si no tiene resultado. */
  function resultado(p) {
    if (p.estado !== 'Jugado' || p.mios == null || p.suyos == null) return '';
    return p.mios > p.suyos ? 'G' : p.mios < p.suyos ? 'P' : 'E';
  }
  /** Lo que se dice de un partido sin resultado: «Aplazado», «Suspendido» o «Sin resultado todavía». */
  function sinResultado(p) {
    if (p.estado === 'Aplazado') return 'Aplazado';
    if (p.estado === 'Suspendido') return 'Suspendido';
    return 'Sin resultado todavía';
  }
  /** «Ganasteis 3–1», «Empatasteis 2–2», «Perdisteis 1–4» (con la fecha, para «la última vez»). */
  function frase(mios, suyos) {
    return (mios > suyos ? 'Ganasteis ' : mios < suyos ? 'Perdisteis ' : 'Empatasteis ') + mios + '–' + suyos;
  }
  /** Sus equipos de ahora que aún no tienen partidos (sin liga o sin calendario): «sin calendario». */
  function sinCalendario(d) {
    return (d.equipos || []).filter(function (e) {
      return e.estado !== 'Baja' && !(d.partidos || []).some(function (p) { return p.equipo === e.id; });
    });
  }
  /** Sus números de esta temporada: goles, partidos de su equipo y puestos. */
  function numeros(d) {
    var t = (d.temporadas || []).filter(function (x) { return d.temporada && x.id === d.temporada.id; })[0] || { goles: 0, partidos: 0 };
    return { goles: t.goles || 0, partidos: t.partidos || 0,
      puestos: (d.equipos || []).filter(function (e) { return e.puesto; }).map(function (e) { return { equipo: e.nombre, puesto: e.puesto, liga: e.liga_nombre }; }) };
  }

  /* ======================= pantalla ======================= */

  var ICO = {
    mapa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>',
    flecha: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    atras: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>'
  };

  function chip(p, d) {
    // Solo si juega en más de un equipo: con uno, decirlo en cada fila es ruido.
    if ((d.equipos || []).length < 2) return '';
    var e = (d.equipos || []).filter(function (x) { return x.id === p.equipo; })[0] || {};
    return '<span class="ma-chip' + (e.kopa ? ' ma-chip-k' : '') + '">' + texto(e.kopa ? 'Kopa' : (p.liga || e.liga_nombre || '')) + '</span>';
  }

  function htmlProximo(p, d) {
    var cv = p.como_viene || {};
    return '<button type="button" class="ma-prox" data-ma-ficha="' + texto(p.id) + '">' +
      '<span class="ma-prox-cuando">' + texto(cuando(p.fecha, d.hoy)) + '</span>' +
      '<span class="ma-prox-hora">' + texto(p.hora || '--:--') + '</span>' +
      '<span class="ma-prox-vs">contra ' + texto(p.rival_nombre) + '</span>' +
      (cv.puesto ? '<span class="ma-prox-l">' + texto(puesto(cv.puesto) + ' de ' + (p.liga || 'la liga')) + '</span>' : '') +
      '<span class="ma-prox-l">' + texto([p.campo, p.instalacion_nombre || p.instalacion].filter(Boolean).join(', ')) + '</span>' +
      ((d.equipos || []).length > 1 ? '<span class="ma-prox-eq">' + texto(p.equipo_nombre) + '</span>' : '') + '</button>';
  }

  function fila(p, d, jugado) {
    var r = resultado(p);
    var izq = jugado
      ? '<span class="ma-f-d">' + texto(corta(p.fecha)) + '<b class="' + (r ? 'ma-r-' + r : '') + '">' + (r ? texto(p.mios + '–' + p.suyos) : '—') + '</b></span>'
      : '<span class="ma-f-d">' + texto(corta(p.fecha)) + '<b>' + texto(p.hora || '--:--') + '</b></span>';
    var abajo = jugado && !r ? sinResultado(p) : [p.campo, p.instalacion].filter(Boolean).join(', ');
    var der = jugado && p.mis_goles ? '<span class="ma-gol">' + texto(plural(p.mis_goles, 'gol', 'goles')) + '</span>' : chip(p, d);
    return '<li><button type="button" class="ma-f" data-ma-ficha="' + texto(p.id) + '">' + izq +
      '<span class="ma-f-q">contra ' + texto(p.rival_nombre) + '<small>' + texto(abajo) + '</small></span>' + der + '</button></li>';
  }

  function htmlPartidos(d, S) {
    var eqs = d.equipos || [];
    if (!eqs.length) {
      return '<div class="ma-vacio"><h2>Esta temporada no estás en ningún equipo</h2>' +
        '<p>Si tu equipo ya está inscrito, inscríbete en él con el enlace que te pase tu capitana. Si no tienes equipo, apúntate y Konamigas te ayuda a encontrar uno.</p>' +
        '<div class="n-botones"><a class="u-btn u-btn-accion" href="../inscribir/?f=jugadora">Inscribirme en un equipo</a><a class="u-btn" href="../inscribir/?f=banco">Busco equipo</a></div>' +
        ((d.temporadas || []).length ? '<p class="u-nota">Tus temporadas pasadas siguen en tu perfil.</p>' : '') + '</div>';
    }
    var prox = proximos(d), jug = jugados(d), sin = sinCalendario(d);
    var h = '<div class="ma-seg" role="tablist">' + [['prox', 'Próximos'], ['jug', 'Jugados']].map(function (x) {
      return '<button type="button" role="tab" aria-selected="' + (S.vista === x[0]) + '" data-ma-vista="' + x[0] + '">' + x[1] + '</button>';
    }).join('') + '</div>';
    var avisoSin = sin.map(function (e) {
      return '<div class="ma-sin"><b>' + texto(e.nombre) + ': aún sin calendario</b><span>' +
        texto((e.liga ? 'Konamigas está preparando los partidos de ' + (e.liga_nombre || 'vuestra liga') : 'Konamigas está haciendo las ligas de ' + (e.competicion || 'la competición')) +
          '. Cuando estén, los verás aquí con el día, la hora y el campo.' + (e.empieza && e.empieza >= d.hoy ? ' Empieza el ' + larga(e.empieza) + '.' : '')) + '</span></div>';
    }).join('');
    if (S.vista === 'jug') {
      h += jug.length ? '<ul class="ma-lista">' + jug.map(function (p) { return fila(p, d, true); }).join('') + '</ul>'
        : '<p class="u-vacio">Aún no has jugado ningún partido esta temporada.</p>';
      return h;
    }
    if (!prox.length) {
      h += avisoSin || '<p class="u-vacio">No tienes partidos programados. Cuando Konamigas ponga los siguientes, saldrán aquí.</p>';
      return h;
    }
    h += htmlProximo(prox[0], d);
    if (prox.length > 1) h += '<h3 class="ma-grupo">Después</h3><ul class="ma-lista">' + prox.slice(1).map(function (p) { return fila(p, d, false); }).join('') + '</ul>';
    h += avisoSin;
    h += '<a class="ma-enl" href="?s=ligas">Clasificación y resultados ' + ICO.flecha + '</a>';
    return h;
  }

  function htmlRival(p) {
    var cv = p.como_viene || {}, u = p.ultimo;
    var filas = [];
    var gf = media(cv.gf, cv.pj), gc = media(cv.gc, cv.pj);
    if (gf !== null) filas.push(['Marca', '<b>' + texto(gf) + '</b> goles por partido']);
    if (gc !== null) filas.push(['Encaja', '<b>' + texto(gc) + '</b> goles por partido']);
    if (cv.goleadora) filas.push(['Su goleadora', texto(cv.goleadora.nombre) + ', ' + texto(plural(cv.goleadora.goles, 'gol', 'goles'))]);
    filas.push(['La última vez', u ? texto(frase(u.mios, u.suyos)) + '<small>' + texto(larga(u.fecha)) + '</small>' : 'Primer partido contra ellas']);
    var racha = String(cv.racha || '').split('').filter(Boolean);
    return '<section class="ma-rival"><h3 class="ma-grupo">El rival</h3><div class="ma-caja">' +
      '<div class="ma-rival-cab"><b>' + texto(p.rival_nombre) + '</b>' + (cv.puesto ? '<span>' + texto(puesto(cv.puesto) + ' de ' + (p.liga || 'la liga') + ', ' + plural(cv.pts || 0, 'punto', 'puntos')) + '</span>' : '<span>Aún sin partidos en ' + texto(p.liga || 'esta liga') + '</span>') + '</div>' +
      (racha.length ? '<div class="ma-racha"><span>Últimos</span>' + racha.map(function (r) {
        return '<i class="ma-r-' + r + '" title="' + ({ G: 'Ganado', E: 'Empate', P: 'Perdido' }[r]) + '">' + r + '</i>';
      }).join('') + '</div>' : '') +
      '<dl class="ma-dl">' + filas.map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + f[1] + '</dd></div>'; }).join('') + '</dl></div></section>';
  }

  function htmlFicha(p, d) {
    var r = resultado(p), jugado = p.estado !== 'Programado' || String(p.fecha) < d.hoy;
    var mio = p.equipo_nombre, suyo = p.rival_nombre;
    var centro = r ? p.mios + '–' + p.suyos : (jugado ? '—' : (p.hora || '--:--'));
    var vs = p.local ? [mio, centro, suyo] : [suyo, r ? p.suyos + '–' + p.mios : centro, mio];
    var donde = [p.campo, p.instalacion_nombre || p.instalacion].filter(Boolean).join(', ');
    return '<button type="button" class="ma-atras" data-ma-volver>' + ICO.atras + 'Tus partidos</button>' +
      '<div class="ma-vs"><span>' + texto(vs[0]) + '</span><b>' + texto(vs[1]) + '</b><span>' + texto(vs[2]) + '</span></div>' +
      '<p class="ma-vs-l">' + texto([p.liga, p.jornada ? 'jornada ' + p.jornada : '', p.ronda || ''].filter(Boolean).join(', ')) + '</p>' +
      (jugado && !r ? '<p class="ma-estado">' + texto(sinResultado(p) + (p.motivo ? ': ' + p.motivo : '')) + '</p>' : '') +
      (r && p.mis_goles ? '<p class="ma-estado ma-estado-gol">Marcaste ' + texto(plural(p.mis_goles, 'gol', 'goles')) + '</p>' : '') +
      '<div class="ma-caja"><dl class="ma-dl">' +
        '<div><dt>Cuándo</dt><dd>' + texto(cuando(p.fecha, d.hoy) === 'Hoy' || cuando(p.fecha, d.hoy) === 'Mañana' ? cuando(p.fecha, d.hoy) + ', ' + larga(p.fecha) : larga(p.fecha).replace(/^./, function (c) { return c.toUpperCase(); })) + (p.hora ? '<small>a las ' + texto(p.hora) + '</small>' : '') + '</dd></div>' +
        (donde ? '<div><dt>Dónde</dt><dd>' + texto(donde) + (p.direccion ? '<small>' + texto(p.direccion) + '</small>' : '') + '</dd></div>' : '') +
      '</dl></div>' +
      (!jugado || !r ? htmlRival(p) : '') +
      '<div class="n-botones ma-botones">' + (p.mapa && !jugado ? '<a class="u-btn" href="' + texto(p.mapa) + '" target="_blank" rel="noopener">' + ICO.mapa + 'Cómo llegar</a>' : '') +
      '<a class="u-btn" href="?s=ligas">Ver ' + texto(p.liga || 'la liga') + '</a></div>';
  }

  function esqueleto() { return '<div class="ma-esq" aria-hidden="true"><i class="ma-esq-seg"></i><i class="ma-esq-prox"></i><i></i><i></i><i></i></div>'; }

  /* ======================= «Tú», en el Perfil ======================= */

  function htmlTu(d) {
    if (!d.ficha && !(d.equipos || []).length && !(d.temporadas || []).length) return '';
    var n = numeros(d), h = '';
    // Cada cifra con su palabra y su ayuda: [cifra, palabra, ayuda].
    var cifras = [[n.goles, n.goles === 1 ? 'gol' : 'goles', 'esta temporada'], [n.partidos, n.partidos === 1 ? 'partido' : 'partidos', 'de tu equipo']];
    if (n.puestos.length === 1) cifras.push([puesto(n.puestos[0].puesto), n.puestos[0].equipo, 'en ' + (n.puestos[0].liga || 'su liga')]);
    if ((d.equipos || []).length || (d.temporadas || []).length) {
      h += '<div class="ma-cifras">' + cifras.map(function (c) {
        return '<div><b>' + texto(c[0]) + '</b><span>' + texto(c[1]) + '</span><small>' + texto(c[2]) + '</small></div>';
      }).join('') + '</div>';
      if (n.puestos.length > 1) h += '<ul class="ma-puestos">' + n.puestos.map(function (x) { return '<li><b>' + texto(puesto(x.puesto)) + '</b> ' + texto(x.equipo) + '<small>' + texto(x.liga || '') + '</small></li>'; }).join('') + '</ul>';
    }
    var ts = d.temporadas || [];
    h += '<h3 class="ma-grupo">Todas tus temporadas</h3>' + (ts.length ? '<ul class="ma-lista ma-temps">' + ts.map(function (t) {
      return '<li><span class="ma-f-q">' + texto(t.nombre) + '<small>' + texto((t.equipos || []).map(function (e) { return e.nombre + (e.liga ? ', ' + e.liga : ''); }).join(' y ')) + '</small></span>' +
        '<span class="ma-t-n"><b>' + texto(t.goles || 0) + '</b> ' + ((t.goles || 0) === 1 ? 'gol' : 'goles') + '<small>' + texto(plural(t.partidos || 0, 'partido', 'partidos')) + '</small></span></li>';
    }).join('') + '</ul>' : '<p class="u-vacio">Aún no tienes ninguna temporada.</p>') +
      '<p class="u-nota">Las temporadas de antes salen cuando Konamigas cargue el histórico.</p>';
    var f = d.ficha;
    if (f) {
      var datos = [['Teléfono', telefono(f.telefono)], ['Correo', f.email], ['Instagram', f.instagram ? '@' + String(f.instagram).replace(/^@/, '') : ''], ['Idioma', f.idioma],
        ['Documento', f.documento ? (f.tipo_documento || 'Documento') + ' •••••' + f.documento : ''], ['En lo público', f.publico]].filter(function (x) { return x[1]; });
      h += '<h3 class="ma-grupo">Tus datos</h3><div class="ma-caja"><dl class="ma-dl">' + datos.map(function (x) { return '<div><dt>' + texto(x[0]) + '</dt><dd>' + texto(x[1]) + '</dd></div>'; }).join('') + '</dl></div>' +
        '<p class="u-nota">¿Algo está mal? Díselo a tu capitana o escribe a Konamigas: aquí no se cambia.</p>';
    }
    return h;
  }

  /* ======================= datos ======================= */

  var CLAVE = 'konamigas-miarea:';
  var ULTIMO = {};
  function leerLocal(k) { try { return JSON.parse(localStorage.getItem(CLAVE + k) || 'null'); } catch (e) { return null; } }
  function guardarLocal(k, v) { try { localStorage.setItem(CLAVE + k, JSON.stringify(v)); } catch (e) {} }
  /** Lo de mi_area(): al momento lo guardado (si hay) y después lo de la base. Lo comparten Partidos, Equipo y el Perfil. */
  function pedir(ctx, cada) {
    var k = String(ctx.personaId || ctx.correo || ctx.persona || '');
    var g = ULTIMO[k] || leerLocal(k);
    if (g && cada) cada(g.d, true);
    if (ULTIMO[k] && Date.now() - ULTIMO[k].t < 20000) return Promise.resolve(ULTIMO[k].d);
    return ctx.llamar('mi_area', [{}]).then(function (d) {
      ULTIMO[k] = { t: Date.now(), d: d };
      guardarLocal(k, { d: d });
      if (cada) cada(d, false);
      return d;
    });
  }

  var API = {
    proximos: proximos, jugados: jugados, resultado: resultado, sinResultado: sinResultado, frase: frase, cuando: cuando, corta: corta,
    larga: larga, media: media, sinCalendario: sinCalendario, numeros: numeros, htmlPartidos: htmlPartidos, htmlFicha: htmlFicha,
    htmlRival: htmlRival, htmlTu: htmlTu, pedir: pedir, texto: texto
  };
  if (typeof module !== 'undefined') module.exports = API;
  if (typeof window === 'undefined') return;
  window.MIAREA = API;
  if (!window.UN) return;

  window.UN.registrar('MIAREA', {
    abrir: function (el, ctx) {
      var S = { vista: 'prox', ficha: '', d: null };
      el.classList.add('ma');
      el.innerHTML = esqueleto();
      function pintar(d) {
        if (!ctx.abierta()) return;
        S.d = d;
        var p = S.ficha && (d.partidos || []).filter(function (x) { return x.id === S.ficha; })[0];
        el.innerHTML = p ? htmlFicha(p, d) : htmlPartidos(d, S);
      }
      pedir(ctx, pintar).catch(function (e) {
        if (!ctx.abierta()) return;
        if (S.d) { ctx.aviso('No se ha podido poner al día: ' + e.message); return; }
        el.innerHTML = '<div class="ma-vacio"><h2>No se han podido cargar tus partidos</h2><p>' + texto(e.message) + ' Comprueba la conexión y vuelve a abrir Partidos.</p></div>';
      });
      el.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('[data-ma-vista], [data-ma-ficha], [data-ma-volver]') : null;
        if (!t || !S.d) return;
        if (t.hasAttribute('data-ma-vista')) { S.vista = t.getAttribute('data-ma-vista'); pintar(S.d); return; }
        if (t.hasAttribute('data-ma-ficha')) { S.ficha = t.getAttribute('data-ma-ficha'); pintar(S.d); window.scrollTo(0, 0); return; }
        if (t.hasAttribute('data-ma-volver')) { S.ficha = ''; pintar(S.d); }
      });
    },
    perfil: function (el, ctx) {
      el.classList.add('ma', 'ma-perfil');
      el.innerHTML = '<div class="ma-esq" aria-hidden="true"><i></i><i></i></div>';
      var D = null;
      pedir(ctx, function (d) {
        if (!document.body.contains(el)) return;
        D = d;
        var h = htmlTu(d);
        el.hidden = !h;
        el.innerHTML = h;
      }).catch(function (e) {
        if (!document.body.contains(el) || D) return;
        el.innerHTML = '<p class="u-nota">No se han podido leer tus números: ' + texto(e.message) + '</p>';
      });
    }
  });
})();
