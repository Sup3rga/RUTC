// Injecté dans la page Monkeytype. Lit le WPM affiché quand le bouton « Valider » est pressé.
(function () {
  try {
    if (!/(^|\.)monkeytype\.com$/.test(location.hostname)) return;
    if (window.__rutcProbe) return;
    window.__rutcProbe = true;

    var last = ''; // empreinte du dernier résultat envoyé (évite d'envoyer deux fois le même test)

    function send(wpm, error, mode, seconds) {
      try { window.__TAURI_INTERNALS__.invoke('report_result', { wpm: wpm, error: error, mode: mode || null, seconds: seconds == null ? null : seconds }); } catch (e) { /* IPC indisponible */ }
    }
    function visibleResult() {
      var r = document.querySelector('#result');
      return r && r.getClientRects().length > 0 ? r : null;
    }

    // Quand l'écran de résultat disparaît (nouveau test), on peut accepter un nouveau résultat.
    setInterval(function () {
      if (!visibleResult() || !document.querySelector('#result [data-ui-element="resultStat"]')) last = '';
    }, 500);

    window.__rutcForget = function () { last = ''; };

    window.__rutcCheck = function () {
      var r = visibleResult();
      if (!r) return send(null, 'Aucun résultat affiché : terminez d’abord le test.');

      // Bloc « wpm » : <div data-ui-element="resultStat"> … wpm … <div data-ui-element="resultStatValue" aria-label="47.20 wpm">
      var stats = r.querySelectorAll('[data-ui-element="resultStat"]');
      var stat = null;
      for (var i = 0; i < stats.length; i++) {
        var head = stats[i].firstElementChild;
        var label = ((head ? head.textContent : stats[i].textContent) || '').trim().toLowerCase();
        if (label === 'wpm') { stat = stats[i]; break; }
      }
      if (!stat) return send(null, 'WPM introuvable : l’unité affichée doit être « wpm ».');
      var value = stat.querySelector('[data-ui-element="resultStatValue"]');
      if (!value) return send(null, 'Valeur du WPM introuvable.');
      var wpm = parseFloat(value.getAttribute('aria-label') || value.textContent || '');
      if (!isFinite(wpm)) return send(null, 'Valeur du WPM illisible.');

      // Type de test : « time 15 english » → mode « time », durée 15 s (le contrôle de durée est fait côté poste ET côté bureau).
      var mode = null, seconds = null;
      for (var j = 0; j < stats.length; j++) {
        var h = stats[j].firstElementChild;
        if (((h ? h.textContent : '') || '').trim().toLowerCase() === 'test type') {
          var v = stats[j].querySelector('[data-ui-element="resultStatValue"]');
          var m = /^\s*(\w+)\s*(\d+)?/.exec((v && (v.innerText || v.textContent)) || '');
          if (m) { mode = m[1].toLowerCase(); seconds = m[2] ? parseInt(m[2], 10) : null; }
          break;
        }
      }

      var all = r.querySelectorAll('[data-ui-element="resultStatValue"]');
      var fp = Array.prototype.map.call(all, function (x) { return (x.getAttribute('aria-label') || '') + '|' + x.textContent; }).join('~');
      if (fp === last) return send(null, 'Ce résultat a déjà été envoyé. Refaites un test.');
      last = fp;
      send(wpm, null, mode, seconds);
    };
  } catch (e) { /* ne jamais gêner la page */ }
})();
