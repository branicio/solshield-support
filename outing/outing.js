/* SolShield outing invitation: the page. Reads the plan from the fragment and shows it; sends it nowhere.

   Values from the fragment reach the document through textContent only. No innerHTML, no request, no storage of the
   plan. The one thing kept is a language the reader picks here, under the key site.js already uses. */
(function () {
  "use strict";

  var I = window.SolShieldInvitation, WORDS = window.SolShieldOutingWords;
  var root = document.documentElement;
  var LOCALES = { en: "en-US", pt: "pt-BR", es: "es-ES", fr: "fr-FR", it: "it-IT", de: "de-DE" };
  var SITE_FRAGMENT = { en: "", pt: "#portugues", es: "#espanol", fr: "#francais", it: "#italiano", de: "#deutsch" };
  var BADGES = {
    en: ["app-store-en-us.svg", "Download on the App Store", "google-play-en-us.png"],
    pt: ["app-store-pt-br.svg", "Baixar na App Store", "google-play-pt-br.png"],
    es: ["app-store-es-es.svg", "Consíguelo en el App Store", "google-play-es.png"],
    fr: ["app-store-fr-fr.svg", "Télécharger dans l’App Store", "google-play-fr.png"],
    it: ["app-store-it-it.svg", "Scarica su App Store", "google-play-it.png"],
    de: ["app-store-de-de.svg", "Laden im App Store", "google-play-de.png"]
  };
  var KIND = { walk: "outingWalk", workout: "outingWorkout", dayOut: "outingDayOut" };
  var LENGTH = { 1: "outingOneHour", 2: "outingTwoHours", 3: "outingThreeHours" };
  var ITEM = { sunscreen: "sunscreen", water: "outingWater", shade: "outingShade", hat: "outingHat", glasses: "outingGlasses" };
  var LEVEL = { low: "uvLow", moderate: "uvModerate", high: "uvHigh", veryHigh: "uvVeryHigh", extreme: "uvExtreme" };
  var OWN = ["hat", "glasses"];
  var SOURCE = { a: "Apple Weather", g: "Google Weather" };
  var STORE_KEY = "solshield.lang";

  var picked = null;   // the language chosen in the switcher, now or on an earlier visit
  var shown = "";      // what is on screen, so that coming back to the page redraws only when something changed

  function $(id) { return document.getElementById(id); }
  function all(selector) { return Array.prototype.slice.call(document.querySelectorAll(selector)); }
  function isLanguage(value) { return I.LANGUAGES.indexOf(value) >= 0; }
  function nowSeconds() { return Date.now() / 1000; }

  // ---------------------------------------------------------------- language

  function browserLanguages() {
    return (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""])
      .map(String);
  }

  function readChoice() {
    try { var v = localStorage.getItem(STORE_KEY); return isLanguage(v) ? v : null; } catch (e) { return null; }
  }

  function chooseLanguage(fragment, outing) {
    if (picked) return picked;
    var own = browserLanguages().map(function (tag) { return tag.slice(0, 2).toLowerCase(); }).filter(isLanguage)[0];
    if (own) return own;
    if (outing) return outing.language;
    var sender = /&l=(en|pt|es|fr|it|de)$/.exec(fragment); // a link from a newer version still names its language
    return sender ? sender[1] : "en";
  }

  /** The reader's own regional format when it is the language on screen (en-GB, de-AT), else the site's. */
  function localeFor(language) {
    var tag = browserLanguages().filter(function (t) {
      return new RegExp("^" + language + "-", "i").test(t);
    })[0];
    try { return tag && Intl.DateTimeFormat.supportedLocalesOf(tag).length ? tag : LOCALES[language]; }
    catch (e) { return LOCALES[language]; }
  }

  // ---------------------------------------------------------------- dates and times

  function formatter(locale) {
    function make(options, zone) { return new Intl.DateTimeFormat(locale, Object.assign({ timeZone: zone }, options)); }
    // On a 24-hour clock single times and ranges disagree about "1:00" and "01:00"; two digits settle it.
    var hour = make({ hour: "numeric" }).resolvedOptions().hour12 ? "numeric" : "2-digit";
    // Some formats use thin spaces that the font does not have.
    function tidy(text) { return text.replace(/\u2009/g, " ").replace(/\u202F/g, "\u00A0"); }
    function capital(text) { return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1); }
    function dayIn(date, zone) {
      return new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone }).format(date);
    }
    return {
      dayIn: dayIn,
      capital: capital,
      date: function (date, zone) {
        var options = { weekday: "long", day: "numeric", month: "long" };
        if (dayIn(date, zone).slice(-4) !== dayIn(new Date(), zone).slice(-4)) options.year = "numeric";
        return capital(tidy(make(options, zone).format(date)));
      },
      shortDate: function (date, zone) {
        return tidy(make({ weekday: "short", day: "numeric", month: "short" }, zone).format(date));
      },
      moment: function (date, zone) {
        return tidy(make({ day: "numeric", month: "short", hour: hour, minute: "2-digit" }, zone).format(date));
      },
      range: function (start, end, zone) {
        var time = make({ hour: hour, minute: "2-digit" }, zone);
        // Across midnight formatRange would add two numeric dates; the start date is already on the page.
        if (time.formatRange && dayIn(start, zone) === dayIn(end, zone)) return tidy(time.formatRange(start, end));
        return tidy(time.format(start) + " – " + time.format(end));
      },
      zoneName: function (date, zone) {
        var name = make({ hour: "numeric", timeZoneName: "short" }, zone).formatToParts(date)
          .filter(function (part) { return part.type === "timeZoneName"; }).map(function (part) { return part.value; })[0] || "";
        var offset = /([+\-\u2212])\s?([0-9]{1,2}(?::[0-9]{2})?)/.exec(name); // "GMT-8", "UTC−8" and "-8 GMT" are one thing
        if (!offset) return name;
        return /^0+(:00)?$/.test(offset[2]) ? "GMT" : "GMT" + (offset[1] === "+" ? "+" : "\u2212") + offset[2];
      }
    };
  }

  function readerZone() {
    try {
      var zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      new Intl.DateTimeFormat("en", { timeZone: zone });
      return zone || null;
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- drawing

  function icon(name) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    var use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    use.setAttribute("href", "#i-" + name);
    svg.appendChild(use);
    return svg;
  }

  function fillList(id, items, word, onReply) {
    var list = $(id);
    list.textContent = "";
    items.forEach(function (item) {
      var row = document.createElement("li"), name = document.createElement("span");
      name.className = "name";
      name.textContent = word(ITEM[item]);
      row.appendChild(icon(item));
      row.appendChild(name);
      if (onReply) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "reply";
        button.textContent = word("inviteReply");
        button.setAttribute("aria-label", word("inviteReply") + ": " + name.textContent);
        button.setAttribute("aria-describedby", "reply-hint");
        button.addEventListener("click", function () { onReply(I.fill(word("sendBringing"), name.textContent)); });
        row.appendChild(button);
      } else if (id === "bring") {
        row.appendChild(icon("check"));
      }
      list.appendChild(row);
    });
  }

  /** Says what happened under the list, with the reply itself, so it can also be copied by hand. */
  function announce(message, reply) {
    var status = $("status");
    status.textContent = "";
    setTimeout(function () { // a new node after a pause is read out again, even for the same words
      [message, reply].forEach(function (text, i) {
        if (!text) return;
        var p = document.createElement("p");
        p.className = i ? "bubble" : "small";
        p.textContent = text;
        status.appendChild(p);
      });
    }, 60);
  }

  function sendReply(text, word) {
    function copy() {
      var done = navigator.clipboard && navigator.clipboard.writeText
        ? navigator.clipboard.writeText(text) : Promise.reject(new Error("no clipboard"));
      return done.then(function () { announce(word("pageCopied"), text); }, function () { announce("", text); });
    }
    if (!navigator.share) return copy();
    return navigator.share({ text: text }).then(function () { announce(""); }, function (error) {
      if (!error || error.name !== "AbortError") return copy(); // closing the share sheet is not a failure
    });
  }

  function addToCalendar(outing, title, notes, url, query) {
    var file = I.calendar({
      start: outing.start, hours: outing.hours, title: title, place: outing.place, notes: notes, url: url, id: query
    }, nowSeconds());
    var link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([file], { type: "text/calendar;charset=utf-8" }));
    link.download = "SolShield.ics";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 60000);
  }

  function platform() {
    var agent = navigator.userAgent;
    if (/Android/i.test(agent)) return "android";
    // iPadOS calls itself a Mac; only the touch screen gives it away.
    if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return "ios";
    return "desktop";
  }

  function drawLanguage(language, word) {
    root.lang = LOCALES[language];
    $("language").value = language;
    $("language").hidden = false;
    all("[data-word]").forEach(function (el) { el.textContent = word(el.dataset.word); });
    all("[data-i18n-en]").forEach(function (el) { el.textContent = el.getAttribute("data-i18n-" + language); });
    all("[data-page]").forEach(function (a) {
      a.setAttribute("href", a.getAttribute("href").split("#")[0] + SITE_FRAGMENT[language]);
    });
    var apple = $("app-store").firstElementChild, google = $("google-play").firstElementChild, badge = BADGES[language];
    apple.src = "../badges/" + badge[0];
    apple.alt = badge[1];
    google.src = "../badges/" + badge[2];
  }

  function drawPlan(fragment, outing, ended, language, word) {
    var format = formatter(localeFor(language)), colon = language === "fr" ? "\u00A0: " : ": ";
    var start = new Date(outing.start * 1000), end = new Date((outing.start + outing.hours * 3600) * 1000);

    $("activity").textContent = word(KIND[outing.kind]);
    $("length").textContent = word(LENGTH[outing.hours]);
    $("when").setAttribute("datetime", start.toISOString());
    $("date").textContent = format.date(start, outing.zone);
    $("time").textContent = format.range(start, end, outing.zone);
    $("place").textContent = outing.place || "";

    var here = readerZone(), yours = "";
    if (here) {
      var sameDay = format.dayIn(start, here) === format.dayIn(start, outing.zone);
      var range = format.range(start, end, here);
      if (!sameDay || range !== $("time").textContent) {
        yours = format.capital(I.fill(word("pageYourTime"), (sameDay ? "" : format.shortDate(start, here) + ", ") + range));
      }
    }
    $("yours").textContent = yours;
    $("yours-line").hidden = !yours || ended;
    $("zone").textContent = yours ? format.zoneName(start, outing.zone) : ""; // which clock the large time is on
    $("place-line").hidden = !outing.place && !yours;

    var notes = [], known = outing.peak !== null;
    $("forecast").hidden = !known;
    if (known) {
      var level = I.level(outing.peak), checked = format.moment(new Date(outing.checked * 1000), outing.zone);
      root.dataset.level = level;
      $("peak").textContent = outing.peak;
      $("level").textContent = word(LEVEL[level]);
      $("checked").textContent = I.fill(word("inviteChecked"), checked);
      $("source").textContent = outing.source ? I.fill(word("pageSource"), SOURCE[outing.source]) : "";
      notes.push(I.fill(word("sendPeak"), outing.peak, word(LEVEL[level]), checked));
    }

    function names(items) { return items.map(function (item) { return word(ITEM[item]); }).join(", "); }
    $("bring-group").hidden = !outing.bring.length;
    $("need-group").hidden = !outing.need.length;
    $("reply-hint").hidden = ended;
    fillList("bring", outing.bring, word);
    fillList("need", outing.need, word, ended ? null : function (text) { sendReply(text, word); });
    fillList("own", OWN, word);
    if (outing.bring.length) notes.push(word("inviteBringing") + colon + names(outing.bring));
    if (outing.need.length) notes.push(word("inviteNeeded") + colon + names(outing.need));
    notes.push(word("inviteOwn") + colon + names(OWN), word("inviteCopy"), word("pageEstimate"));

    var query = I.appQuery(fragment, outing), url = location.origin + location.pathname + "#" + query;
    $("calendar").onclick = function () {
      addToCalendar(outing, word(KIND[outing.kind]), notes.concat(url).join("\n"), url, query);
    };
    var device = platform(), open = $("open");
    root.dataset.device = device;
    open.hidden = device === "desktop";
    if (device === "ios") open.setAttribute("href", I.iosLink(query));
    if (device === "android") open.setAttribute("href", I.androidLink(query));
  }

  function draw() {
    var fragment = location.hash, now = nowSeconds();
    var outing = I.parse(fragment, now);
    var state = !outing ? "bad" : now >= outing.start + outing.hours * 3600 ? "ended" : "open";
    var language = chooseLanguage(fragment, outing);
    var word = function (key) { return WORDS[key][language]; };

    shown = state + " " + fragment;
    delete root.dataset.level;
    drawLanguage(language, word);
    $("status").textContent = "";
    $("title").textContent = word(state === "bad" ? "inviteBad" : state === "ended" ? "invitePast" : "inviteTitle");
    $("hint").textContent = state === "bad" ? word("inviteBadHint") : "";
    $("hint").hidden = state !== "bad";
    document.title = $("title").textContent.replace(/\.$/, "") + " · SolShield";
    if (outing) drawPlan(fragment, outing, state === "ended", language, word);

    $("headline").hidden = false;
    $("plan").hidden = $("group").hidden = $("notes").hidden = !outing;
    $("actions").hidden = state !== "open";
    root.dataset.state = state;
    $("fallback").hidden = true;
  }

  function show() {
    try { draw(); } catch (error) {
      root.dataset.state = "failed"; // outing.css then shows the fallback text and nothing half drawn
      $("fallback").hidden = false;
      console.error("SolShield invitation:", error);
    }
  }

  picked = readChoice();
  $("language").addEventListener("change", function (event) {
    picked = event.target.value;
    try { localStorage.setItem(STORE_KEY, picked); } catch (e) { /* no memory, no harm */ }
    show();
  });
  window.addEventListener("hashchange", show);
  // A page left open in a tab may come back after the outing has ended.
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) return;
    var outing = I.parse(location.hash, nowSeconds());
    var state = !outing ? "bad" : nowSeconds() >= outing.start + outing.hours * 3600 ? "ended" : "open";
    if (state + " " + location.hash !== shown) show();
  });
  show();
})();
