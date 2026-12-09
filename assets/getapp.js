/* The "Get the app" page: shows the right install route for the visitor's device. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var ua = navigator.userAgent;
  var standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var android = /Android/.test(ua);
  var prompt = window.daffInstallPrompt || null;

  function show() {
    ["cardInstalled", "cardInstall", "cardIos", "cardAndroid", "cardDesktop"].forEach(function (id) { $(id).hidden = true; });
    if (standalone) { $("cardInstalled").hidden = false; return; }
    if (prompt) { $("cardInstall").hidden = false; return; }
    if (ios) {
      $("cardIos").hidden = false;
      $("iosNotSafari").hidden = !/CriOS|FxiOS|EdgiOS|OPiOS|Instagram|FBAN|FBAV/.test(ua);
      return;
    }
    if (android) { $("cardAndroid").hidden = false; return; }
    $("cardDesktop").hidden = false;
  }
  window.addEventListener("daff-install-ready", function () { prompt = window.daffInstallPrompt; show(); });
  window.addEventListener("appinstalled", function () { standalone = true; prompt = null; show(); });
  $("installBtn").addEventListener("click", function () {
    if (!prompt) { show(); return; }
    prompt.prompt();
    var done = function () { prompt = null; window.daffInstallPrompt = null; $("installMsg").textContent = "If you chose Install, the Daff icon is now on your home screen."; };
    if (prompt.userChoice && prompt.userChoice.then) { prompt.userChoice.then(done, done); } else { done(); }
  });
  show();
})();
