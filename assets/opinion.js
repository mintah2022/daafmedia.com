/* Opinion page: sends a listener's piece to the studio by WhatsApp or email.
   The studio's WhatsApp number and email are set in content/opinions.json under "inbox". */
(function () {
  var form = document.getElementById("opForm");
  var send = document.getElementById("opSend");
  var msg = document.getElementById("opMsg");
  var text = document.getElementById("opText");
  var count = document.getElementById("opCount");
  var SOCIALS = [["Instagram", "https://www.instagram.com/brahdaff"], ["Facebook", "https://www.facebook.com/brahdaff"], ["X", "https://x.com/Daff_BLOGGER1"]];
  text.addEventListener("input", function () { count.textContent = text.value.length + " of 3000 characters"; });

  function piece() {
    var v = function (id) { return document.getElementById(id).value.trim(); };
    var name = v("opName"), town = v("opTown"), title = v("opTitle"), body = v("opText");
    if (!name || !title || body.length < 40) {
      msg.textContent = !name ? "Please add your name." : !title ? "Please give your piece a title." : "Please write a little more, at least a few sentences.";
      return null;
    }
    msg.textContent = "";
    return { title: title, text: "OPINION FOR DAFF ONLINE RADIO FM\n\nTitle: " + title + "\nFrom: " + name + (town ? ", " + town : "") + "\n\n" + body };
  }
  function button(label, primary, onClick) {
    var b = document.createElement("button");
    b.type = "button"; b.textContent = label; b.className = primary ? "btn primary" : "btn";
    b.addEventListener("click", onClick); send.appendChild(b);
  }
  function setup(inbox) {
    var wa = (inbox.whatsapp || "").replace(/[^0-9]/g, "");
    var mail = (inbox.email || "").trim();
    send.textContent = "";
    if (wa) button("Send by WhatsApp", true, function () {
      var p = piece(); if (p) window.open("https://wa.me/" + wa + "?text=" + encodeURIComponent(p.text), "_blank", "noopener");
    });
    if (mail) button("Send by email", !wa, function () {
      var p = piece(); if (p) window.location.href = "mailto:" + mail + "?subject=" + encodeURIComponent("Opinion: " + p.title) + "&body=" + encodeURIComponent(p.text);
    });
    button("Copy my piece", !wa && !mail, function () {
      var p = piece(); if (!p) return;
      var done = function () { msg.textContent = (wa || mail) ? "Copied." : "Copied. Now paste it in a message to Bra Daff on one of the pages below."; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(p.text).then(done, function () { msg.textContent = "Could not copy. Select your text and copy it by hand."; });
      else { text.select(); document.execCommand("copy"); done(); }
    });
    if (!wa && !mail) {
      var row = document.createElement("p"); row.className = "send-social";
      row.appendChild(document.createTextNode("Send it to Bra Daff on "));
      SOCIALS.forEach(function (s, i) {
        var a = document.createElement("a"); a.href = s[1]; a.target = "_blank"; a.rel = "noopener"; a.textContent = s[0];
        row.appendChild(a); row.appendChild(document.createTextNode(i < SOCIALS.length - 2 ? ", " : i === SOCIALS.length - 2 ? " or " : "."));
      });
      send.appendChild(row);
    }
  }
  fetch("content/opinions.json", { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (d) { setup((d && d.inbox) || {}); })
    .catch(function () { setup({}); });
})();
