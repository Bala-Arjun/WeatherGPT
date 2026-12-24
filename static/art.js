const glyphs = {
  map: "M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3ZM9 3v15m6-12v15",
  moon: "M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z",
  speak: "M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14",
  stop: "M5 5h14v14H5z",
  swap: "M3 7h17l-4-4m5 14H4l4 4",
  spark: "M10 3Q11 12 20 13Q11 14 10 23Q9 14 1 13Q9 12 10 3ZM19 1v6m-3-3h6",
  chart: "M3 3v18h18M7 16l5-6 4 3 5-7",
  bell: "M5 10a7 7 0 0 1 14 0c0 6 3 6 3 8H2c0-2 3-2 3-8M10 21q2 2 4 0",
  down: "M6 9l6 6 6-6",
  globe:
    "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20",
  history: "M3 11a9 9 0 1 1 2 7M3 4v7h6M12 7v6l3 2",
  plus: "M5 12h14M12 5v14",
  x: "M6 6l12 12M6 18L18 6",
  up: "M12 20V4m-7 7 7-7 7 7",
  mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v4",
  pin: "M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  drop: "M12 2C8 8 5 11 5 15a7 7 0 0 0 14 0c0-4-3-7-7-13Z",
  wind: "M2 8h10a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M4 16h9a3 3 0 1 1-3 3",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  rain: "M5 15a5 5 0 0 1 1-10 7 7 0 0 1 13 3 4 4 0 0 1 0 8M10 14l-2 5m7-5-3 8m6-4-1 3",
  calendar: "M3 5h18v16H3ZM3 10h18M8 3v4m8-4v4M8 14h1m4 0h2m-7 3h1",
  sunset:
    "M2 17h20M5 21h14M7 17a5 5 0 0 1 10 0M12 2v7m-3-3 3 3 3-3M3 10l2 2m14 0 2-2",
  arrow: "M5 19 19 5M7 5h12v12",
  gps: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v4m0 14v4M1 12h4m14 0h4M10 12h4",
  refresh: "M20 10a8 8 0 1 0 0 6M20 4v6h-6",
};
function icon(k) {
  return (
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    glyphs[k] +
    '"/></svg>'
  );
}
document
  .querySelectorAll("[data-i]")
  .forEach((i) => (i.outerHTML = icon(i.dataset.i)));
document.body.insertAdjacentHTML(
  "afterbegin",
  `<svg style="position:absolute;width:0;height:0" aria-hidden="true"><defs>
<radialGradient id="gold" cx=".32" cy=".2" r=".82"><stop stop-color="#fff797"/><stop offset=".47" stop-color="#ffda46"/><stop offset=".84" stop-color="#ffb521"/><stop offset="1" stop-color="#ff9315"/></radialGradient>
<linearGradient id="ray" x2=".3" y2="1"><stop stop-color="#ffe377"/><stop offset="1" stop-color="#ffae0a"/></linearGradient>
<linearGradient id="snow" x2=".25" y2="1"><stop stop-color="#fff"/><stop offset=".47" stop-color="#fbfdff"/><stop offset=".83" stop-color="#dfedff"/><stop offset="1" stop-color="#adccf6"/></linearGradient>
<radialGradient id="puff" cx=".34" cy=".1" r=".88"><stop stop-color="white"/><stop offset=".45" stop-color="#fcfeff"/><stop offset="1" stop-color="#dae9ff" stop-opacity="0"/></radialGradient>
<g id="sol">${Array.from({ length: 10 }, (_, i) => '<path transform="rotate(' + 36 * i + ')" d="M0 -37V-46" stroke="#ffc133" stroke-width="7" stroke-linecap="round"/>').join("")}<circle r="30" fill="url(#gold)"/></g>
<g id="cumulus"><path fill="url(#snow)" d="M29 77a23 23 0 1 1 0-46 32 32 0 0 1 61 8 19 19 0 1 1 4 38Z"/><circle cx="59" cy="43" r="31" fill="url(#puff)"/><circle cx="29" cy="54" r="23" fill="url(#puff)"/><circle cx="94" cy="58" r="19" fill="url(#puff)"/></g>
<path id="shine" d="M0 -13 Q1 -2 11 0 Q1 2 0 13 Q-1 2-11 0 Q-1 -2 0 -13" fill="#388aff"/>
</defs></svg>`,
);
function art(code, day = 1, hero = false) {
  const rain = code >= 51,
    storm = code >= 95,
    snow = (code >= 71 && code < 80) || (code >= 85 && code <= 86);
  const clear = code === 0;
  let out = "";
  if (code < 3 || hero) {
    out +=
      '<g transform="translate(' +
      (clear ? "75 58" : "56 47") +
      ") scale(" +
      (clear ? 1.1 : 0.92) +
      ')">' +
      (day
        ? '<use href="#sol"/>'
        : '<path fill="#ffe598" d="M12-38A40 40 0 1 0 40 16Q-6 16 12-38"/>') +
      "</g>";
  }
  if (!clear) {
    if (code >= 3)
      out +=
        '<use href="#cumulus" transform="translate(8 2) scale(.9)" style="filter:brightness(.87)"/>';
    out +=
      '<use href="#cumulus" transform="translate(' +
      (code < 3 ? "27 29" : "19 " + (rain ? "7" : "21")) +
      ')"/>';
  }
  if (rain)
    out += storm
      ? '<path fill="#ffb325" d="M73 70h21L78 88h12l-29 28 7-21H57Z"/>'
      : snow
        ? '<path stroke="#89c8ff" stroke-width="11" stroke-linecap="round" d="M51 96h1m22 10h1m21-10h1"/>'
        : '<path stroke="#47a5fc" stroke-width="9" stroke-linecap="round" d="M52 92l-6 13m32-10-6 15m31-18-6 13"/>';
  if (hero)
    out +=
      '<use href="#shine" transform="translate(117 28)"/><use href="#shine" transform="translate(135 42) scale(.52)"/><use href="#shine" transform="translate(13 90) scale(.67)"/>';
  return (
    '<svg class="art" aria-hidden="true" viewBox="0 0 150 118">' +
    out +
    "</svg>"
  );
}
