/* ====== Portal del grupo · servicio ======
   Proyecto de Apps Script «Portal del grupo» (cuenta direccion.lanegratomasa@gmail.com), publicado como aplicación web.
   La página (GitHub Pages, repositorio portal-grupo) le pide los datos; este script:
     · comprueba el usuario y su contraseña (solo se guarda una huella con sal, nunca la contraseña);
     · sabe qué sociedades puede ver cada usuario;
     · pide a cada sociedad su resumen (acción grupoResumen de su propio script), identificándose con el
       «identity token» de Google de esta cuenta (no hay claves que copiar), y lo guarda una hora en caché
       y una copia en Drive (portal_grupo_ultimo.json) por si una sociedad no contesta.
   Cada sociedad sigue con su panel y su script: el portal solo lee su resumen. Las sociedades no se suman entre sí.

   Propiedades de la secuencia de comandos (las crea configurar):
     PG_USUARIOS   → { "jorge": { nombre, sal, huella, soc: ["*"] o ids, admin, part: { negra: 33.33, ... } } }
                     (part = % de participación del usuario en cada sociedad, para su cuadro de beneficio)
     PG_SOCIEDADES → (opcional) lista de sociedades en JSON; si no está, se usa SOCIEDADES de abajo
     PG_SESIONES   → sesiones abiertas

   A mano:
     configurar      → una vez: crea a Jorge como administrador (con la huella de acceso.gs) y programa la actualización diaria
     actualizarTodo  → vuelve a pedir el resumen a todas las sociedades (lo hace solo cada mañana)
     probar          → escribe en el registro qué contesta cada sociedad */

var SOCIEDADES = [
  { id: 'negra', nombre: 'La Negra Tomasa de Sol', empresa: 'Noldian Market', tipo: 'restaurante', color: '#F2C230', tinta: '#1B1B1B',
    panel: 'https://direccionlanegratomasa.github.io/negra-caja-app/ventas.html',
    url: 'https://script.google.com/macros/s/AKfycbywMYu2_J6dUi_MiZAaruB3WB_lXxfnpD1hD5pFZezFcTP8RW66tNQUQgefVGL_8uGTgw/exec' },
  { id: 'trattoria', nombre: 'Trattoria Sant Arcangelo', empresa: 'Sant Arcangelo', tipo: 'restaurante', color: '#C8553D', tinta: '#2A1510',
    panel: 'https://direccionlanegratomasa.github.io/trattoria-caja-app/ventas.html',
    url: 'https://script.google.com/macros/s/AKfycbzil3aCgzpUw16iMGT5AGeSTzWG16b90oy87p44wmJlA40JEFYx8Q-JQRcNgBUzehXJeQ/exec' },
  { id: 'apartments', nombre: 'apARTments', empresa: 'Monte Segade', tipo: 'apartamentos', color: '#4DB3F0', tinta: '#0B2545',
    panel: 'https://direccionlanegratomasa.github.io/apartments-panel/',
    url: 'https://script.google.com/macros/s/AKfycbzK8IgHHmOWhARBs5F9-UMYvlIvTVwDXGRvECxIX7je2tJsCJ85x7_vQqVIGLOoFB0/exec' }
];
var PG = { contabilidad: 'portal_contabilidad.json', vueltas: 2000, sesionDias: 90, cacheSeg: 3600, archivo: 'portal_grupo_ultimo.json', zona: 'Europe/Madrid' };

/* ---------------- Web ---------------- */
function doPost(e){
  var d; try { d = JSON.parse(e.postData.contents); } catch (x){ return salida_({ ok: false, error: 'Petición no válida.' }); }
  try {
    switch (d.accion){
      case 'entrar': return salida_(entrar_(d));
      case 'datos': { var u = sesion_(d.token); return salida_(datos_(u, !!d.recargar)); }
      case 'salir': cerrarSesion_(d.token); return salida_({ ok: true });
      case 'clave': { var u2 = sesion_(d.token); return salida_(cambiarClave_(u2, d)); }
      case 'usuarios': exigirAdmin_(d.token); return salida_(listaUsuarios_());
      case 'usuarioGuardar': exigirAdmin_(d.token); return salida_(usuarioGuardar_(d));
      case 'usuarioBorrar': { var a = exigirAdmin_(d.token); return salida_(usuarioBorrar_(d, a)); }
    }
    return salida_({ ok: false, error: 'Acción no válida.' });
  } catch (err){ return salida_({ ok: false, error: err.message || String(err), codigo: err.codigo || '' }); }
}
function doGet(){ return salida_({ ok: true, servicio: 'Portal del grupo' }); }
function salida_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function falla_(m, c){ var e = new Error(m); e.codigo = c || ''; return e; }
function props_(){ return PropertiesService.getScriptProperties(); }
function leerJsonProp_(k, def){ try { var v = props_().getProperty(k); return v ? JSON.parse(v) : def; } catch (e){ return def; } }

