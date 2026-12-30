/* ====== Informes de CoverManager → GitHub ======
   CoverManager manda cada semana a direccion.lanegratomasa@gmail.com (desde noreply@covermanager.com) los informes
   programados de La Negra Tomasa con un enlace a un CSV («Tracking de reservas (Ampliado)», «Reservas canceladas
   dentro de las X horas…», y los que se programen después).
   Este archivo lee esos correos, descarga cada CSV y lo manda al servicio de la web de ventas (acción «coverGuardar»),
   que lo guarda en el repositorio privado negra-caja, carpeta cover/<tipo>/<desde>_<hasta>.csv, con un índice.
   Se identifica con el mismo «identity token» que los datáfonos: no hay claves que copiar.

   A mano:
     coverProbar     → descarga el informe más reciente y enseña el principio (no guarda nada)
     coverHistorico  → sube todos los informes que haya en el correo (una vez)
     coverProgramar  → lo deja automático: cada día entre las 4 y las 5 sube los informes nuevos */
var COVER_ = { remitente: 'noreply@covermanager.com', zona: 'Europe/Madrid', maxHechos: 400 };

function coverMensajes_(dias){
  var q = 'from:' + COVER_.remitente + ' subject:"Informe de" newer_than:' + dias + 'd', out = [], inicio = 0, hilos;
  do {
    hilos = GmailApp.search(q, inicio, 100);
    hilos.forEach(function(h){ h.getMessages().forEach(function(m){ if (String(m.getFrom()).toLowerCase().indexOf(COVER_.remitente) >= 0) out.push(m); }); });
    inicio += hilos.length;
  } while (hilos.length === 100 && inicio < 2000);
  return out.sort(function(a, b){ return a.getDate() - b.getDate(); });
}
/** Asunto «Informe de <tipo> (AAAA-MM-DD / AAAA-MM-DD)» → { tipo, desde, hasta }; cuerpo → enlace y nombre del CSV */
function coverLeer_(m){
  var asunto = m.getSubject(), x = /^Informe de (.+?) \((\d{4}-\d{2}-\d{2}) \/ (\d{4}-\d{2}-\d{2})\)\s*$/.exec(asunto);
  var html = m.getBody(), a = /<a[^>]+href="([^"]+)"[^>]*>\s*"?([^"<]+\.csv)"?\s*<\/a>/i.exec(html);
  if (!x || !a) return null;
  return { id: m.getId(), tipo: x[1].replace(/^Informe de /i, '').trim(), desde: x[2], hasta: x[3], url: a[1].replace(/&amp;/g, '&'), nombre: a[2].trim(), recibido: m.getDate().toISOString() };
}
function coverDescargar_(inf){
  var r = UrlFetchApp.fetch(inf.url, { followRedirects: true, muteHttpExceptions: true });
  var cod = r.getResponseCode(), tipo = String(r.getHeaders()['Content-Type'] || r.getHeaders()['content-type'] || '');
  if (cod !== 200) throw new Error('HTTP ' + cod);
  var b = r.getBlob(), txt = b.getDataAsString('UTF-8');
  if (/^\s*<(!doctype|html)/i.test(txt)) throw new Error('el enlace devuelve una página web, no el CSV (¿caducado o pide sesión?)');
  if (txt.charCodeAt(0) === 0xFEFF) txt = txt.slice(1);
  return { csv: txt, tipoContenido: tipo, bytes: b.getBytes().length };
}
function coverEnviar_(lote){
  var url = (typeof dtfProp_ === 'function' ? dtfProp_('URL_SERVICIO', DTF_.url) : DTF_.url);
  var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify({ accion: 'coverGuardar', idToken: ScriptApp.getIdentityToken(), informes: lote }), muteHttpExceptions: true, followRedirects: true });
  var j; try { j = JSON.parse(r.getContentText()); } catch (e){ throw new Error('El servicio no ha respondido bien (HTTP ' + r.getResponseCode() + ').'); }
  if (!j.ok) throw new Error('El servicio ha rechazado los informes: ' + (j.error || 'sin detalle'));
  return j;
}
function coverSubir_(dias){
  var props = PropertiesService.getScriptProperties(), hechos = JSON.parse(props.getProperty('COVER_HECHOS') || '[]'), subidos = 0, fallos = [];
  coverMensajes_(dias).forEach(function(m){
    if (hechos.indexOf(m.getId()) >= 0) return;
    var inf = coverLeer_(m); if (!inf){ fallos.push(m.getSubject() + ': no se entiende el correo'); return; }
    try {
      var d = coverDescargar_(inf);
      coverEnviar_([{ tipo: inf.tipo, desde: inf.desde, hasta: inf.hasta, nombre: inf.nombre, recibido: inf.recibido, csv: d.csv }]);
      hechos.push(m.getId()); subidos++;
    } catch (e){ fallos.push(inf.tipo + ' ' + inf.desde + ': ' + e.message); }
  });
  props.setProperty('COVER_HECHOS', JSON.stringify(hechos.slice(-COVER_.maxHechos)));
  Logger.log('Informes de CoverManager subidos: ' + subidos + (fallos.length ? ' · no se han podido subir ' + fallos.length + ': ' + fallos.slice(0, 8).join(' | ') : ''));
}
function coverSubir(){ coverSubir_(10); }
function coverHistorico(){ coverSubir_(400); }
function coverProgramar(){
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction() === 'coverSubir') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('coverSubir').timeBased().everyDays(1).atHour(4).inTimezone(COVER_.zona).create();
  Logger.log('Programado: cada día entre las 4:00 y las 5:00 se suben los informes nuevos de CoverManager.');
}
function coverProbar(){
  var ms = coverMensajes_(400); Logger.log('Correos de informes de CoverManager encontrados: ' + ms.length);
  if (!ms.length) return;
  var tipos = {}; ms.forEach(function(m){ var i = coverLeer_(m); var k = i ? i.tipo : '(no entendido) ' + m.getSubject(); tipos[k] = (tipos[k] || 0) + 1; });
  Logger.log('Por tipo: ' + JSON.stringify(tipos));
  var inf = coverLeer_(ms[ms.length - 1]); Logger.log('Más reciente: ' + JSON.stringify({ tipo: inf.tipo, desde: inf.desde, hasta: inf.hasta, nombre: inf.nombre }));
  var d = coverDescargar_(inf);
  Logger.log('Descargado: ' + d.bytes + ' bytes, ' + d.tipoContenido + ', ' + d.csv.split('\n').length + ' líneas. Cabecera: ' + d.csv.split('\n')[0].slice(0, 400));
}
