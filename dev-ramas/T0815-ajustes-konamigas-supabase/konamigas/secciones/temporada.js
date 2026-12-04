/*
 * Temporada · plataforma de Konamigas sobre Supabase (T0815, K6) · clientes/konamigas/modulos/temporada de utilo-apps
 *
 * Los pasos de «Preparar» la temporada, solo para las socias y los socios, con la maqueta aprobada por Javi el 04/12/2026
 * (https://claude.ai/artifact/88mbM9qLEHn7fq6FBjtEuk; los pasos, de la de T0813). Lo que se hace después (inscribir,
 * repartir, avisar, colores, calendario…) llega con T0818.
 * - Arriba, la temporada y una tarjeta por competición con sus pasos de preparar: Fechas, Ligas (Grupos en la Kopa), Campos
 *   y Tarifas, cada uno con lo que falta en palabras. Campos y Tarifas llevan a Ajustes con la temporada elegida.
 * - Fechas: cuándo empieza y acaba, y los días sin partidos (festivos y descansos, juntos si son seguidos), con los traídos
 *   que cambian cada año marcados «Revisar» (caso 4).
 * - Ligas: la competición (cómo se juega, si se paga aparte o va incluida, caso 2) y sus ligas, cada una con su día, nivel,
 *   gestor y horarios (día, hora, campo y árbitro). Dos horarios en el mismo campo a la vez no los deja la base.
 * - Temporada nueva: «Traer la temporada anterior» (caso 1: competiciones, ligas con horarios, campos con su último precio,
 *   festivos y tarifas, con sus fechas un año después; se puede deshacer) o empezar de cero.
 * Los cálculos (CALC) se prueban en node (herramientas/probar-configuracion.js). Estilos: los de Konamigas de estilos/base.css (.aj5-*).
 */