/* ---------------- Sociedades ---------------- */
function sociedades_(){ var s = leerJsonProp_('PG_SOCIEDADES', null); return Array.isArray(s) && s.length ? s : SOCIEDADES; }
function permitidas_(u){ var todas = sociedades_(); return u.soc.indexOf('*') >= 0 ? todas : todas.filter(function(s){ return u.soc.indexOf(s.id) >= 0; }); }

/* ---------------- Usuarios y acceso ---------------- */
function clave_(nombre){ return String(nombre || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-'); }
function usuarios_(){ return leerJsonProp_('PG_USUARIOS', {}); }
function guardarUsuarios_(u){ props_().setProperty('PG_USUARIOS', JSON.stringify(u)); }
function huella_(clave, sal, vueltas){
  var h = Utilities.newBlob(sal + ':' + clave).getBytes();
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h);
  for (var i = 1; i < vueltas; i++) d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, d.concat(h));
  return d.map(function(b){ return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}
function igual_(a, b){ a = String(a); b = String(b); var r = a.length ^ b.length; for (var i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return r === 0; }
function salNueva_(){ return Utilities.getUuid().replace(/-/g, '').slice(0, 24); }
function validarClave_(c){ if (typeof c !== 'string' || c.length < 8 || c.length > 100) throw falla_('La contraseña debe tener al menos 8 caracteres.'); }

function entrar_(d){
  var cache = CacheService.getScriptCache(), k = clave_(d.usuario), cf = 'fallos:' + k, fallos = +(cache.get(cf) || 0);
  if (fallos >= 6) throw falla_('Demasiados intentos. Espera 10 minutos.');
  var U = usuarios_(), u = U[k];
  var ok = u && typeof d.clave === 'string' && d.clave.length < 200 && igual_(huella_(d.clave, u.sal, PG.vueltas), u.huella);
  if (!ok){ cache.put(cf, String(fallos + 1), 600); Utilities.sleep(400); throw falla_('Usuario o contraseña incorrectos.'); }
  cache.remove(cf);
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var s = leerJsonProp_('PG_SESIONES', {}), ahora = Date.now();
    Object.keys(s).forEach(function(t){ if (s[t].h < ahora) delete s[t]; });
    s[token] = { u: k, h: ahora + PG.sesionDias * 864e5 };
    props_().setProperty('PG_SESIONES', JSON.stringify(s));
  } finally { lock.releaseLock(); }
  return { ok: true, token: token, usuario: u.nombre };
}
function sesion_(t){
  var s = leerJsonProp_('PG_SESIONES', {})[String(t || '')];
  if (!s || s.h < Date.now()) throw falla_('Tu sesión ha caducado. Vuelve a entrar.', 'SESION');
  var u = usuarios_()[s.u]; if (!u) throw falla_('Este usuario ya no tiene acceso.', 'SESION');
  u.id = s.u; return u;
}
function exigirAdmin_(t){ var u = sesion_(t); if (!u.admin) throw falla_('Solo el administrador puede hacer esto.'); return u; }
function cerrarSesion_(t){ var lock = LockService.getScriptLock(); lock.waitLock(10000); try { var s = leerJsonProp_('PG_SESIONES', {}); delete s[String(t || '')]; props_().setProperty('PG_SESIONES', JSON.stringify(s)); } finally { lock.releaseLock(); } }
function cerrarSesionesDe_(id){ var s = leerJsonProp_('PG_SESIONES', {}); Object.keys(s).forEach(function(t){ if (s[t].u === id) delete s[t]; }); props_().setProperty('PG_SESIONES', JSON.stringify(s)); }

function cambiarClave_(u, d){
  if (!igual_(huella_(String(d.actual || ''), u.sal, PG.vueltas), u.huella)) throw falla_('La contraseña actual no es correcta.');
  validarClave_(d.nueva);
  var U = usuarios_(), x = U[u.id]; x.sal = salNueva_(); x.huella = huella_(d.nueva, x.sal, PG.vueltas); guardarUsuarios_(U);
  return { ok: true };
}
function listaUsuarios_(){
  var U = usuarios_();
  return { ok: true, sociedades: sociedades_().map(function(s){ return { id: s.id, nombre: s.nombre, empresa: s.empresa }; }),
    usuarios: Object.keys(U).sort().map(function(k){ return { id: k, nombre: U[k].nombre, soc: U[k].soc, admin: !!U[k].admin, part: U[k].part || {} }; }) };
}
function usuarioGuardar_(d){
  var nombre = String(d.nombre || '').trim(); if (!nombre || nombre.length > 40) throw falla_('Escribe el nombre.');
  var k = clave_(nombre), U = usuarios_(), x = U[k], ids = sociedades_().map(function(s){ return s.id; });
  var soc = (Array.isArray(d.soc) ? d.soc : []).filter(function(i){ return i === '*' || ids.indexOf(i) >= 0; });
  if (!soc.length) throw falla_('Marca al menos una sociedad.');
  if (!x){ validarClave_(d.clave); x = U[k] = { nombre: nombre }; }
  if (d.clave){ validarClave_(d.clave); x.sal = salNueva_(); x.huella = huella_(d.clave, x.sal, PG.vueltas); cerrarSesionesDe_(k); }
  x.nombre = nombre; x.soc = soc; x.admin = !!d.admin;
  if (d.part && typeof d.part === 'object'){
    var part = {}; Object.keys(d.part).forEach(function(i){ var v = Number(String(d.part[i]).replace(',', '.')); if (ids.indexOf(i) >= 0 && isFinite(v) && v > 0){ if (v > 100) throw falla_('La participación no puede pasar del 100 %.'); part[i] = Math.round(v * 100) / 100; } });
    x.part = part;
  }
  if (!Object.keys(U).some(function(i){ return U[i].admin; })) throw falla_('Tiene que quedar al menos un administrador.');
  guardarUsuarios_(U);
  return listaUsuarios_();
}
function usuarioBorrar_(d, admin){
  var k = clave_(d.id), U = usuarios_(); if (!U[k]) throw falla_('No existe ese usuario.');
  if (k === admin.id) throw falla_('No puedes borrarte a ti mismo.');
  delete U[k]; guardarUsuarios_(U); cerrarSesionesDe_(k);
  return listaUsuarios_();
}

/* ---------------- Resúmenes de las sociedades ---------------- */
function archivoUltimo_(){ var it = DriveApp.getFilesByName(PG.archivo); while (it.hasNext()){ var f = it.next(); if (!f.isTrashed()) return f; } return null; }
function leerUltimo_(){ var f = archivoUltimo_(); if (!f) return {}; try { return JSON.parse(f.getBlob().getDataAsString('UTF-8')); } catch (e){ return {}; } }
function guardarUltimo_(o){ var t = JSON.stringify(o), f = archivoUltimo_(); if (f) f.setContent(t); else DriveApp.createFile(PG.archivo, t, 'application/json'); }
function cachePut_(k, texto){
  var c = CacheService.getScriptCache(), z = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(texto, 'application/json')).getBytes()), n = Math.ceil(z.length / 90000), o = {};
  for (var i = 0; i < n; i++) o[k + ':' + i] = z.slice(i * 90000, (i + 1) * 90000);
  o[k + ':n'] = String(n); try { c.putAll(o, PG.cacheSeg); } catch (e){}
}
function cacheGet_(k){
  var c = CacheService.getScriptCache(), n = +(c.get(k + ':n') || 0); if (!n) return null;
  var ks = []; for (var i = 0; i < n; i++) ks.push(k + ':' + i);
  var g = c.getAll(ks), z = ''; for (var j = 0; j < n; j++){ if (!g[ks[j]]) return null; z += g[ks[j]]; }
  try { return Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(z), 'application/x-gzip')).getDataAsString('UTF-8'); } catch (e){ return null; }
}
/** Pide el resumen a las sociedades indicadas (en paralelo). Devuelve {id: {datos, actualizado} | {error}} */
function pedir_(lista){
  var tok = ScriptApp.getIdentityToken(), out = {};
  var rs = UrlFetchApp.fetchAll(lista.map(function(s){ return { url: s.url, method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify({ accion: 'grupoResumen', idToken: tok }), muteHttpExceptions: true, followRedirects: true }; }));
  rs.forEach(function(r, i){
    var s = lista[i];
    try {
      var j = JSON.parse(r.getContentText());
      if (!j.ok) throw new Error(j.error || 'sin datos');
      delete j.ok; out[s.id] = { datos: j, actualizado: new Date().toISOString() };
    } catch (e){ out[s.id] = { error: 'No contesta ahora (' + (e.message || r.getResponseCode()) + ').' }; }
  });
  return out;
}
function resumenes_(lista, recargar){
  var res = {}, faltan = [];
  lista.forEach(function(s){ var t = recargar ? null : cacheGet_('soc:' + s.id); if (t){ try { res[s.id] = JSON.parse(t); return; } catch (e){} } faltan.push(s); });
  if (faltan.length){
    var nuevos = pedir_(faltan), ultimo = null, cambiado = false;
    faltan.forEach(function(s){
      var x = nuevos[s.id];
      if (x.datos){ res[s.id] = x; cachePut_('soc:' + s.id, JSON.stringify(x)); ultimo = ultimo || leerUltimo_(); ultimo[s.id] = x; cambiado = true; }
      else { ultimo = ultimo || leerUltimo_(); res[s.id] = ultimo[s.id] ? { datos: ultimo[s.id].datos, actualizado: ultimo[s.id].actualizado, aviso: x.error + ' Se muestran los últimos datos guardados.' } : { error: x.error }; }
    });
    if (cambiado) guardarUltimo_(ultimo);
  }
  return res;
}
/** Costes de la contabilidad (libro mayor de la gestoría) ya resumidos por mes: archivo portal_contabilidad.json de Drive.
    Para cada sociedad que aparezca, sus meses sustituyen a los de Yurest. */
