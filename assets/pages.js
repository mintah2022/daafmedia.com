/* Fills the News and Releases pages from the files in the content folder.
   Those files are refreshed every 2 hours by scripts/update_content.py. */
(function () {
  var box = document.getElementById("list");
  var note = document.getElementById("updated");
  var kind = box.dataset.kind;
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function when(iso) {
    var d = new Date(String(iso).length <= 10 ? iso + "T12:00:00Z" : iso);
    if (isNaN(d)) return String(iso || "");
    var mins = Math.round((Date.now() - d.getTime()) / 60000);
    if (String(iso).length > 10 && mins >= 0 && mins < 60) return mins <= 1 ? "Just now" : mins + " minutes ago";
    if (String(iso).length > 10 && mins >= 60 && mins < 1440) { var h = Math.round(mins / 60); return h === 1 ? "1 hour ago" : h + " hours ago"; }
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  }
  function safeLink(url) { return /^https?:\/\//i.test(url || "") ? url : ""; }
  function outLink(text, url, cls) {
    var a = el("a", cls || "", text); a.href = url; a.target = "_blank"; a.rel = "noopener"; return a;
  }
  function empty(title, text) {
    var e = el("div", "empty");
    e.append(el("strong", "", title), document.createTextNode(text));
    box.className = "";
    box.replaceChildren(e);
  }
  function story(item) {
    var a = el("article", "story");
    var inner = el("div", "story-in");
    var meta = el("div", "meta");
    var t = el("time", "", when(item.date)); t.dateTime = item.date;
    meta.append(t);
    if (item.sourceName) meta.append(el("span", "src", item.sourceName));
    inner.append(meta);
    var h = el("h2");
    if (safeLink(item.sourceUrl)) h.append(outLink(item.title, item.sourceUrl));
    else h.textContent = item.title;
    inner.append(h);
    if (item.summary) inner.append(el("p", "summary", item.summary));
    (item.body || []).forEach(function (p) { inner.append(el("p", "", p)); });
    if (safeLink(item.sourceUrl)) inner.append(outLink("Read the full story at " + (item.sourceName || "the source"), item.sourceUrl, "more"));
    a.append(inner);
    return a;
  }
  function opinion(item) {
    var a = el("article", "story op");
    var inner = el("div", "story-in");
    var meta = el("div", "meta");
    var t = el("time", "", when(item.date)); t.dateTime = item.date;
    meta.append(t);
    inner.append(meta, el("h2", "", item.title));
    var by = (item.author || "Daff Online Radio FM") + (item.town ? ", " + item.town : "");
    inner.append(el("p", "byline", "By " + by));
    (item.body || []).forEach(function (p) { inner.append(el("p", "", p)); });
    a.append(inner);
    return a;
  }
  function release(item) {
    var a = el("article", "rel");
    var cover = el(safeLink(item.link) ? "a" : "div", "cover");
    if (safeLink(item.link)) { cover.href = item.link; cover.target = "_blank"; cover.rel = "noopener"; cover.setAttribute("aria-label", "Watch " + item.title + " on YouTube"); }
    if (safeLink(item.cover)) { var img = el("img"); img.src = item.cover; img.alt = ""; img.loading = "lazy"; cover.append(img); }
    else cover.append(el("span", "", (item.artist || "?").trim().charAt(0).toUpperCase()));
    var inner = el("div", "rel-in");
    var t = el("time", "", when(item.date)); t.dateTime = item.date;
    inner.append(t, el("h2", "", item.title), el("div", "artist", item.artist));
    if (item.type) inner.append(el("span", "kind", item.type));
    var links = el("div", "links");
    if (safeLink(item.link)) links.append(outLink("Watch on YouTube", item.link));
    if (safeLink(item.channelUrl)) links.append(outLink(item.artist + " channel", item.channelUrl));
    if (links.childNodes.length) inner.append(links);
    a.append(cover, inner);
    return a;
  }
  fetch("content/" + kind + ".json", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      var items = Array.isArray(data) ? data : (data.items || []);
      items = items.slice().sort(function (x, y) { return String(y.date).localeCompare(String(x.date)); });
      if (note && data.updated) note.textContent = "Updated " + when(data.updated).replace(/^./, function (c) { return c.toLowerCase(); }) + ". Refreshes every 2 hours.";
      if (!items.length) {
        if (kind === "opinions") empty("The first pieces are on the way", "Opinion pieces from the station and from listeners will appear here. Yours could be the first.");
        else if (kind === "news") empty("No stories yet", "Entertainment news will appear here.");
        else empty("No releases listed yet", "New music from Ghanaian artists will appear here.");
        return;
      }
      box.className = kind === "rels" || kind === "releases" ? "rels" : "stories";
      box.replaceChildren.apply(box, items.map(kind === "news" ? story : kind === "opinions" ? opinion : release));
    })
    .catch(function () { empty("This page could not load", "Check your connection and refresh the page."); });
})();
