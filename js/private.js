/* Część prywatna panelu: odszyfrowanie hasłem właściciela (PBKDF2-SHA256 → AES-256-GCM) i scalenie z danymi publicznymi.
   Hasło nie opuszcza przeglądarki. Bez hasła dane osobiste pozostają nieczytelnym blokiem w pliku danych. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PanelPrivate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function b64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function normalize(p) { return String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-'); }
  function merge(pub, priv) {
    var out = JSON.parse(JSON.stringify(pub));
    function at(path) { return path.reduce(function (o, k) { return o[k]; }, out); }
    (priv.patches || []).forEach(function (e) { var parent = at(e[0].slice(0, -1)); parent[e[0][e[0].length - 1]] = e[1]; });
    (priv.appends || []).forEach(function (e) { at(e[0]).push(e[1]); });
    delete out.locked;
    out.unlocked = true;
    return out;
  }
  function available() { return typeof crypto !== 'undefined' && !!crypto.subtle; }
  function decrypt(box, passphrase) {
    if (!available()) return Promise.reject(new Error('Ta przeglądarka nie udostępnia szyfrowania (wymagane połączenie https).'));
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(normalize(passphrase).normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
      .then(function (km) { return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(box.salt), iterations: box.iter, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']); })
      .then(function (key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(box.iv) }, key, b64(box.ct)); })
      .then(function (buf) { return JSON.parse(new TextDecoder().decode(buf)); });
  }
  function unlock(pub, passphrase) { return decrypt(pub.locked, passphrase).then(function (priv) { return merge(pub, priv); }); }
  return { unlock: unlock, merge: merge, normalize: normalize, available: available };
});
