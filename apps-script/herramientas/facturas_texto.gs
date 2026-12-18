/* ====== Herramienta: texto de las facturas de proveedores (PDF / Excel) de una carpeta de Drive ======
   Uso puntual en el cierre mensual de la Trattoria (Sant Arcangelo): convierte cada factura de la carpeta del mes
   (y sus subcarpetas) a texto con el OCR de Drive, borra la copia, y guarda todo en «facturas_texto_<mes>.json» en Drive.
   Así se pueden leer y clasificar las facturas del mes de una vez. No cambia ni mueve las facturas originales.
   Si tarda más de 5 minutos, se para y guarda lo hecho: se vuelve a ejecutar y sigue donde lo dejó. */
var FT_ = { carpetas: { '2026-10': '1IU77o3TvwvFdX9Gcu8OHBGzSo9ECepPT', '2026-11': '1iViLpx65OS6IvZYh6qRK8uKEJT80HzsX' }, maxTexto: 8000 };

function facturasTextoOctubre(){ facturasTexto_('2026-10'); }
function facturasTextoNoviembre(){ facturasTexto_('2026-11'); }

function facturasTexto_(mes){
  var t0 = Date.now(), nombre = 'facturas_texto_' + mes + '.json', previo = ftLeer_(nombre), hechos = {};
  (previo.facturas || []).forEach(function(f){ hechos[f.id] = 1; });
  var lista = []; ftListar_(DriveApp.getFolderById(FT_.carpetas[mes]), '', lista);
  var out = previo.facturas || [], pendientes = 0;
  lista.forEach(function(f){
    if (hechos[f.id]) return;
    if (Date.now() - t0 > 5 * 60 * 1000){ pendientes++; return; }
    var o = { id: f.id, nombre: f.nombre, ruta: f.ruta, tipo: f.tipo, bytes: f.bytes };
    try { o.texto = ftTexto_(f).slice(0, FT_.maxTexto); } catch (e){ o.error = String(e.message || e).slice(0, 200); }
    out.push(o);
  });
  ftGuardar_(nombre, { mes: mes, total: lista.length, pendientes: pendientes, facturas: out, generado: new Date().toISOString() });
  Logger.log(mes + ': ' + out.length + ' de ' + lista.length + ' archivos leídos' + (pendientes ? ' · faltan ' + pendientes + ': vuelve a ejecutar' : ' · completo') + ' → ' + nombre);
}
function ftListar_(carpeta, ruta, lista){
  var it = carpeta.getFiles();
  while (it.hasNext()){ var f = it.next(); if (f.isTrashed()) continue; var n = f.getName(); if (/^\._/.test(n) || /\.ini$/i.test(n)) continue; lista.push({ id: f.getId(), nombre: n, ruta: ruta, tipo: f.getMimeType(), bytes: f.getSize() }); }
  var sub = carpeta.getFolders();
  while (sub.hasNext()){ var c = sub.next(); ftListar_(c, (ruta ? ruta + ' / ' : '') + c.getName(), lista); }
}
function ftTexto_(f){
  var hoja = /spreadsheet|excel/i.test(f.tipo), destino = hoja ? MimeType.GOOGLE_SHEETS : MimeType.GOOGLE_DOCS;
  if (!hoja && !/pdf|image/i.test(f.tipo)) return '';
  var copia = Drive.Files.copy({ name: 'tmp factura ' + f.id, mimeType: destino }, f.id, { ocrLanguage: 'es' });
  try {
    var url = 'https://www.googleapis.com/drive/v3/files/' + copia.id + '/export?mimeType=' + encodeURIComponent(hoja ? 'text/csv' : 'text/plain');
    var r = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('exportar: HTTP ' + r.getResponseCode());
    return r.getContentText('UTF-8').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n');
  } finally { try { DriveApp.getFileById(copia.id).setTrashed(true); } catch (e){} }
}
function ftArchivo_(nombre){ var it = DriveApp.getFilesByName(nombre); while (it.hasNext()){ var f = it.next(); if (!f.isTrashed()) return f; } return null; }
function ftLeer_(nombre){ var f = ftArchivo_(nombre); if (!f) return {}; try { return JSON.parse(f.getBlob().getDataAsString('UTF-8')); } catch (e){ return {}; } }
function ftGuardar_(nombre, o){ var t = JSON.stringify(o), f = ftArchivo_(nombre); if (f) f.setContent(t); else DriveApp.createFile(nombre, t, 'application/json'); }