function contabilidad_(){
  var c = CacheService.getScriptCache(), t = c.get('contab');
  if (!t){ var it = DriveApp.getFilesByName(PG.contabilidad), f = null; while (it.hasNext()){ var x = it.next(); if (!x.isTrashed() && (!f || x.getLastUpdated() > f.getLastUpdated())) f = x; }
    t = f ? f.getBlob().getDataAsString('UTF-8') : '{}'; try { c.put('contab', t, 600); } catch (e){} }
  try { return JSON.parse(t); } catch (e){ return {}; }
}
function datos_(u, recargar){
  var lista = permitidas_(u), R = resumenes_(lista, recargar && u.admin), C = contabilidad_();
  lista.forEach(function(s){
    var k = C[s.id], r = R[s.id]; if (!k || !k.meses || !r || !r.datos || s.tipo === 'apartamentos') return;
    var g = r.datos.gastos || {}; Object.keys(k.meses).forEach(function(m){ g[m] = k.meses[m]; });
    r.datos.gastos = g; r.datos.avisoGastos = ''; r.datos.fuenteCostes = { fuente: 'contabilidad', archivo: k.archivo, ultimoAsiento: k.ultimoAsiento };
  });
  return { ok: true, usuario: u.nombre, admin: !!u.admin, part: u.part || {}, sociedades: lista.map(function(s){
    var r = R[s.id] || {};
    return { id: s.id, nombre: s.nombre, empresa: s.empresa, tipo: s.tipo, color: s.color, tinta: s.tinta, panel: s.panel, datos: r.datos || null, actualizado: r.actualizado || '', aviso: r.aviso || '', error: r.error || '' };
  }) };
}

