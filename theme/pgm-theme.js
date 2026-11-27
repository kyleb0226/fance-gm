// Pocket GM house look: tells the stylesheet which game this is and lifts the club's colour
// out of the game's own header so the top bar and the backdrop can wear it. Display only.
(function () {
  var root = document.documentElement;
  root.setAttribute("data-game", "__GAME__");
  // Club colours are mixed at about a third into a near-black header, so navy, maroon and forest
  // green barely showed. Dark ones are brightened to a floor, keeping the hue.
  var FLOOR = 90;                                     // perceived brightness, 0-255
  function bright(r, g, b) { return (r * 299 + g * 587 + b * 114) / 1000; }
  function lift(r, g, b) {
    if (bright(r, g, b) >= FLOOR) return [r, g, b];
    var k = Math.min(FLOOR / Math.max(1, bright(r, g, b)), 235 / Math.max(r, g, b, 1));  // scale up only as far as needed...
    r *= k; g *= k; b *= k;
    var lum = bright(r, g, b);
    if (lum < FLOOR - .5) { var w = (FLOOR - lum) / (255 - lum); r += (255 - r) * w; g += (255 - g) * w; b += (255 - b) * w; }  // ...then toward white
    return [r, g, b].map(Math.round);                 // (deep blues and reds are dim even at full strength)
  }
  function usable(c) {
    var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c || "");
    if (!m || (m[4] !== undefined && +m[4] < .5)) return null;
    var r = +m[1], g = +m[2], b = +m[3];
    if (bright(r, g, b) < 26 && Math.max(r, g, b) - Math.min(r, g, b) < 24) return null;   // black clubs have no hue to show: keep the accent
    return "rgb(" + lift(r, g, b).join(", ") + ")";
  }
  function find() {
    var el = document.querySelector("#root > div > .sticky.top-0 button span.rounded-sm")       // hockey: colour bar by the club name
      || document.querySelector("header svg [fill]:not([fill='none'])")                         // baseball: club crest
      || document.querySelector("header > .absolute")                                           // baseball: colour strip
      || document.querySelector("main .rounded-full[style*='background']");                     // soccer: club badge on the hub
    if (!el) return null;
    var cs = getComputedStyle(el);
    return usable(el.getAttribute && el.getAttribute("fill") && cs.fill) || usable(cs.backgroundColor) || usable(cs.fill);
  }
  var last = "";
  function tick() {
    var c = find();
    if (c && c !== last) { last = c; root.style.setProperty("--team", c); }
    else if (!c && !document.querySelector("header, #root > div > .sticky.top-0") && last) { last = ""; root.style.removeProperty("--team"); }
  }
  setInterval(tick, 1200); setTimeout(tick, 400);
})();
