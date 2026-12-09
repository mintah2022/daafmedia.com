/* Makes the site installable as a phone app and shows an "Install" bar when the phone allows it. */
(function () {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () {}); });
  }
  var standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (standalone) return;
  var dismissed = false;
  try { dismissed = localStorage.getItem("daff-install-dismissed") === "1"; } catch (e) {}
  if (dismissed && !(document.body && document.body.hasAttribute("data-app-page"))) {
    // Still remember the prompt so the Get the app page can use it later in this visit.
    window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); window.daffInstallPrompt = e; window.dispatchEvent(new Event("daff-install-ready")); });
    return;
  }

  function bar(text, buttonLabel, onButton) {
    var el = document.createElement("div");
    el.setAttribute("role", "region");
    el.setAttribute("aria-label", "Install the app");
    el.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:50;background:#24060f;color:#fffaf0;" +
      "border-radius:14px;padding:12px 14px;display:flex;gap:10px;align-items:center;font:500 14px/1.35 'Instrument Sans',system-ui,sans-serif;" +
      "box-shadow:0 10px 30px rgba(0,0,0,.35);max-width:520px;margin:0 auto";
    var msg = document.createElement("span"); msg.textContent = text; msg.style.flex = "1";
    el.appendChild(msg);
    if (buttonLabel) {
      var go = document.createElement("button"); go.type = "button"; go.textContent = buttonLabel;
      go.style.cssText = "background:#fab10c;color:#24060f;border:0;border-radius:999px;padding:9px 16px;font:700 14px 'Instrument Sans',system-ui,sans-serif;cursor:pointer";
      go.addEventListener("click", function () { onButton(el); });
      el.appendChild(go);
    }
    var x = document.createElement("button"); x.type = "button"; x.textContent = "\u00d7"; x.setAttribute("aria-label", "Close");
    x.style.cssText = "background:none;border:0;color:#fffaf0;font-size:22px;line-height:1;padding:4px 6px;cursor:pointer";
    x.addEventListener("click", function () { el.remove(); try { localStorage.setItem("daff-install-dismissed", "1"); } catch (e) {} });
    el.appendChild(x);
    document.body.appendChild(el);
  }

  var appPage = document.body && document.body.hasAttribute("data-app-page");
  // Android and desktop Chrome/Edge: the browser hands us an install prompt.
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    window.daffInstallPrompt = e;
    window.dispatchEvent(new Event("daff-install-ready"));
    if (appPage) return;
    bar("Get Daff Online Radio FM as an app on this phone.", "Install", function (el) {
      el.remove(); e.prompt();
    });
  });

  // iPhone and iPad: no prompt exists, so show the two taps needed.
  var ua = navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && !(document.body && document.body.hasAttribute("data-app-page"))) {
    window.addEventListener("load", function () {
      setTimeout(function () { bar("Add this radio to your Home Screen: tap Share, then \"Add to Home Screen\".", "", null); }, 2500);
    });
  }
})();