(function () {
  'use strict';

  var TABLAS = ['TEMPORADAS', 'COMPETICIONES', 'COMPETICIONES_ORIGEN', 'FORMATOS', 'LIGAS', 'HUECOS', 'INSTALACIONES', 'CAMPOS', 'CAMPOS_TEMPORADA',
    'CAMPOS_PRECIOS', 'DISPONIBILIDAD_CAMPOS', 'CALENDARIO', 'TARIFAS', 'STAFF'];
  var CAMBIA = {
    ajustes_temporada_nueva: ['TEMPORADAS'],
    ajustes_traer_temporada: ['TEMPORADAS', 'COMPETICIONES', 'COMPETICIONES_ORIGEN', 'LIGAS', 'HUECOS', 'CAMPOS_TEMPORADA', 'CAMPOS_PRECIOS', 'CALENDARIO', 'TARIFAS'],
    ajustes_temporada_quitar: ['TEMPORADAS', 'COMPETICIONES', 'COMPETICIONES_ORIGEN', 'LIGAS', 'HUECOS', 'CAMPOS_TEMPORADA', 'CAMPOS_PRECIOS', 'CALENDARIO', 'TARIFAS'],
    ajustes_arbitro_horario: ['HUECOS']
  };
  var DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  var TIPOS = ['Liga', 'Copa', 'Supercopa', 'Kopa di Mondo', 'Torneo'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  /* ======================= cálculos (sin pantalla; se prueban en node) ======================= */

  function dos(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate()); }
  function hoy() { return iso(new Date()); }
  function deIso(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function sumarDias(s, n) { var d = deIso(s); if (!d) return ''; d.setDate(d.getDate() + n); return iso(d); }
  function fecha(s, corta) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + (corta ? '' : '/' + m[1]) : String(s || ''); }
  function diaSemana(s) { var d = deIso(s); return d ? DIAS[(d.getDay() + 6) % 7] : ''; }
  function num(v) { return typeof v === 'number' ? v : String(v == null ? '' : v).trim() === '' ? NaN : Number(String(v).replace(',', '.')); }
  function euros(n) { n = Math.round(num(n) * 100) / 100; return isNaN(n) ? '' : (n % 1 ? n.toFixed(2).replace('.', ',') : String(n)) + ' €'; }
  function orden(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function indice(filas, k) { var o = {}; (filas || []).forEach(function (f) { o[String(f[k || 'ID'])] = f; }); return o; }
  function si(v) { return v === true || v === 'true'; }
  function hora(h) { return String(h || '').slice(0, 5); }

  function temporadas(filas) { return (filas || []).slice().sort(function (a, b) { return orden(String(b.FECHA_INICIO), String(a.FECHA_INICIO)); }); }
  function temporadaDe(filas, h) {
    var l = temporadas(filas), d = h || hoy();
    return l.filter(function (t) { return t.FECHA_INICIO <= d && d <= t.FECHA_FIN; })[0] || l[0] || null;
  }
  /** «Marzo de 2027», «Del 14/09/2026 al 15/06/2027». */
  function cuando(c) {
    var a = deIso(c.FECHA_INICIO), b = deIso(c.FECHA_FIN);
    if (!a || !b) return '';
    if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return MESES[a.getMonth()].replace(/^./, function (x) { return x.toUpperCase(); }) + ' de ' + a.getFullYear();
    return 'Del ' + fecha(c.FECHA_INICIO) + ' al ' + fecha(c.FECHA_FIN);
  }
  /** Un texto con años movidos n años («Liga 2026-2027» → «Liga 2027-2028»), como hace la base al traer la temporada. */
  function moverAnos(t, n) { return String(t || '').replace(/\b(20\d\d)\b/g, function (y) { return String(+y + n); }); }
  /** Un año después, en el mismo día de la semana (52 semanas). */
  function anoDespues(s) { return sumarDias(s, 364); }

  /** Los días sin partidos de la temporada, juntos los seguidos con el mismo motivo: [{ desde, hasta, motivo, festivo, revisar, fechas }]. */
  function diasSinPartidos(cal, temp) {
    var l = (cal || []).filter(function (c) { return !temp || (c.FECHA >= temp.FECHA_INICIO && c.FECHA <= temp.FECHA_FIN); })
      .sort(function (a, b) { return orden(a.FECHA, b.FECHA); });
    var out = [];
    l.forEach(function (c) {
      var u = out[out.length - 1];
      if (u && u.motivo === c.MOTIVO && sumarDias(u.hasta, 1) === c.FECHA) { u.hasta = c.FECHA; u.fechas.push(c.FECHA); u.revisar = u.revisar || si(c.REVISAR); return; }
      out.push({ desde: c.FECHA, hasta: c.FECHA, motivo: c.MOTIVO, festivo: si(c.FESTIVO), revisar: si(c.REVISAR), fechas: [c.FECHA] });
    });
    return out;
  }
  /** «Del 21/12 al 06/01» o «Lunes 12/10». */
  function rango(d) { return d.desde === d.hasta ? diaSemana(d.desde) + ' ' + fecha(d.desde, true) : 'Del ' + fecha(d.desde, true) + ' al ' + fecha(d.hasta, true); }

  /** Lo que falta para cada paso de preparar de una competición: { fechas, ligas, campos, tarifas }, cada uno { ok, texto }. */
  function pasos(c, M) {
    var ligas = M.ligas.filter(function (l) { return l.ID_COMPETICION === c.ID; });
    var sinHorarios = ligas.filter(function (l) { return !M.huecos.some(function (h) { return h.ID_LIGA === l.ID; }); });
    var dias1 = diasSinPartidos(M.cal, c);
    var contratados = M.ct.filter(function (x) { return x.ID_TEMPORADA === c.ID_TEMPORADA && x.ESTADO === 'Contratado'; });
    var tarifa = M.tarifas.filter(function (t) { return t.ID_TEMPORADA === c.ID_TEMPORADA && t.CONCEPTO === 'Inscripción equipo' && t.REF_ID === c.ID; });
    var sinIva = M.tarifas.filter(function (t) { return t.ID_TEMPORADA === c.ID_TEMPORADA && !t.TIPO_IVA; });
    var revisar = dias1.filter(function (d) { return d.revisar; }).length;
    var grupo = c.TIPO === 'Kopa di Mondo' || c.TIPO === 'Copa' || c.TIPO === 'Torneo' ? 'grupos' : 'ligas';
    var nombre = grupo === 'grupos' ? (ligas.length === 1 ? 'grupo' : 'grupos') : (ligas.length === 1 ? 'liga' : 'ligas');
    return {
      fechas: { ok: !revisar, texto: revisar ? (revisar === 1 ? '1 día por revisar' : revisar + ' días por revisar') : dias1.length ? cuando(c) + ', ' + dias1.length + ' sin partidos' : cuando(c) },
      ligas: { ok: ligas.length > 0 && !sinHorarios.length, grupos: grupo === 'grupos',
        texto: !ligas.length ? 'Sin ' + (grupo === 'grupos' ? 'grupos' : 'ligas') : ligas.length + ' ' + nombre + (sinHorarios.length ? ', ' + sinHorarios.length + ' sin horarios' : '') },
      campos: { ok: contratados.length > 0, texto: contratados.length ? contratados.length + (contratados.length === 1 ? ' campo contratado' : ' campos contratados') : 'Ningún campo contratado' },
      tarifas: { ok: (si(c.INCLUIDA) || tarifa.length > 0) && !sinIva.length,
        texto: si(c.INCLUIDA) ? 'Incluida, sin cobro' + (sinIva.length ? '; falta un IVA' : '') : tarifa.length ? euros(tarifa[tarifa.length - 1].PRECIO) + ' por equipo' + (num(c.SENAL) > 0 ? ', señal de ' + euros(c.SENAL) : '') + (sinIva.length ? '; falta un IVA' : '') : 'Sin precio de inscripción' }
    };
  }
  /** Los horarios de una liga, por día y hora. */
  function horarios(huecos, liga) {
    return (huecos || []).filter(function (h) { return h.ID_LIGA === liga; }).sort(function (a, b) { return DIAS.indexOf(a.DIA_SEMANA) - DIAS.indexOf(b.DIA_SEMANA) || orden(hora(a.HORA), hora(b.HORA)); });
  }
  /** T0837 (L39) · ¿Cae un horario fuera de lo que da la instalación? Se mira la franja de su campo ese día de la semana en la
   *  temporada (con los minutos del partido, también pasada la medianoche). Devuelve el aviso o ''. No se impide: hoy
   *  Konamigas lo avisa y decide. */
  function fueraDeFranja(h, minutos, temp, ct, disp) {
    var min = function (x) { var m = /^(\d{1,2}):(\d{2})/.exec(String(x || '')); return m ? +m[1] * 60 + +m[2] : NaN; };
    var c = (ct || []).filter(function (x) { return x.ID_TEMPORADA === temp && x.ID_CAMPO === h.ID_CAMPO; })[0];
    if (!c) return 'Ese campo no está en la temporada';
    var fr = (disp || []).filter(function (d) { return d.ID_CAMPO_TEMPORADA === c.ID && d.DIA_SEMANA === h.DIA_SEMANA; });
    if (!fr.length) return 'El campo no está disponible los ' + String(h.DIA_SEMANA || '').toLowerCase();
    var a = min(h.HORA), b = a + (num(minutos) || 0);
    var cabe = fr.some(function (d) { var x = min(d.HORA_DESDE), y = min(d.HORA_HASTA); if (y <= x) y += 1440; return a >= x && b <= y; });
    return cabe ? '' : 'Fuera de las horas del campo (' + fr.map(function (d) { return hora(d.HORA_DESDE) + ' a ' + hora(d.HORA_HASTA); }).join(', ') + ')';
  }
  /** T0837 (L27) · Una temporada que ya acabó se puede corregir, avisando. */
  function acabada(temp, h) { return !!temp && !!temp.FECHA_FIN && temp.FECHA_FIN < (h || hoy()); }
  /** Lo que se trae de la temporada de origen: competiciones y campos (los descartados, sin marcar) y los festivos por revisar. */
  function propuestaTraer(M, origen) {
    var comps = M.comps.filter(function (c) { return c.ID_TEMPORADA === origen.ID; }).sort(function (a, b) { return orden(a.FECHA_INICIO, b.FECHA_INICIO); });
    var campos = M.ct.filter(function (x) { return x.ID_TEMPORADA === origen.ID; }).map(function (x) {
      var c = M.ixCampos[x.ID_CAMPO] || {}, i = M.ixIns[c.ID_INSTALACION] || {};
      // Su último precio: el de la última fila de CAMPOS_PRECIOS (desde una fecha) o, si no hay, el de la temporada.
      var ult = (M.precios || []).filter(function (p) { return p.ID_CAMPO_TEMPORADA === x.ID; }).sort(function (a, b) { return orden(b.FECHA_DESDE, a.FECHA_DESDE); })[0];
      return { id: x.ID_CAMPO, nombre: (i.NOMBRE ? i.NOMBRE + ', ' : '') + (c.NOMBRE || x.ID_CAMPO), estado: x.ESTADO, precio: num(ult ? ult.PRECIO_HORA : x.PRECIO_HORA), marcado: x.ESTADO !== 'Descartado' };
    }).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre), 'es'); });
    var dias1 = diasSinPartidos(M.cal, origen);
    var revisar = dias1.filter(function (d) { return /sant[ao]|pascua|pentecost|corpus|carnaval|ceniza|ramos/i.test(d.motivo) || !d.festivo; });
    return { comps: comps, campos: campos, festivos: dias1, revisar: revisar };
  }

  function limpio(e) {
    var s = String((e && e.message) || e || '').replace(/^\w+:\s*/, '');
    // «HORA: a esa hora el Campo 2…» → «A esa hora…»; pero «HORA: es obligatoria.» dice qué falta: la columna, en palabras.
    var m = /^([A-Z_]+(?: o [A-Z_]+)?(?:, [A-Z_]+)*(?: y [A-Z_]+)?):\s*(.*)$/.exec(s);
    if (m) s = /^(es obligatoria|no es|«)/.test(m[2]) ? m[1].toLowerCase().replace(/^id_/, '').replace(/_/g, ' ') + ': ' + m[2] : m[2];
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  var CALC = { cuando: cuando, moverAnos: moverAnos, anoDespues: anoDespues, diasSinPartidos: diasSinPartidos, rango: rango, pasos: pasos,
    horarios: horarios, propuestaTraer: propuestaTraer, fueraDeFranja: fueraDeFranja, acabada: acabada, temporadaDe: temporadaDe, limpio: limpio, TABLAS: TABLAS, CAMBIA: CAMBIA };
  if (typeof module !== 'undefined' && module.exports) { module.exports = CALC; return; }

  /* ======================= pantalla ======================= */

  function texto(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function opciones(vs, sel, vacio) {
    return (vacio !== undefined ? '<option value="">' + texto(vacio) + '</option>' : '') + vs.map(function (o) {
      if (!Array.isArray(o)) o = [o, o];
      return '<option value="' + texto(o[0]) + '"' + (String(o[0]) === String(sel == null ? '' : sel) ? ' selected' : '') + '>' + texto(o[1]) + '</option>';
    }).join('');
  }
  var ICO_MAS = '<svg class="u-icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  var ICO_ATRAS = '<svg class="u-icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
  var ICO_OK = '<svg class="u-icono" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/></svg>';
  var ICO_FALTA = '<svg class="u-icono" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.3v.2"/></svg>';
  function nada() {}

  window.UN.registrar('TEMPORADA', {
    abrir: function (el, ctx) {
      var T = ctx.tablas;
      // S.vista: '' (los pasos), 'fechas', 'ligas' (con S.comp y S.liga) o 'nueva' (traer o empezar de cero).
      var S = { temp: '', vista: '', comp: '', liga: '', deshacer: '' };

      el.classList.add('aj5');
      el.innerHTML = '<div class="aj5-barra"><label class="aj5-temp"><span class="u-oculto">Temporada</span><select id="tp-temp"></select></label>' +
        '<button type="button" class="u-btn" id="tp-nueva">' + ICO_MAS + '<span>Temporada nueva</span></button></div>' +
        '<div class="aj5-cuerpo" id="tp-cuerpo"><div class="kz-centro" role="status"><div class="u-carga"></div></div></div>' +
        '<div class="u-velo" id="tp-velo"><div class="u-ventana" role="dialog" aria-modal="true" aria-labelledby="tp-vt"><div class="n-ventana" id="tp-vent"></div></div></div>';
      var $ = function (id) { return el.querySelector('#' + id); };
      var cuerpo = $('tp-cuerpo'), velo = $('tp-velo'), vent = $('tp-vent');

      var M = {};
      function preparar() {
        M = { temps: temporadas(T.filas('TEMPORADAS')), comps: T.filas('COMPETICIONES'), origen: T.filas('COMPETICIONES_ORIGEN'), formatos: T.filas('FORMATOS'),
          ligas: T.filas('LIGAS'), huecos: T.filas('HUECOS'), ins: T.filas('INSTALACIONES'), campos: T.filas('CAMPOS'), ct: T.filas('CAMPOS_TEMPORADA'),
          cal: T.filas('CALENDARIO'), tarifas: T.filas('TARIFAS'), staff: T.filas('STAFF'), precios: T.filas('CAMPOS_PRECIOS'), disp: T.filas('DISPONIBILIDAD_CAMPOS') };
        M.ixCampos = indice(M.campos); M.ixIns = indice(M.ins); M.ixComp = indice(M.comps); M.ixStaff = indice(M.staff);
        M.temp = M.temps.filter(function (t) { return t.ID === S.temp; })[0] || temporadaDe(M.temps, hoy());
        if (M.temp) S.temp = M.temp.ID;
      }
      function llamar(fn, args) {
        return ctx.llamar(fn, [args]).then(function (r) { return T.refrescar(CAMBIA[fn] || [], true).catch(nada).then(function () { return r; }); });
      }

      function pintar() {
        if (!ctx.abierta()) return;
        preparar();
        $('tp-temp').innerHTML = opciones(M.temps.map(function (t) { return [t.ID, 'Temporada ' + t.NOMBRE]; }), S.temp);
        $('tp-temp').parentNode.hidden = !M.temps.length;
        var html = !M.temp || S.vista === 'nueva' ? htmlNueva() : S.vista === 'fechas' ? htmlFechas() : S.vista === 'ligas' && M.ixComp[S.comp] ? htmlLigas() : htmlPasos();
        cuerpo.innerHTML = (M.temp && acabada(M.temp) && S.vista !== 'nueva' ? '<div class="aj5-toca"><span><b>La temporada ' + texto(M.temp.NOMBRE) + ' ya acabó</b>' +
          'Se puede corregir, pero lo que cambies aquí cambia lo que pasó.</span></div>' : '') + html;
        botonTraer();
        el.classList.toggle('aj5-con-ficha', S.vista === 'ligas' && !!S.liga && !!cuerpo.querySelector('.aj5-ficha'));
      }
      function pill(t, c) { return '<span class="aj5-pill" style="--c:var(--estado-' + c + ')">' + texto(t) + '</span>'; }
      function vacio(t, d, boton) { return '<div class="aj5-vacio"><b>' + texto(t) + '</b>' + (d ? '<span>' + texto(d) + '</span>' : '') + (boton || '') + '</div>'; }
      function ap(titulo, sub, html) { return '<section class="aj5-ap"><h3>' + texto(titulo) + (sub ? ' <span>' + texto(sub) + '</span>' : '') + '</h3>' + html + '</section>'; }
      function atras(t) { return '<button type="button" class="u-btn u-btn-texto aj5-atras" data-vista="">' + ICO_ATRAS + texto(t || 'Volver a la temporada') + '</button>'; }

      /* ---------- los pasos ---------- */

      function htmlPasos() {
        var comps = M.comps.filter(function (c) { return c.ID_TEMPORADA === M.temp.ID; }).sort(function (a, b) { return orden(a.FECHA_INICIO, b.FECHA_INICIO); });
        var aviso = S.deshacer === M.temp.ID ? '<div class="aj5-toca aj5-toca-ok"><span><b>Temporada ' + texto(M.temp.NOMBRE) + ' traída</b>Cambia lo que no siga igual. Mientras no haya nada inscrito, se puede deshacer.</span>' +
          '<button type="button" class="u-btn" data-deshacer>Deshacer</button></div>' : '';
        if (!comps.length) {
          return aviso + vacio('Temporada ' + M.temp.NOMBRE + ' sin competiciones', 'Del ' + fecha(M.temp.FECHA_INICIO) + ' al ' + fecha(M.temp.FECHA_FIN) + '.',
            '<div class="n-botones"><button type="button" class="u-btn u-btn-accion" data-comp-nueva>' + ICO_MAS + 'Añadir competición</button>' +
            '<button type="button" class="u-btn" data-vista="fechas">Fechas y festivos</button></div>');
        }
        return aviso + '<div class="aj5-pasos-l">' + comps.map(function (c) {
          var p = pasos(c, M);
          var paso = function (k, nombre, href) {
            var x = p[k];
            var dentro = (x.ok ? ICO_OK : ICO_FALTA) + '<span><b>' + texto(nombre) + '</b>' + texto(x.texto) + '</span>';
            return href ? '<a class="aj5-paso' + (x.ok ? ' ok' : '') + '" href="' + href + '" data-sx="AJUSTES">' + dentro + '</a>'
              : '<button type="button" class="aj5-paso' + (x.ok ? ' ok' : '') + '" data-paso="' + k + '" data-comp="' + texto(c.ID) + '">' + dentro + '</button>';
          };
          var q = '&temporada=' + encodeURIComponent(c.ID_TEMPORADA);
          return '<section class="aj5-comp"><div class="aj5-comp-cab"><div><h2>' + texto(c.NOMBRE_COMERCIAL || c.NOMBRE) + '</h2><span class="aj5-suave">' + texto(c.TIPO + ', ' + cuando(c).toLowerCase()) +
            '</span></div><button type="button" class="u-btn" data-comp-editar="' + texto(c.ID) + '">Editar</button></div>' +
            '<div class="aj5-pasos">' + paso('fechas', 'Fechas') + paso('ligas', p.ligas.grupos ? 'Grupos' : 'Ligas') + paso('campos', 'Campos', '?s=ajustes&pestana=instalaciones' + q) +
            paso('tarifas', 'Tarifas', '?s=ajustes&pestana=dinero' + q) + '</div></section>';
        }).join('') + '</div><div class="n-botones aj5-pie"><button type="button" class="u-btn" data-comp-nueva>' + ICO_MAS + 'Añadir competición</button></div>' +
        '<p class="aj5-nota">Después de preparar: inscribir, repartir, avisar a las capitanas, colores y calendario.</p>';
      }

      /* ---------- Fechas ---------- */

      function htmlFechas() {
        var dias1 = diasSinPartidos(M.cal, M.temp);
        return atras() + '<div class="aj5-fcab"><div><h2>Fechas de ' + texto(M.temp.NOMBRE) + '</h2><span class="aj5-suave">Del ' + fecha(M.temp.FECHA_INICIO) + ' al ' + fecha(M.temp.FECHA_FIN) + '</span></div>' +
          '<button type="button" class="u-btn" data-temp-editar>Editar</button></div>' +
          ap('Sin partidos', dias1.length ? String(dias1.length) : '', dias1.length ? dias1.map(function (d) {
            return '<div class="aj5-per' + (d.revisar ? ' aj5-revisar' : '') + '"><span><b>' + texto(d.motivo) + '</b><small>' + texto(rango(d)) + (d.festivo ? ', festivo' : ', descanso') + '</small></span><span class="aj5-fin">' +
              (d.revisar ? pill('Revisar', 'pr') + ' <button type="button" class="u-btn u-btn-texto" data-dia-ok="' + texto(d.desde) + '">Está bien</button>' : '') +
              '<button type="button" class="u-btn u-btn-texto" data-dia-editar="' + texto(d.desde) + '">Cambiar</button></span></div>';
          }).join('') : '<p class="aj5-nota">Aún no hay festivos ni descansos.</p>') +
          '<div class="n-botones aj5-pie"><button type="button" class="u-btn u-btn-accion" data-dia-nuevo>' + ICO_MAS + 'Añadir días sin partidos</button></div>' +
          '<p class="aj5-nota">Un festivo solo quita los partidos de las ligas que juegan ese día. La semana para recuperar aplazados sale sola de cada competición (cada cuántas jornadas).</p>';
      }

      /* ---------- Ligas de una competición ---------- */

      function htmlLigas() {
        var c = M.ixComp[S.comp], p = pasos(c, M), grupos = p.ligas.grupos;
        var fmt = indice(M.formatos)[c.ID_FORMATO];
        var orig = M.origen.filter(function (o) { return o.ID_COMPETICION === c.ID; }).map(function (o) { var x = M.ixComp[o.ID_COMPETICION_ORIGEN]; return x ? (x.NOMBRE_COMERCIAL || x.NOMBRE) : ''; }).filter(String);
        var tar = M.tarifas.filter(function (t) { return t.CONCEPTO === 'Inscripción equipo' && t.REF_ID === c.ID; }).sort(function (a, b) { return orden(b.FECHA_DESDE, a.FECHA_DESDE); })[0];
        var ligas = M.ligas.filter(function (l) { return l.ID_COMPETICION === c.ID; }).sort(function (a, b) { return DIAS.indexOf(a.DIA_SEMANA) - DIAS.indexOf(b.DIA_SEMANA) || String(a.NOMBRE).localeCompare(String(b.NOMBRE), 'es'); });
        var lista = '<div class="aj5-lista">' + atras() + '<section class="aj5-ap"><h3>' + texto(c.NOMBRE_COMERCIAL || c.NOMBRE) + ' <span>' + texto(c.TIPO + (fmt ? ', ' + fmt.NOMBRE.toLowerCase() : '')) + '</span></h3>' +
          '<dl class="aj5-dl"><div><dt>Fechas</dt><dd>' + texto(cuando(c)) + '</dd></div><div><dt>Se paga</dt><dd>' +
          texto(si(c.INCLUIDA) ? 'Incluida' + (orig.length ? ' en ' + orig.join(', ') : '') + ', sin cobro' : 'Aparte' + (tar ? ', ' + euros(tar.PRECIO) : '') + (num(c.SENAL) > 0 ? ' con señal de ' + euros(c.SENAL) : '')) + '</dd></div>' +
          (c.PARTIDOS_EQUIPO ? '<div><dt>Partidos por equipo</dt><dd>' + texto(c.PARTIDOS_EQUIPO) + '</dd></div>' : '') +
          (c.DESCANSO_CADA ? '<div><dt>Semana para recuperar</dt><dd>Cada ' + texto(c.DESCANSO_CADA) + ' jornadas</dd></div>' : '') + '</dl></section>' +
          (ligas.length ? '<table class="u-tabla aj5-t"><thead><tr><th>' + (grupos ? 'Grupo' : 'Liga') + '</th><th>Días y horas</th><th class="num">Gestor</th></tr></thead><tbody>' + ligas.map(function (l) {
            var hs = horarios(M.huecos, l.ID), g = M.ixStaff[l.ID_GESTOR];
            return '<tr tabindex="0" data-liga="' + texto(l.ID) + '"' + (S.liga === l.ID ? ' aria-current="true"' : '') + '><td class="u-tabla-t">' + texto(l.NOMBRE) + (l.NIVEL ? '<small>Nivel ' + texto(l.NIVEL) + '</small>' : '') + '</td>' +
              '<td>' + (hs.length ? texto(l.DIA_SEMANA + ', ' + hs.map(function (h) { return hora(h.HORA); }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', ')) : '<span class="aj5-debe">Sin horarios</span>') + '</td>' +
              '<td class="num">' + texto(g ? g.APODO : '—') + '</td></tr>';
          }).join('') + '</tbody></table>' : vacio(grupos ? 'Sin grupos' : 'Sin ligas', grupos ? 'Cada grupo juega unos días con sus horarios.' : 'Una por día y nivel (martes N2), con su gestor y sus horarios.')) +
          '<div class="n-botones aj5-pie"><button type="button" class="u-btn" data-liga-nueva>' + ICO_MAS + (grupos ? 'Añadir grupo' : 'Añadir liga') + '</button></div></div>';
        var l = M.ligas.filter(function (x) { return x.ID === S.liga && x.ID_COMPETICION === c.ID; })[0];
        return '<div class="aj5-partida' + (l ? ' aj5-con' : '') + '">' + lista + (l ? '<aside class="aj5-ficha"><button type="button" class="u-btn u-btn-texto aj5-volver" data-liga-cerrar>' + ICO_ATRAS + 'Volver a la lista</button>' + fichaLiga(l, c) + '</aside>' : '') + '</div>';
      }
      function fichaLiga(l, c) {
        var g = M.ixStaff[l.ID_GESTOR], hs = horarios(M.huecos, l.ID);
        return '<div class="aj5-fcab"><div><h2>' + texto(l.NOMBRE) + '</h2><span class="aj5-suave">' + texto((c.NOMBRE_COMERCIAL || c.NOMBRE) + (g ? ', gestor ' + g.APODO : ', sin gestor')) + '</span></div>' +
            '<button type="button" class="u-btn" data-liga-editar>Editar</button></div>' +
          (l.FECHA_CIERRE ? '<div class="aj5-toca"><span><b>Cerrada el ' + fecha(l.FECHA_CIERRE, true) + '</b>Sus equipos ya son fijos.</span></div>' : '') +
          ap('Horarios', (l.MINUTOS_PARTIDO ? l.MINUTOS_PARTIDO + ' minutos por partido' : ''), hs.length ? hs.map(function (h) {
            var cam = M.ixCampos[h.ID_CAMPO], a = M.ixStaff[h.ID_ARBITRO], fuera = fueraDeFranja(h, l.MINUTOS_PARTIDO, c.ID_TEMPORADA, M.ct, M.disp);
            return '<div class="aj5-per' + (fuera ? ' aj5-revisar' : '') + '"><span>' + texto(h.DIA_SEMANA + ' ' + hora(h.HORA) + ', ' + (cam ? cam.NOMBRE + (M.ixIns[cam.ID_INSTALACION] ? ' (' + (M.ixIns[cam.ID_INSTALACION].NOMBRE_CORTO || M.ixIns[cam.ID_INSTALACION].NOMBRE) + ')' : '') : '')) +
              (fuera ? '<small class="aj5-debe">' + texto(fuera) + '</small>' : '') + '</span>' +
              '<span class="aj5-fin"><small>' + texto(a ? a.APODO : 'Sin árbitro') + '</small> <button type="button" class="u-btn u-btn-texto" data-hueco-arb="' + texto(h.ID) + '">Árbitro</button>' +
              '<button type="button" class="u-btn u-btn-texto" data-hueco-quitar="' + texto(h.ID) + '">Quitar</button></span></div>';
          }).join('') : '<p class="aj5-nota">Sin horarios: el calendario no se puede generar.</p>') +
          '<form class="aj5-nuevo" id="tp-hueco" novalidate><span class="u-etiqueta">Horario nuevo</span><div class="aj5-dos">' +
            '<label class="u-campo"><span class="u-oculto">Hora</span><input type="time" id="h-hora" step="300" min="19:00" max="23:30" required></label>' +
            '<label class="u-campo"><span class="u-oculto">Campo</span><select id="h-campo">' + opciones(camposTemp(c.ID_TEMPORADA), '', 'Campo') + '</select></label></div>' +
            '<p class="u-error" role="alert" hidden></p><button type="submit" class="u-btn u-btn-accion">Añadir horario</button></form>' +
          '<div class="n-botones aj5-pie"><button type="button" class="u-btn u-btn-texto" data-liga-quitar>Quitar ' + texto(l.NOMBRE) + '</button></div>';
      }
      function camposTemp(temp) {
        return M.ct.filter(function (x) { return x.ID_TEMPORADA === temp && x.ESTADO !== 'Descartado'; }).map(function (x) {
          var c = M.ixCampos[x.ID_CAMPO] || {}, i = M.ixIns[c.ID_INSTALACION] || {};
          return [x.ID_CAMPO, (i.NOMBRE_CORTO || i.NOMBRE || '') + ', ' + (c.NOMBRE || x.ID_CAMPO)];
        }).sort(function (a, b) { return a[1].localeCompare(b[1], 'es'); });
      }

      /* ---------- temporada nueva ---------- */

      function htmlNueva() {
        var origen = M.temps[0];
        if (!origen) {
          return vacio('Aún no hay ninguna temporada', 'Empieza por sus fechas; luego, sus competiciones.', '<div class="n-botones"><button type="button" class="u-btn u-btn-accion" data-cero>Empezar de cero</button></div>');
        }
        var pr = propuestaTraer(M, origen), anos = deIso(anoDespues(origen.FECHA_INICIO)).getFullYear() - deIso(origen.FECHA_INICIO).getFullYear();
        var ninguna = !pr.comps.length && !pr.campos.length;
        return (M.temp ? atras('Volver a ' + M.temp.NOMBRE) : '') +
          '<div class="aj5-fcab"><div><h2>Traer la temporada anterior</h2><span class="aj5-suave">De ' + texto(origen.NOMBRE) + ', con sus fechas un año después. Desmarca lo que no sigue.</span></div></div>' +
          '<form id="tp-traer" class="aj5-traer" novalidate><div class="aj5-dos">' +
            '<label class="u-campo"><span class="u-etiqueta">Nombre</span><input id="t-nombre" value="' + texto(moverAnos(origen.NOMBRE, anos)) + '"></label>' +
            '<label class="u-campo"><span class="u-etiqueta">Empieza</span><input id="t-inicio" type="date" value="' + texto(sumarDias(origen.FECHA_FIN, 1)) + '"></label>' +
            '<label class="u-campo"><span class="u-etiqueta">Acaba</span><input id="t-fin" type="date" value="' + texto(fechaMasAno(origen.FECHA_FIN)) + '"></label></div>' +
          (pr.comps.length ? ap('Competiciones', String(pr.comps.length), pr.comps.map(function (c) {
            var nl = M.ligas.filter(function (l) { return l.ID_COMPETICION === c.ID; }).length, grupos = ['Kopa di Mondo', 'Copa', 'Torneo'].indexOf(c.TIPO) >= 0;
            return '<label class="aj5-per aj5-marca"><input type="checkbox" name="t-comp" value="' + texto(c.ID) + '" checked><span><b>' + texto(moverAnos(c.NOMBRE_COMERCIAL || c.NOMBRE, anos)) + '</b><small>' +
              texto('Desde el ' + fecha(anoDespues(c.FECHA_INICIO)) + (nl ? ', ' + nl + (grupos ? (nl === 1 ? ' grupo' : ' grupos') : (nl === 1 ? ' liga' : ' ligas')) : '') + (num(c.SENAL) > 0 ? ' y señal de ' + euros(c.SENAL) : si(c.INCLUIDA) ? ', incluida' : '')) + '</small></span></label>';
          }).join('')) : '') +
          (pr.campos.length ? ap('Campos', String(pr.campos.filter(function (x) { return x.marcado; }).length), pr.campos.map(function (x) {
            return '<label class="aj5-per aj5-marca"><input type="checkbox" name="t-campo" value="' + texto(x.id) + '"' + (x.marcado ? ' checked' : '') + '><span><b>' + texto(x.nombre) + '</b><small>' +
              texto(x.estado === 'Descartado' ? 'Deja de usarse' : (isNaN(x.precio) ? x.estado : euros(x.precio) + ' por hora, su último precio')) + '</small></span></label>';
          }).join('')) : '') +
          (pr.festivos.length ? ap('Festivos y descansos', pr.festivos.length + (pr.revisar.length ? '; ' + pr.revisar.length + ' por revisar' : ''), pr.revisar.slice(0, 4).map(function (d) {
            return '<div class="aj5-per">' + pill('Revisar', 'pr') + '<span><b>' + texto(d.motivo) + '</b><small>' + (d.festivo ? 'Cambia de fecha cada año' : 'Descanso: mira si se repite') + '</small></span></div>';
          }).join('') + (pr.revisar.length > 4 ? '<p class="aj5-nota">Y ' + (pr.revisar.length - 4) + ' más.</p>' : '')) : '') +
          '<p class="u-error" role="alert" hidden></p><div class="n-botones">' + (ninguna ? '' : '<button type="submit" class="u-btn u-btn-accion" id="t-traer">Traer</button>') +
            '<button type="button" class="u-btn" data-cero>Empezar de cero</button></div></form>';
      }
      function fechaMasAno(s) { var d = deIso(s); if (!d) return ''; d.setFullYear(d.getFullYear() + 1); return iso(d); }
      function botonTraer() {
        var f = $('tp-traer'); if (!f) return;
        var nc = f.querySelectorAll('[name=t-comp]:checked').length, nx = f.querySelectorAll('[name=t-campo]:checked').length;
        var b = $('t-traer'); if (b) b.textContent = 'Traer ' + nc + (nc === 1 ? ' competición' : ' competiciones') + ' y ' + nx + (nx === 1 ? ' campo' : ' campos');
      }

      /* ---------- ventanas ---------- */

      function ventana(html, alAbrir) {
        vent.innerHTML = html; vent.onchange = null;
        velo.classList.add('abierto');
        if (alAbrir) alAbrir();
        var b = vent.querySelector('h2'); if (b) { b.setAttribute('tabindex', '-1'); b.focus(); }
      }
      function cerrar() { velo.classList.remove('abierto'); vent.innerHTML = ''; }
      function campo(et, html, ayuda) { return '<label class="u-campo"><span class="u-etiqueta">' + et + '</span>' + html + (ayuda ? '<small class="aj5-ayuda">' + ayuda + '</small>' : '') + '</label>'; }
      function inp(id, v, tipo, extra) { return '<input id="' + id + '" type="' + (tipo || 'text') + '" value="' + texto(v == null ? '' : v) + '"' + (extra || '') + '>'; }
      function sel(id, ops, v, vac) { return '<select id="' + id + '">' + opciones(ops, v, vac) + '</select>'; }
      function val(id) { var e = vent.querySelector('#' + id); return !e ? '' : e.type === 'checkbox' ? e.checked : String(e.value).trim(); }
      function formulario(titulo, sub, html, boton, guardar) {
        ventana('<form novalidate><h2 id="tp-vt">' + texto(titulo) + '</h2>' + (sub ? '<p class="u-nota">' + texto(sub) + '</p>' : '') + '<div class="aj5-form">' + html + '</div>' +
          '<p class="u-error" role="alert" hidden></p><div class="n-botones"><button type="submit" class="u-btn u-btn-accion">' + boton + '</button><button type="button" class="u-btn" data-cerrar>Cancelar</button></div></form>', function () {
          var f = vent.querySelector('form');
          f.onsubmit = function (e) {
            e.preventDefault();
            var b = f.querySelector('[type=submit]'), er = f.querySelector('.u-error'); b.disabled = true; er.hidden = true;
            Promise.resolve().then(guardar).then(function (msg) { cerrar(); if (msg) ctx.aviso(msg); pintar(); }, function (x) { b.disabled = false; er.textContent = limpio(x); er.hidden = false; });
          };
        });
      }
      function staffOps(papel) {
        return M.staff.filter(function (s) { return si(s.ACTIVO) && si(papel === 'gestor' ? s.ES_GESTOR : s.ES_ARBITRO); })
          .map(function (s) { return [s.ID, s.APODO]; }).sort(function (a, b) { return a[1].localeCompare(b[1], 'es'); });
      }

      function formTemporada(cero) {
        var t = cero ? null : M.temp, ult = M.temps[0];
        formulario(t ? 'Fechas de ' + t.NOMBRE : 'Temporada nueva', t ? '' : 'Vacía: luego añades sus competiciones.',
          campo('Nombre', inp('f-nombre', t ? t.NOMBRE : ult ? moverAnos(ult.NOMBRE, 1) : '', 'text', ' placeholder="2027-2028"')) +
          '<div class="aj5-dos">' + campo('Empieza', inp('f-inicio', t ? t.FECHA_INICIO : ult ? sumarDias(ult.FECHA_FIN, 1) : '', 'date')) +
          campo('Acaba', inp('f-fin', t ? t.FECHA_FIN : ult ? fechaMasAno(ult.FECHA_FIN) : '', 'date')) + '</div>',
          t ? 'Guardar' : 'Crear', function () {
            if (!val('f-nombre') || !val('f-inicio') || !val('f-fin')) throw new Error('Di su nombre y sus fechas.');
            if (t) return T.actualizar('TEMPORADAS', t.ID, { NOMBRE: val('f-nombre'), FECHA_INICIO: val('f-inicio'), FECHA_FIN: val('f-fin') }).then(function () { return 'Guardado'; });
            return llamar('ajustes_temporada_nueva', { nombre: val('f-nombre'), inicio: val('f-inicio'), fin: val('f-fin') }).then(function (id) { S.temp = id; S.vista = ''; return 'Temporada creada'; });
          });
      }
      function formCompeticion(c) {
        var otras = M.comps.filter(function (x) { return x.ID_TEMPORADA === M.temp.ID && (!c || x.ID !== c.ID) && !si(x.INCLUIDA); }).map(function (x) { return [x.ID, x.NOMBRE_COMERCIAL || x.NOMBRE]; });
        var orig = c ? (M.origen.filter(function (o) { return o.ID_COMPETICION === c.ID; })[0] || {}).ID_COMPETICION_ORIGEN : '';
        formulario(c ? 'Editar ' + (c.NOMBRE_COMERCIAL || c.NOMBRE) : 'Competición nueva', 'Temporada ' + M.temp.NOMBRE,
          '<div class="aj5-dos">' + campo('Nombre', inp('f-nombre', c && c.NOMBRE)) + campo('Nombre que se publica', inp('f-com', c && c.NOMBRE_COMERCIAL)) + '</div>' +
          '<div class="aj5-dos">' + campo('Qué es', sel('f-tipo', TIPOS, c ? c.TIPO : 'Liga')) + campo('Cómo se juega', sel('f-formato', M.formatos.map(function (f) { return [f.ID, f.NOMBRE]; }), c && c.ID_FORMATO)) + '</div>' +
          '<div class="u-campo"><span class="u-etiqueta">¿Se paga?</span><div class="aj5-seg" role="radiogroup"><label><input type="radio" name="f-paga" value="aparte"' + (!c || !si(c.INCLUIDA) ? ' checked' : '') + '><span>Aparte</span></label>' +
            '<label><input type="radio" name="f-paga" value="incluida"' + (c && si(c.INCLUIDA) ? ' checked' : '') + '><span>Incluida en otra</span></label></div></div>' +
          '<div id="f-inc">' + campo('Sus equipos salen de', sel('f-orig', otras, orig, otras.length ? undefined : 'No hay otra competición'), 'No pagan inscripción.') + '</div>' +
          '<div id="f-apa" class="aj5-dos">' + campo('Señal', inp('f-senal', c ? c.SENAL : 100, 'number', ' min="0" step="0.01" inputmode="decimal"'), 'Para confirmar un equipo.') +
            campo('Partidos por equipo', inp('f-partidos', c && c.PARTIDOS_EQUIPO, 'number', ' min="1"')) + '</div>' +
          '<div class="aj5-dos">' + campo('Empieza', inp('f-inicio', c ? c.FECHA_INICIO : M.temp.FECHA_INICIO, 'date', ' min="' + M.temp.FECHA_INICIO + '" max="' + M.temp.FECHA_FIN + '"')) +
            campo('Acaba', inp('f-fin', c ? c.FECHA_FIN : M.temp.FECHA_FIN, 'date', ' min="' + M.temp.FECHA_INICIO + '" max="' + M.temp.FECHA_FIN + '"')) + '</div>' +
          campo('Semana para recuperar aplazados', inp('f-desc', c && c.DESCANSO_CADA, 'number', ' min="1"'), 'Cada cuántas jornadas. Vacía: ninguna.'),
          c ? 'Guardar' : 'Añadir', function () {
            var inc = vent.querySelector('[name=f-paga]:checked').value === 'incluida';
            var v = { ID_TEMPORADA: M.temp.ID, NOMBRE: val('f-nombre'), NOMBRE_COMERCIAL: val('f-com'), TIPO: val('f-tipo'), ID_FORMATO: val('f-formato'), INCLUIDA: inc,
              SENAL: inc || val('f-senal') === '' ? '' : num(val('f-senal')), PARTIDOS_EQUIPO: val('f-partidos') === '' ? '' : num(val('f-partidos')),
              FECHA_INICIO: val('f-inicio'), FECHA_FIN: val('f-fin'), DESCANSO_CADA: val('f-desc') === '' ? '' : num(val('f-desc')) };
            if (!v.NOMBRE) throw new Error('Escribe su nombre.');
            if (!v.ID_FORMATO) throw new Error('Di cómo se juega.');
            if (inc && !val('f-orig')) throw new Error('Di de qué competición salen sus equipos.');
            var h = c ? T.actualizar('COMPETICIONES', c.ID, v).then(function () { return c.ID; })
              : T.crear('COMPETICIONES', v).then(function () { return (T.filas('COMPETICIONES').filter(function (x) { return x.ID_TEMPORADA === v.ID_TEMPORADA && x.NOMBRE === v.NOMBRE; })[0] || {}).ID; });
            return h.then(function (id) {
              var ya = M.origen.filter(function (o) { return o.ID_COMPETICION === id; })[0];
              if (inc && id && (!ya || ya.ID_COMPETICION_ORIGEN !== val('f-orig'))) {
                return (ya ? T.actualizar('COMPETICIONES_ORIGEN', ya.ID, { ID_COMPETICION_ORIGEN: val('f-orig') }) : T.crear('COMPETICIONES_ORIGEN', { ID_COMPETICION: id, ID_COMPETICION_ORIGEN: val('f-orig'), CRITERIO: 'Todos' }));
              }
            }).then(function () { return c ? 'Guardado' : 'Competición añadida'; });
          });
        var ver = function () { var inc = vent.querySelector('[name=f-paga]:checked').value === 'incluida'; vent.querySelector('#f-inc').hidden = !inc; vent.querySelector('#f-apa').hidden = inc; };
        vent.onchange = ver; ver();
      }
      function formLiga(l) {
        var c = M.ixComp[S.comp], grupos = pasos(c, M).ligas.grupos;
        formulario(l ? 'Editar ' + l.NOMBRE : (grupos ? 'Grupo nuevo' : 'Liga nueva'), c.NOMBRE_COMERCIAL || c.NOMBRE,
          campo('Nombre', inp('f-nombre', l ? l.NOMBRE : '', 'text', grupos ? ' placeholder="Grupo A"' : ' placeholder="Martes N2"')) +
          '<div class="aj5-dos">' + campo('Día', sel('f-dia', DIAS, l ? l.DIA_SEMANA : 'Lunes'), l && M.huecos.some(function (h) { return h.ID_LIGA === l.ID; }) ? 'Sus horarios son de ese día.' : '') +
            campo('Nivel', sel('f-nivel', ['1', '2', '3', '4', '5'], l && l.NIVEL, '—')) + '</div>' +
          '<div class="aj5-dos">' + campo('Gestor', sel('f-gestor', staffOps('gestor'), l && l.ID_GESTOR, 'Sin gestor'), 'Con eso ya ve su liga en Ligas.') +
            campo('Minutos por partido', inp('f-min', l ? l.MINUTOS_PARTIDO : 45, 'number', ' min="1"')) + '</div>' +
          '<div class="aj5-dos">' + campo('Jornadas', inp('f-jor', l && l.NUM_JORNADAS, 'number', ' min="1"')) +
            campo('Empieza más tarde', inp('f-ini', l && l.FECHA_INICIO, 'date'), 'Vacío: con su competición.') + '</div>',
          l ? 'Guardar' : 'Añadir', function () {
            var v = { NOMBRE: val('f-nombre'), DIA_SEMANA: val('f-dia'), NIVEL: val('f-nivel'), ID_GESTOR: val('f-gestor'), MINUTOS_PARTIDO: num(val('f-min')),
              NUM_JORNADAS: val('f-jor') === '' ? '' : num(val('f-jor')), FECHA_INICIO: val('f-ini') };
            if (!v.NOMBRE) throw new Error('Escribe su nombre.');
            if (isNaN(v.MINUTOS_PARTIDO)) throw new Error('Di cuántos minutos dura cada partido.');
            if (l) return T.actualizar('LIGAS', l.ID, v).then(function () { return 'Guardado'; });
            v.ID_COMPETICION = c.ID;
            return T.crear('LIGAS', v).then(function () { S.liga = (T.filas('LIGAS').filter(function (x) { return x.ID_COMPETICION === c.ID && x.NOMBRE === v.NOMBRE; })[0] || {}).ID || ''; return 'Añadida'; });
          });
      }
      function formDias(d) {
        formulario(d ? 'Cambiar ' + d.motivo : 'Días sin partidos', d ? '' : 'Un festivo o unos días de descanso.',
          campo('Motivo', inp('f-motivo', d ? d.motivo : '', 'text', ' placeholder="Navidad"')) +
          '<div class="aj5-dos">' + campo('Del', inp('f-desde', d ? d.desde : '', 'date', ' min="' + M.temp.FECHA_INICIO + '" max="' + M.temp.FECHA_FIN + '"')) +
            campo('Al', inp('f-hasta', d ? d.hasta : '', 'date', ' min="' + M.temp.FECHA_INICIO + '" max="' + M.temp.FECHA_FIN + '"'), 'Vacío: solo ese día.') + '</div>' +
          '<label class="aj5-check"><input type="checkbox" id="f-festivo"' + (!d || d.festivo ? ' checked' : '') + '><span>Es festivo</span></label>',
          d ? 'Guardar' : 'Añadir', function () {
            var desde = val('f-desde'), hasta = val('f-hasta') || desde, motivo = val('f-motivo'), festivo = val('f-festivo');
            if (!motivo || !desde) throw new Error('Di el motivo y el día.');
            if (hasta < desde) throw new Error('El último día no puede ser antes del primero.');
            var quitar = d ? d.fechas.filter(function (x) { return x < desde || x > hasta; }) : [];
            var ps = quitar.map(function (x) { return T.borrar('CALENDARIO', x); });
            for (var x = desde; x <= hasta; x = sumarDias(x, 1)) {
              var ya = T.fila('CALENDARIO', x), v = { MOTIVO: motivo, FESTIVO: !!festivo, DESCANSO: !festivo, REVISAR: false };
              ps.push(ya ? T.actualizar('CALENDARIO', x, v) : T.crear('CALENDARIO', Object.assign({ FECHA: x }, v)));
            }
            return Promise.all(ps).then(function () { return d ? 'Guardado' : 'Añadidos'; });
          });
        if (d) {
          vent.querySelector('.n-botones').insertAdjacentHTML('beforeend', '<button type="button" class="u-btn u-btn-texto" id="f-quitar">Quitar</button>');
          vent.querySelector('#f-quitar').onclick = function () { Promise.all(d.fechas.map(function (x) { return T.borrar('CALENDARIO', x); })).then(function () { cerrar(); ctx.aviso('Quitado'); pintar(); }, function (e) { ctx.aviso(limpio(e)); }); };
        }
      }
      function formArbitro(h) {
        var cam = M.ixCampos[h.ID_CAMPO];
        formulario('Árbitro del horario', h.DIA_SEMANA + ' a las ' + hora(h.HORA) + ', ' + (cam ? cam.NOMBRE : ''),
          campo('Árbitro', sel('f-arb', staffOps('arbitro'), h.ID_ARBITRO, 'Sin árbitro')) + campo('Desde', inp('f-desde', hoy(), 'date'), 'Pasan al nuevo los partidos por jugar desde ese día.'),
          'Guardar', function () {
            return llamar('ajustes_arbitro_horario', { hueco: h.ID, arbitro: val('f-arb') || null, desde: val('f-desde') }).then(function (n) {
              T.refrescar(['PARTIDOS'], true).catch(nada);
              return n ? 'Cambiado, con ' + (n === 1 ? '1 partido' : n + ' partidos') : 'Cambiado';
            });
          });
      }

      /* ---------- eventos ---------- */

      el.addEventListener('click', function (e) {
        var t = e.target, b;
        if (velo.contains(t)) { if (t === velo || t.closest('[data-cerrar]')) cerrar(); return; }
        if (t.closest('#tp-nueva')) { S.vista = 'nueva'; pintar(); return; }
        if ((b = t.closest('[data-vista]'))) { S.vista = b.getAttribute('data-vista'); S.liga = ''; pintar(); window.scrollTo(0, 0); return; }
        if ((b = t.closest('[data-paso]'))) { S.vista = b.getAttribute('data-paso'); S.comp = b.getAttribute('data-comp'); S.liga = ''; pintar(); window.scrollTo(0, 0); return; }
        if (t.closest('[data-cero]')) { formTemporada(true); return; }
        if (t.closest('[data-temp-editar]')) { formTemporada(false); return; }
        if (t.closest('[data-comp-nueva]')) { formCompeticion(null); return; }
        if ((b = t.closest('[data-comp-editar]'))) { formCompeticion(M.ixComp[b.getAttribute('data-comp-editar')]); return; }
        if ((b = t.closest('[data-liga]'))) { S.liga = b.getAttribute('data-liga'); pintar(); if (window.innerWidth < 900) window.scrollTo(0, 0); return; }
        if (t.closest('[data-liga-cerrar]')) { S.liga = ''; pintar(); return; }
        if (t.closest('[data-liga-nueva]')) { formLiga(null); return; }
        var l = M.ligas.filter(function (x) { return x.ID === S.liga; })[0];
        if (t.closest('[data-liga-editar]') && l) { formLiga(l); return; }
        if (t.closest('[data-liga-quitar]') && l) {
          formulario('¿Quitar ' + l.NOMBRE + '?', 'Con sus horarios. Si ya tiene equipos o partidos, no se puede.', '', 'Quitar', function () {
            return Promise.all(horarios(M.huecos, l.ID).map(function (h) { return T.borrar('HUECOS', h.ID); })).then(function () { return T.borrar('LIGAS', l.ID); }).then(function () { S.liga = ''; return 'Quitada'; });
          });
          return;
        }
        if ((b = t.closest('[data-hueco-arb]'))) { formArbitro(M.huecos.filter(function (h) { return h.ID === b.getAttribute('data-hueco-arb'); })[0]); return; }
        if ((b = t.closest('[data-hueco-quitar]'))) {
          T.borrar('HUECOS', b.getAttribute('data-hueco-quitar')).then(function () { ctx.aviso('Horario quitado'); pintar(); }, function (er) { ctx.aviso(limpio(er)); });
          return;
        }
        if (t.closest('[data-dia-nuevo]')) { formDias(null); return; }
        var dd = (b = t.closest('[data-dia-editar], [data-dia-ok]')) && diasSinPartidos(M.cal, M.temp).filter(function (d) { return d.desde === (b.getAttribute('data-dia-editar') || b.getAttribute('data-dia-ok')); })[0];
        if (dd && b.hasAttribute('data-dia-ok')) {
          Promise.all(dd.fechas.map(function (x) { return T.actualizar('CALENDARIO', x, { REVISAR: false }); })).then(function () { pintar(); }, function (er) { ctx.aviso(limpio(er)); });
          return;
        }
        if (dd) { formDias(dd); return; }
        if (t.closest('[data-deshacer]')) {
          var id = S.deshacer;
          llamar('ajustes_temporada_quitar', { temporada: id }).then(function () { S.deshacer = ''; S.temp = ''; ctx.aviso('Deshecho'); pintar(); }, function (er) { ctx.aviso(limpio(er)); });
        }
      });
      el.addEventListener('submit', function (e) {
        var f = e.target;
        if (f.id === 'tp-hueco') {
          e.preventDefault();
          var l = M.ligas.filter(function (x) { return x.ID === S.liga; })[0], er = f.querySelector('.u-error');
          var h = f.querySelector('#h-hora').value, c = f.querySelector('#h-campo').value;
          if (!h || !c) { er.textContent = 'Di la hora y el campo.'; er.hidden = false; return; }
          er.hidden = true;
          var fuera = fueraDeFranja({ DIA_SEMANA: l.DIA_SEMANA, HORA: h, ID_CAMPO: c }, l.MINUTOS_PARTIDO, (M.ixComp[l.ID_COMPETICION] || {}).ID_TEMPORADA, M.ct, M.disp);
          T.crear('HUECOS', { ID_LIGA: l.ID, DIA_SEMANA: l.DIA_SEMANA, HORA: h, ID_CAMPO: c }).then(function () { if (fuera) ctx.aviso('Añadido. Ojo: ' + fuera.charAt(0).toLowerCase() + fuera.slice(1)); pintar(); }, function (x) {
            var e2 = cuerpo.querySelector('#tp-hueco .u-error'); if (e2) { e2.textContent = limpio(x); e2.hidden = false; }
          });
          return;
        }
        if (f.id === 'tp-traer') {
          e.preventDefault();
          var er2 = f.querySelector('.u-error'), b = f.querySelector('[type=submit]');
          var comps = [].map.call(f.querySelectorAll('[name=t-comp]:checked'), function (x) { return x.value; });
          var campos = [].map.call(f.querySelectorAll('[name=t-campo]:checked'), function (x) { return x.value; });
          b.disabled = true; er2.hidden = true;
          llamar('ajustes_traer_temporada', { origen: M.temps[0].ID, nombre: f.querySelector('#t-nombre').value.trim(), inicio: f.querySelector('#t-inicio').value,
            fin: f.querySelector('#t-fin').value, traer_competiciones: comps, traer_campos: campos }).then(function (id) {
            S.temp = id; S.vista = ''; S.deshacer = id; pintar();
          }, function (x) { b.disabled = false; er2.textContent = limpio(x); er2.hidden = false; });
        }
      });
      el.addEventListener('change', function (e) {
        if (e.target.id === 'tp-temp') { S.temp = e.target.value; S.vista = ''; S.liga = ''; pintar(); return; }
        if (e.target.name === 't-comp' || e.target.name === 't-campo') botonTraer();
      });
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches && e.target.matches('tr[data-liga]')) e.target.click(); if (e.key === 'Escape' && velo.classList.contains('abierto')) cerrar(); });

      ctx.alCambiar(function (t) { if (TABLAS.indexOf(t) >= 0 && !velo.classList.contains('abierto')) pintar(); });
      T.leer(TABLAS).then(pintar, function (e) { cuerpo.innerHTML = vacio('No se ha podido leer', limpio(e)); });
    }
  });
})();
