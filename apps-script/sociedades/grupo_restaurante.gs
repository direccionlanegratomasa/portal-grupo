/* ====== Portal del grupo: resumen de esta sociedad ======
   El script «Portal del grupo» (cuenta direccion.lanegratomasa@gmail.com) pide aquí las ventas de cada día.
   Se identifica con su «identity token» de Google: no hay claves que copiar. Solo contesta a las cuentas de GRUPO_CUENTA
   (propiedad de la secuencia de comandos; si no existe, la cuenta de arriba).
   Devuelve, por día: ventas con IVA (v), ventas por centro (c) y, si los hay, comensales (com), ventas de los centros
   con comensales (comV, para el ticket por comensal) y tickets (tk). */
var GRUPO_ = { cuenta: 'direccion.lanegratomasa@gmail.com' };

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
  return { ok: true, dias: dias, generado: new Date().toISOString() };
}

/* ---------- Gastos del mes desde Yurest (solo si este script tiene la conexión: yurest_servicios + yurest_gastos) ---------- */
/** A mano: enseña en el registro los grupos de gastos generales, compras y personal de un mes (solo importes). */
function grupoGastosMuestra(){
  var r = gastosLeer_({ mes: '2026-11' });
  Logger.log('Ventas Yurest %s · compras %s · generales %s · personal %s · ebitda Yurest %s', r.ventasYurest.amount, r.compras.amount, r.generales.amount, r.personal.amount, r.ebitda.amount);
  Logger.log('GENERALES: ' + r.detalle.generales.map(function(x){ return x.n + '=' + Math.round(x.amount); }).join(' | '));
  Logger.log('COMPRAS: ' + r.detalle.compras.slice(0, 15).map(function(x){ return x.n + '=' + Math.round(x.amount); }).join(' | '));
  Logger.log('PERSONAL (departamentos): ' + r.detalle.personal.map(function(x){ return x.n + '=' + Math.round(x.amount); }).join(' | '));
}
