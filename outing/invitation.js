/* SolShield outing invitation: the pure part (no DOM), shared by the page and by the Node test.

   Contract: docs/superpowers/specs/2026-12-28-solshield-2.1-design.md in the iOS repo ("Contract: invitation
   parameters"), golden vectors in docs/product/2.1/invitation-vectors.json. Swift, Kotlin and this file must agree.

   The fragment is hostile input. Nothing here builds markup: parse() returns plain values that the page inserts as text
   only, and appQuery() decides which characters may reach an app link. In the page this is `SolShieldInvitation`; in
   Node, require() it. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SolShieldInvitation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var KINDS = ["walk", "workout", "dayOut"];
  var ITEMS = ["sunscreen", "water", "shade"];
  var LANGUAGES = ["en", "pt", "es", "fr", "it", "de"];
  var MAX_DISTANCE = 400 * 86400; // seconds: a start further from now than this is not an invitation
  var MAX_PLACE = 60;
  var MAX_LENGTH = 2000; // a real link is under 400 characters
  var PLAY_URL = "https://play.google.com/store/apps/details?id=com.solshield.app";
  var APP_STORE_URL = "https://apps.apple.com/app/id6757956272";

  // C0, DEL and C1 controls, line and paragraph separators, and the invisible marks that can reorder text around them.
  var CONTROLS = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

  function decode(value) {
    // decodeURIComponent, not URLSearchParams: in this contract "+" is a plus sign, never a space.
    try { return decodeURIComponent(value); } catch (e) { return null; }
  }

  function integer(value) {
    return typeof value === "string" && /^[0-9]{1,12}$/.test(value) ? Number(value) : null;
  }

  function knownZone(zone) {
    // A name must start with a letter: some engines also accept offsets such as "+05:00", which are not IANA zones.
    if (!zone || !/^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+)*$/.test(zone)) return false;
    try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; } catch (e) { return false; }
  }

  function cleanPlace(value) {
    if (value == null) return null;
    var text = value.replace(CONTROLS, "").trim();
    text = Array.from(text).slice(0, MAX_PLACE).join("").trim();
    return text || null;
  }

  function codes(value) {
    var seen = [];
    (value || "").split("-").forEach(function (code) {
      if (ITEMS.indexOf(code) >= 0 && seen.indexOf(code) < 0) seen.push(code);
    });
    return seen;
  }

  /** The outing in a fragment or query ("#" or "?" in front is fine), or null when it is not a valid invitation. */
  function parse(fragment, now) {
    var raw = String(fragment == null ? "" : fragment).replace(/^[#?]/, "");
    if (!raw || raw.length > MAX_LENGTH) return null;

    var values = Object.create(null);
    raw.split("&").forEach(function (pair) {
      var at = pair.indexOf("=");
      if (at < 1) return;
      var key = pair.slice(0, at);
      if (key in values) return; // the first one counts
      var value = decode(pair.slice(at + 1));
      if (value !== null) values[key] = value;
    });

    if (values.v !== "1" || KINDS.indexOf(values.k) < 0) return null;
    var start = integer(values.s);
    if (start === null || Math.abs(start - now) > MAX_DISTANCE) return null;
    if (!/^[123]$/.test(values.h || "")) return null;
    if (!knownZone(values.z)) return null;

    var checked = integer(values.c);
    var peak = integer(values.u);
    // A forecast reaches a week ahead: it was checked at most ten days before the outing, and not in the future.
    if (peak === null || peak > 20 || checked === null || checked < start - 10 * 86400 || checked > now + 3600) {
      peak = checked = null;
    }
    var bring = codes(values.b);

    return {
      kind: values.k,
      start: start,
      hours: Number(values.h),
      zone: values.z,
      place: cleanPlace(values.p),
      peak: peak,
      checked: checked,
      source: values.w === "a" || values.w === "g" ? values.w : null,
      bring: bring,
      need: codes(values.n).filter(function (code) { return bring.indexOf(code) < 0; }),
      language: LANGUAGES.indexOf(values.l) >= 0 ? values.l : "en"
    };
  }

  function encode(value) {
    // Everything but unreserved characters and "/" is escaped; encodeURIComponent leaves !'()* alone.
    return encodeURIComponent(value)
      .replace(/[!'()*]/g, function (c) { return "%" + c.charCodeAt(0).toString(16).toUpperCase(); })
      .replace(/%2F/g, "/");
  }

  /** The canonical query for an outing, keys in the order of the contract. */
  function serialize(outing) {
    var pairs = [["v", "1"], ["k", outing.kind], ["s", outing.start], ["h", outing.hours], ["z", outing.zone]];
    if (outing.place) pairs.push(["p", outing.place]);
    if (outing.peak !== null) pairs.push(["u", outing.peak]);
    if (outing.checked !== null) pairs.push(["c", outing.checked]);
    if (outing.source) pairs.push(["w", outing.source]);
    if (outing.bring.length) pairs.push(["b", outing.bring.join("-")]);
    if (outing.need.length) pairs.push(["n", outing.need.join("-")]);
    pairs.push(["l", outing.language]);
    return pairs.map(function (p) { return p[0] + "=" + encode(String(p[1])); }).join("&");
  }

  /** What an app link carries: the received parameters byte for byte. If they hold a character that has no business in
      a query (a second "#", ";", a quote, a stray "%"), the validated outing is written out again instead, so nothing
      can break out of the link. */
  function appQuery(fragment, outing) {
    var raw = String(fragment).replace(/^[#?]/, "");
    return /^(?:[A-Za-z0-9\-._~\/&=+:,!*'()@$]|%[0-9A-Fa-f]{2})+$/.test(raw) ? raw : serialize(outing);
  }

  function iosLink(query) { return "solshield://outing?" + query; }

  function androidLink(query) {
    return "intent://outing?" + query + "#Intent;scheme=solshield;package=com.solshield.app;S.browser_fallback_url=" +
      encodeURIComponent(PLAY_URL) + ";end";
  }

  /** WHO band of a UV index. */
  function level(uv) {
    return uv < 3 ? "low" : uv < 6 ? "moderate" : uv < 8 ? "high" : uv < 11 ? "veryHigh" : "extreme";
  }

  /** Puts the values in the %@ places, in order. The values are never read as patterns. */
  function fill(template) {
    var values = Array.prototype.slice.call(arguments, 1), i = 0;
    return template.replace(/%@/g, function () { return String(values[i++]); });
  }

  // ---------------------------------------------------------------- calendar (RFC 5545)

  function calendarTime(seconds) {
    return new Date(seconds * 1000).toISOString().replace(/[-:]/g, "").replace(/\.[0-9]{3}/, "");
  }

  function escapeText(text) {
    return String(text).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
  }

  function bytes(character) {
    var code = character.codePointAt(0);
    return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }

  /** At most 75 bytes a line, never inside a character or an escape; a continued line starts with one space. */
  function fold(line) {
    var out = "", size = 0;
    (line.match(/\\[\s\S]|[\s\S]/gu) || []).forEach(function (piece) {
      var width = Array.from(piece).reduce(function (sum, character) { return sum + bytes(character); }, 0);
      if (size + width > 75) { out += "\r\n "; size = 1; }
      out += piece;
      size += width;
    });
    return out;
  }

  function checksum(text) { // FNV-1a: the same link always makes the same event, so adding it twice is one event
    var hash = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return ("0000000" + hash.toString(16)).slice(-8);
  }

  /** An .ics file. event: {start, hours, title, place, notes, url, id}; `now` is the time stamp. */
  function calendar(event, now) {
    var lines = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SolShield//Outing invitation//EN", "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH", "BEGIN:VEVENT",
      "UID:outing-" + event.start + "-" + checksum(event.id) + "@solshield",
      "DTSTAMP:" + calendarTime(now),
      "DTSTART:" + calendarTime(event.start),
      "DTEND:" + calendarTime(event.start + event.hours * 3600),
      "SUMMARY:" + escapeText(event.title)
    ];
    if (event.place) lines.push("LOCATION:" + escapeText(event.place));
    if (event.notes) lines.push("DESCRIPTION:" + escapeText(event.notes));
    if (event.url) lines.push("URL:" + event.url);
    lines.push("END:VEVENT", "END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  return {
    LANGUAGES: LANGUAGES, PLAY_URL: PLAY_URL, APP_STORE_URL: APP_STORE_URL,
    parse: parse, serialize: serialize, appQuery: appQuery, iosLink: iosLink, androidLink: androidLink,
    level: level, fill: fill, calendar: calendar
  };
});
