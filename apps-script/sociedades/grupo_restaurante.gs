/* ====== Portal del grupo: resumen de esta sociedad ======
   El script «Portal del grupo» (cuenta direccion.lanegratomasa@gmail.com) pide aquí las ventas de cada día.
   Se identifica con su «identity token» de Google: no hay claves que copiar. Solo contesta a las cuentas de GRUPO_CUENTA
   (propiedad de la secuencia de comandos; si no existe, la cuenta de arriba).
   Además devuelve los costes de cada mes desde Yurest (si este script tiene la conexión con Yurest), para la cuenta de resultados.
   Devuelve, por día: ventas con IVA (v), ventas por centro (c) y, si los hay, comensales (com), ventas de los centros
   con comensales (comV, para el ticket por comensal) y tickets (tk). */
var GRUPO_ = {
  cuenta: 'direccion.lanegratomasa@gmail.com',
  gastosDesde: '2026-10',                    // primer mes con costes en Yurest (propiedad GRUPO_GASTOS_DESDE para cambiarlo)
  anticipos: 'GLAMOUR|PROBIGASA',            // proveedores que son anticipo de beneficio a socios (van debajo del EBITDA); propiedad GRUPO_ANTICIPOS
  zona: 'Europe/Madrid'
};

function grupoCuenta_(idToken){
  if (typeof idToken !== 'string' || idToken.length < 100 || idToken.length > 6000) return '';
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return '';
  var t = JSON.parse(r.getContentText()), email = String(t.email || '').toLowerCase();
  var p = PropertiesService.getScriptProperties().getProperty('GRUPO_CUENTA');
  var permitidas = String(p || GRUPO_.cuenta).toLowerCase().split(',').map(function(x){ return x.trim(); });
  if (t.iss !== 'https://accounts.google.com' && t.iss !== 'accounts.google.com') return '';
  if (String(t.email_verified) !== 'true' || permitidas.indexOf(email) < 0) return '';
  if (!(Number(t.exp) * 1000 > Date.now())) return '';
  return email;
}

function grupoResumen_(d){
  if (!grupoCuenta_(d && d.idToken)) throw falla_('No autorizado.');
  var v = ventasPublicas_(), dias = {};
  (v.shards || []).forEach(function(sh){
    var D = (sh.datos && sh.datos.dias) || {};
    Object.keys(D).forEach(function(f){
      var x = D[f], cen = x.centros || [], n = cen.length, tot = 0, c = {};
      (x.filas || []).forEach(function(r){ for (var i = 0; i < n; i++){ var imp = +r[2 + 2 * i] || 0; tot += imp; c[cen[i]] = (c[cen[i]] || 0) + imp; } });
      Object.keys(c).forEach(function(k){ c[k] = Math.round(c[k] * 100) / 100; });
      var o = { v: Math.round(tot * 100) / 100, c: c };
      if (x.comensales != null){   // número o lista por centro (mismo orden que centros)
        if (Array.isArray(x.comensales)){ var cc = 0, cv = 0; x.comensales.forEach(function(n, i){ n = +n || 0; cc += n; if (n > 0) cv += c[cen[i]] || 0; }); o.com = cc; o.comV = Math.round(cv * 100) / 100; }
        else { o.com = +x.comensales || 0; o.comV = o.v; }
      }
      if (x.tickets != null) o.tk = +x.tickets || 0;
      dias[f] = o;
    });
  });
  var gastos = null, avisoGastos = '';
  try { gastos = grupoGastos_(); } catch (e){ avisoGastos = e.message || String(e); }
  return { ok: true, dias: dias, gastos: gastos, avisoGastos: avisoGastos, generado: new Date().toISOString() };
}


/* ---------- Costes del mes desde Yurest ----------
   Necesita la conexión con Yurest de este script (funciones yurestGet_ / yurestProp_ y las propiedades YUREST_TOKEN,
   YUREST_EMAIL y YUREST_CLAVE, que pega Jorge; nunca van en el código).
   Por mes: compras (albaranes), personal (coste empresa) y gastos generales por familia. De los gastos generales se separan,
   porque van DEBAJO del EBITDA: anticipos de beneficio a socios (proveedores de GRUPO_ANTICIPOS), impuestos y tasas, e inversiones.
   Cada mes se guarda en una propiedad (GG_AAAA-MM); el mes en curso y el anterior se vuelven a leer cada 6 horas,
   los meses de hace menos de 3 meses cada semana y los más antiguos cada mes. */
