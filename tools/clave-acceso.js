// Genera la pareja de claves ECDSA P-256 del acceso automático. Todo ocurre en el navegador.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  $('gen').addEventListener('click', function () {
    crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']).then(function (kp) {
      return Promise.all([crypto.subtle.exportKey('jwk', kp.privateKey), crypto.subtle.exportKey('jwk', kp.publicKey)]);
    }).then(function (j) {
      var priv = {kty: 'EC', crv: 'P-256', x: j[0].x, y: j[0].y, d: j[0].d};
      $('priv').value = JSON.stringify(priv);
      $('pub').value = j[1].x + '.' + j[1].y;
      $('out').hidden = false; $('gen').hidden = true;
    });
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy]'); if (!b) return;
    var ta = $(b.dataset.copy); ta.select();
    try { navigator.clipboard.writeText(ta.value).then(function () { b.textContent = 'Copiada'; }); } catch (er) { document.execCommand('copy'); b.textContent = 'Copiada'; }
  });
})();
