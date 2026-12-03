/* Fills the News and Releases pages from the files in the content folder. */
(function () {
  var box = document.getElementById("list");
  var kind = box.dataset.kind;
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function niceDate(iso) {
    var d = new Date(iso + "T12:00:00Z");
    if (isNaN(d)) return iso;
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  }
  function safeLink(url) { return /^https?:\/\//i.test(url || "") ? url : ""; }
  function empty(title, text) {
    var e = el("div", "empty");
    e.append(el("strong", "", title), document.createTextNode(text));
    box.replaceChildren(e);
  }
  function story(item) {
    var a = el("article", "story");
    if (item.image) { var img = el("img"); img.src = item.image; img.alt = item.imageAlt || ""; img.loading = "lazy"; a.append(img); }
    var inner = el("div", "story-in");
    var t = el("time", "", niceDate(item.date)); t.dateTime = item.date;
    inner.append(t, el("h2", "", item.title));
    if (item.summary) inner.append(el("p", "summary", item.summary));
    (item.body || []).forEach(function (p) { inner.append(el("p", "", p)); });
    if (safeLink(item.sourceUrl)) {
      var s = el("p", "source", "Source: ");
      var link = el("a", "", item.sourceName || item.sourceUrl); link.href = item.sourceUrl; link.rel = "noopener";
      s.append(link); inner.append(s);
    }
    a.append(inner);
    return a;
  }
  function release(item) {
    var a = el("article", "rel");
    var cover = el("div", "cover");
    if (item.cover) { var img = el("img"); img.src = item.cover; img.alt = "Cover art for " + item.title; img.loading = "lazy"; cover.append(img); }
    else cover.append(el("span", "", (item.artist || "?").trim().charAt(0).toUpperCase()));
    var inner = el("div", "rel-in");
    var t = el("time", "", niceDate(item.date)); t.dateTime = item.date;
    inner.append(t, el("h2", "", item.title), el("div", "artist", item.artist));
    if (item.type) inner.append(el("span", "kind", item.type));
    if (safeLink(item.link)) { var l = el("a", "", "Listen"); l.href = item.link; l.rel = "noopener"; inner.append(l); }
    a.append(cover, inner);
    return a;
  }
  fetch("content/" + kind + ".json", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (items) {
      items = (items || []).slice().sort(function (x, y) { return String(y.date).localeCompare(String(x.date)); });
      if (!items.length) {
        if (kind === "news") empty("No stories yet", "Entertainment news from Daaf Media will appear here.");
        else empty("No releases listed yet", "New music from Ghana and across Africa will appear here.");
        return;
      }
      box.className = kind === "news" ? "stories" : "rels";
      box.replaceChildren.apply(box, items.map(kind === "news" ? story : release));
    })
    .catch(function () { empty("This page could not load", "Check your connection and refresh the page."); });
})();