/* ---------------- A mano ---------------- */
function configurar(){
  var U = usuarios_();
  if (!U.jorge){
    if (typeof PG_ACCESO_INICIAL === 'undefined') throw new Error('Falta acceso.gs con la huella inicial de Jorge.');
    U.jorge = { nombre: 'Jorge', sal: PG_ACCESO_INICIAL.sal, huella: PG_ACCESO_INICIAL.huella, soc: ['*'], admin: true };
    guardarUsuarios_(U);
  }
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction() === 'actualizarTodo') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('actualizarTodo').timeBased().everyDays(1).atHour(11).inTimezone(PG.zona).create();
  Logger.log('Configurado. Usuarios: ' + Object.keys(U).join(', ') + '. Actualización diaria entre las 11:00 y las 12:00.');
}
function actualizarTodo(){ var r = resumenes_(sociedades_(), true); Object.keys(r).forEach(function(k){ Logger.log(k + ': ' + (r[k].error || r[k].aviso || 'bien, ' + JSON.stringify(r[k].datos).length + ' caracteres')); }); }
function probar(){ var p = pedir_(sociedades_()); Object.keys(p).forEach(function(k){ var x = p[k]; Logger.log(k + ': ' + (x.error || ('días: ' + Object.keys(x.datos.dias || x.datos.diario || {}).length))); }); }
/** Prueba lo que recibe la página (como administrador), dos veces: la segunda sale de la caché. */
function probarPagina(){
  for (var i = 0; i < 2; i++){
    var t = Date.now(), r = datos_({ nombre: 'Prueba', soc: ['*'], admin: true }, false);
    Logger.log('Vuelta ' + (i + 1) + ' (' + (Date.now() - t) + ' ms): ' + r.sociedades.map(function(s){ return s.id + (s.error ? ' ERROR ' + s.error : ' ' + JSON.stringify(s.datos).length + ' car.'); }).join(' · '));
  }
}
