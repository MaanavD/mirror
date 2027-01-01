// Trial safety net, in plain old script so it runs even where the page's modules do not.
// It reports errors and the browser version to the server, and returns the wall to the default if the page never starts.
(function () {
  var log = function (m) { try { new Image().src = '/api/trial?log=' + encodeURIComponent(String(m).slice(0, 190)) + '&r=' + Date.now(); } catch (e) {} };
  log('guard ' + navigator.userAgent.replace(/.*(Chrom\w*\/[\d.]+).*/, '$1'));
  try { var gl = document.createElement('canvas').getContext('webgl'), ext = gl && gl.getExtension('WEBGL_debug_renderer_info'); log('gpu ' + (gl ? (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'webgl, renderer hidden') : 'no webgl') + ' cores=' + navigator.hardwareConcurrency + ' dpr=' + devicePixelRatio + ' ' + innerWidth + 'x' + innerHeight); } catch (e) { log('gpu ? ' + e.message); }
  window.addEventListener('error', function (e) { log('error ' + (e.message || (e.target && e.target.src) || 'load') + ' ' + (e.filename || '').split('/').pop() + ':' + (e.lineno || '')); }, true);
  window.addEventListener('unhandledrejection', function (e) { log('rejected ' + (e.reason && (e.reason.message || e.reason))); });
  setTimeout(function () {
    if (window.ready || /[?&]preview/.test(location.search)) return;
    log('never started: back to default');
    var x = new XMLHttpRequest(); x.open('GET', '/api/trial?set=off'); x.onloadend = function () { location.replace('/dashboard?view=mirror'); }; x.send();
  }, 25000);
})();