function grupoProp_(k, def){ var v = PropertiesService.getScriptProperties().getProperty(k); return v ? String(v).trim() : def; }
function grupoGastos_(){
  if (typeof yurestGet_ !== 'function') return null;
  if (!grupoProp_('YUREST_TOKEN', '') || !grupoProp_('YUREST_EMAIL', '') || !grupoProp_('YUREST_CLAVE', '')) throw new Error('Yurest todavía no está configurado en este script.');
  var hoy = Utilities.formatDate(new Date(), GRUPO_.zona, 'yyyy-MM'), mes = grupoProp_('GRUPO_GASTOS_DESDE', GRUPO_.gastosDesde), out = {}, props = PropertiesService.getScriptProperties();
  var n = 0;
  while (mes <= hoy && n < 60){
    var edad = grupoMeses_(mes, hoy), guardado = null;
    try { guardado = JSON.parse(props.getProperty('GG_' + mes) || 'null'); } catch (e){}
    var maxHoras = edad <= 1 ? 6 : edad <= 3 ? 24 * 7 : 24 * 30;
    if (!guardado || (Date.now() - new Date(guardado.generado).getTime()) > maxHoras * 3600e3){
      try { guardado = grupoGastosMes_(mes); var t = JSON.stringify(guardado); if (t.length < 8500) props.setProperty('GG_' + mes, t); }
      catch (e){ if (!guardado) throw e; guardado.aviso = 'No se ha podido actualizar: se muestran los datos guardados.'; }
    }
    out[mes] = guardado; mes = grupoSumarMes_(mes, 1); n++;
  }
  return out;
}
function grupoMeses_(a, b){ return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); }
function grupoSumarMes_(m, k){ var y = +m.slice(0, 4), x = +m.slice(5, 7) - 1 + k; y += Math.floor(x / 12); x = ((x % 12) + 12) % 12; return y + '-' + ('0' + (x + 1)).slice(-2); }
function grupoN_(x){ var n = Number(x); return isFinite(n) ? Math.round(n * 100) / 100 : 0; }
function grupoGastosMes_(mes){
  var p = mes.split('-'), desde = mes + '-01', hasta = new Date(Date.UTC(+p[0], +p[1], 0)).toISOString().slice(0, 10), q = { date_from: desde, date_to: hasta };
  var r = (yurestGet_('/v2/reports/ebitda', q) || {}).data;
  if (!r) throw new Error('Yurest no ha devuelto el informe de ' + mes + '.');
  var det = function(ruta){ var j = yurestGet_(ruta, q); return (Array.isArray(j && j.data) ? j.data : []).map(function(x){ return { n: String(x.name == null ? 'Sin nombre' : x.name).slice(0, 60), v: grupoN_(x.amount) }; }).filter(function(x){ return x.v; }).sort(function(a, b){ return b.v - a.v; }); };
  var fam = det('/v2/reports/ebitda/general-expenses/details'), compras = det('/v2/reports/ebitda/delivery-notes/details'), personal = det('/v2/reports/ebitda/personal-expenses/details');
  // anticipos a socios: buscar por proveedor en los gastos generales del mes (paginado)
  var re = new RegExp(grupoProp_('GRUPO_ANTICIPOS', GRUPO_.anticipos), 'i'), anticipos = [], pag = 1, ult = 1;
  do {
    var j = yurestGet_('/v2/expenses/general', { date_from: desde, date_to: hasta, page: pag }), d = (j && j.data) || {};
    (d.items || []).forEach(function(x){ if (re.test(String(x.provider_name || ''))) anticipos.push({ n: String(x.provider_name).slice(0, 60), v: grupoN_(x.amount), f: String(x.family_name || '') }); });
    ult = (d.pagination && d.pagination.last_page) || 1; pag++;
  } while (pag <= ult && pag <= 20);
  var suma = function(a){ return grupoN_(a.reduce(function(t, x){ return t + x.v; }, 0)); };
  var impuestos = fam.filter(function(x){ return /impuest|tasas|tributo/i.test(x.n); }), inversiones = fam.filter(function(x){ return /inversi/i.test(x.n); });
  return {
    mes: mes, ventasYurest: grupoN_(r.revenue && r.revenue.amount),
    compras: grupoN_(r.purchases && r.purchases.amount), personal: grupoN_(r.personal_expenses && r.personal_expenses.amount), generales: grupoN_(r.general_expenses && r.general_expenses.amount),
    anticipos: suma(anticipos), impuestos: suma(impuestos), inversiones: suma(inversiones),
    detalle: { compras: compras, personal: personal, generales: fam, anticipos: anticipos },
    generado: new Date().toISOString()
  };
}
/** A mano: escribe en el registro los costes del mes pasado tal como los verá el portal. */
function grupoGastosMuestra(){
  var hoy = Utilities.formatDate(new Date(), GRUPO_.zona, 'yyyy-MM'), m = grupoSumarMes_(hoy, -1), g = grupoGastosMes_(m);
  var explot = g.generales - g.anticipos - g.impuestos - g.inversiones;
  Logger.log(m + ' · ventas Yurest ' + g.ventasYurest + ' · compras ' + g.compras + ' · personal ' + g.personal + ' · generales ' + g.generales + ' (de explotación ' + grupoN_(explot) + ')');
  Logger.log('Debajo del EBITDA: anticipos a socios ' + g.anticipos + ' (' + g.detalle.anticipos.map(function(x){ return x.n + ' ' + x.v; }).join(', ') + ') · impuestos ' + g.impuestos + ' · inversiones ' + g.inversiones);
  Logger.log('EBITDA con ventas de Yurest: ' + grupoN_(g.ventasYurest - g.compras - g.personal - explot));
}
/** A mano: dice si este script tiene las propiedades de Yurest (sin enseñar su valor). */
function grupoYurestRevisar(){ ['YUREST_TOKEN', 'YUREST_EMAIL', 'YUREST_CLAVE'].forEach(function(k){ var v = grupoProp_(k, ''); Logger.log(k + ': ' + (v ? 'OK (' + v.length + ' caracteres)' : 'NO ESTÁ')); }); Logger.log('Conexión en el código: ' + (typeof yurestGet_ === 'function' ? 'sí' : 'NO (falta el archivo yurest_conexion)')); }
