/* ====== Conexión con Yurest (solo lectura) · para scripts que no tienen todavía yurest_servicios ======
   Es la misma conexión que usa el script de La Negra (yurest_servicios), reducida a lo necesario.
   Propiedades de la secuencia de comandos (las pega Jorge; NUNCA se escriben en el código ni en el chat):
     YUREST_TOKEN  → clave de integración de ESTA sociedad en Yurest (cabecera X-Provider-Token)
     YUREST_EMAIL  → correo del usuario de Yurest con acceso a la API
     YUREST_CLAVE  → contraseña de ese usuario
   Para comprobarlo: ejecutar grupoYurestRevisar y después grupoGastosMuestra (archivo grupo). */
var YUREST_ = { base: 'https://cliente.yurest.com/ws', zona: 'Europe/Madrid' };
function yurestProp_(k){ return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function yurestFalla_(m){ var e = new Error(m); e.publico = true; return e; }
function yurestToken_(forzar){
  var cache = CacheService.getScriptCache();
  if (!forzar){ var c = cache.get('yurest:tok'); if (c) return c; }
  var prov = yurestProp_('YUREST_TOKEN'), mail = yurestProp_('YUREST_EMAIL'), clave = yurestProp_('YUREST_CLAVE');
  if (!prov || !mail || !clave) throw yurestFalla_('Yurest todavía no está configurado en este script.');
  var r = UrlFetchApp.fetch(YUREST_.base + '/v2/auth/login', { method: 'post', contentType: 'application/json', headers: { 'X-Provider-Token': prov }, payload: JSON.stringify({ email: mail, password: clave }), muteHttpExceptions: true });
  var j; try { j = JSON.parse(r.getContentText()); } catch (e){ j = null; }
  if (r.getResponseCode() !== 200 || !j || !j.data || !j.data.access_token){ Logger.log('Yurest login: HTTP %s', r.getResponseCode()); throw yurestFalla_('No se ha podido entrar en Yurest.'); }
  cache.put('yurest:tok', j.data.access_token, 6 * 3600);
  return j.data.access_token;
}
function yurestGet_(ruta, params){
  var q = Object.keys(params).map(function(k){ return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
  for (var intento = 0; intento < 2; intento++){
    var r = UrlFetchApp.fetch(YUREST_.base + ruta + '?' + q, { method: 'get', headers: { 'Authorization': 'Bearer ' + yurestToken_(intento === 1), 'X-Provider-Token': yurestProp_('YUREST_TOKEN') }, muteHttpExceptions: true });
    var cod = r.getResponseCode();
    if ((cod === 401 || cod === 419) && intento === 0) continue;
    if (cod !== 200){ Logger.log('Yurest %s: HTTP %s', ruta, cod); throw yurestFalla_(cod === 403 ? 'El usuario de Yurest no tiene permiso para ese informe.' : 'Yurest no responde ahora.'); }
    try { return JSON.parse(r.getContentText()); } catch (e){ throw yurestFalla_('Yurest ha respondido algo inesperado.'); }
  }
}
