const cities = [
  home,
  { name: "Chennai", lat: 13.0878, lon: 80.2785 },
  { name: "Mumbai", lat: 19.076, lon: 72.878 },
  { name: "Delhi", lat: 28.65, lon: 77.23 },
  { name: "Bengaluru", lat: 12.9716, lon: 77.5946 },
  { name: "Vijayawada", lat: 16.506, lon: 80.648 },
  { name: "Pune", lat: 18.52, lon: 73.86 },
  { name: "Nagpur", lat: 21.15, lon: 79.09 },
  { name: "Kolkata", lat: 22.57, lon: 88.36 },
  { name: "Kochi", lat: 9.93, lon: 76.27 },
];
let exploreMode = "map",
  insightMode = "climate",
  leaf,
  airKey,
  airData,
  airPromise,
  airFetched;
let mapLayer = "temperature",
  compared = [cities[1], cities[2]],
  comparisonDay = 0;
let routeStart,
  routeEnd = cities[5],
  departure = 0,
  modelCity,
  modelIndex = 0;
const lastRequests = new Map();
const coordsList = (points) => ({
  latitude: points.map((p) => p.lat.toFixed(4)).join(","),
  longitude: points.map((p) => p.lon.toFixed(4)).join(","),
});
const samePlace = (a, b) =>
  Math.abs(a.lat - b.lat) < 0.025 && Math.abs(a.lon - b.lon) < 0.025;
const many = (data) => (Array.isArray(data) ? data : [data]);
async function remote(url, ttl = 600000) {
  const hit = lastRequests.get(url);
  if (hit && hit.until > Date.now()) return hit.data;
  const response = await fetch(url, { signal: AbortSignal.timeout(16000) });
  if (!response.ok) throw Error("Data unavailable");
  const data = await response.json();
  if (lastRequests.size > 30)
    lastRequests.delete(lastRequests.keys().next().value);
  lastRequests.set(url, { data, until: Date.now() + ttl });
  return data;
}
function forecastBatch(points, params) {
  return remote(
    "https://api.open-meteo.com/v1/forecast?" +
      new URLSearchParams({ ...coordsList(points), ...params }),
  ).then(many);
}
function airFor(points) {
  return remote(
    "https://air-quality-api.open-meteo.com/v1/air-quality?" +
      new URLSearchParams({
        ...coordsList(points),
        timezone: "auto",
        current: "us_aqi,pm10,pm2_5",
        hourly: "us_aqi",
        forecast_days: 2,
      }),
  ).then(many);
}
function updateSky(c) {
  const sky = forecastTools.sky(c.weather_code, c.is_day);
  document.body.dataset.day = c.is_day;
  if (document.body.dataset.sky === sky) return;
  document.body.dataset.sky = sky;
  $("atmosphere").innerHTML = Array.from(
    { length: 32 },
    (_, i) =>
      '<b style="left:' +
      i * 3.2 +
      "%;animation-delay:-" +
      ((i * 13) % 37) / 6 +
      "s;top:" +
      ((i * 37) % 97) +
      '%"></b>',
  ).join("");
}
function theme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const b = $("theme");
  b.innerHTML = icon(dark ? "sun" : "moon");
  b.setAttribute("aria-pressed", String(dark));
  b.title = dark ? "Light mode" : "Dark mode";
  document.querySelector('meta[name="theme-color"]').content = dark
    ? "#0f1e36"
    : "#e7f4ff";
}
theme(
  localStorage.theme
    ? localStorage.theme === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches,
);
$("theme").onclick = () => {
  const dark = document.documentElement.dataset.theme !== "dark";
  localStorage.theme = dark ? "dark" : "light";
  theme(dark);
};
function refreshAir(p) {
  const key = coord(p);
  if (key === airKey && Date.now() - airFetched < 600000) return airPromise;
  airKey = key;
  airFetched = Date.now();
  airData = null;
  $("aqi").textContent = "AQI …";
  airPromise = airFor([p])
    .then(([data]) => {
      if (key !== airKey) return;
      const band = forecastTools.airBand(data.current.us_aqi);
      if (!band) throw Error();
      airData = data;
      $("aqi").innerHTML =
        '<i style="background:' +
        band.color +
        '"></i>AQI ' +
        data.current.us_aqi;
      $("aqi").title = "US AQI · " + band.label;
    })
    .catch(() => {
      if (key === airKey) {
        $("aqi").textContent = "AQI —";
        airFetched = 0;
      }
    });
  return airPromise;
}
$("aqi").onclick = () => {
  exploreMode = "air";
  showTab("explore");
};
function choose(ids, selected, attr) {
  return (
    '<div class="toolTabs">' +
    Object.entries(ids)
      .map(
        ([id, label]) =>
          "<button data-" +
          attr +
          '="' +
          id +
          '" aria-pressed="' +
          (id === selected) +
          '">' +
          label +
          "</button>",
      )
      .join("") +
    "</div>"
  );
}
function closeMap() {
  if (leaf) {
    leaf.remove();
    leaf = null;
  }
}
function retry(el, message) {
  el.innerHTML =
    '<div class="block">' +
    esc(message) +
    '<button class="primary">' +
    tr("Retry", "మళ్ళీ", "पुनः प्रयास") +
    "</button></div>";
  el.querySelector("button").onclick = () => showTab(tab);
}
function explorePanel(box, id) {
  const tabs = {
    map: tr("Map", "మ్యాప్", "नक्शा"),
    compare: tr("Compare", "పోలిక", "तुलना"),
    route: tr("Route", "మార్గం", "मार्ग"),
    air: tr("Air quality", "గాలి నాణ్యత", "वायु गुणवत्ता"),
  };
  box.innerHTML =
    choose(tabs, exploreMode, "tool") + '<div id="toolView"></div>';
  box.querySelectorAll("[data-tool]").forEach(
    (b) =>
      (b.onclick = () => {
        exploreMode = b.dataset.tool;
        showTab("explore");
      }),
  );
  const view = $("toolView");
  const fn = {
    map: weatherMap,
    compare: compareCities,
    route: routeView,
    air: airView,
  }[exploreMode];
  fn(view, id).catch(() => {
    if (id === detailId)
      retry(view, "This data source is currently unavailable.");
  });
}
const airCredits =
  '<small>US AQI · CAMS via <a target="_blank" rel="noopener" href="https://open-meteo.com/en/docs/air-quality-api">Open-Meteo ↗</a></small>';
async function airView(view, id) {
  view.innerHTML =
    "<h2>" +
    tr("Air quality", "గాలి నాణ్యత", "वायु गुणवत्ता") +
    " · " +
    esc(place.name) +
    '</h2><div id="aqView">…</div>';
  await refreshAir(place);
  if (id !== detailId) return;
  const out = $("aqView");
  if (!airData) return retry(out, "Air quality unavailable for this location.");
  const c = airData.current,
    h = airData.hourly;
  const band = forecastTools.airBand(c.us_aqi);
  const first = h.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13));
  const values = h.us_aqi.slice(first, first + 24),
    top = Math.max(50, ...values);
  out.innerHTML = `<div class="airMain" style="--tone:${band.color}"><strong>${c.us_aqi}</strong><div><b>${band.label}</b><br>US AQI · ${clock(c.time)} local</div></div>
 <div class="stats"><div>PM2.5<strong>${c.pm2_5 ?? "—"} <small>µg/m³</small></strong></div><div>PM10<strong>${c.pm10 ?? "—"} <small>µg/m³</small></strong></div></div>
 <h3>${tr("Next 24 hours", "రాబోయే 24 గంటలు", "अगले 24 घंटे")}</h3>
 <div class="airBars">${values.map((v, i) => '<button style="--tone:' + (forecastTools.airBand(v)?.color || "#888") + ";height:" + Math.max(5, (v / top) * 100) + '%" title="' + clock(h.time[first + i]) + " · " + (v ?? "—") + '" aria-label="' + clock(h.time[first + i]) + " AQI " + (v ?? "—") + '"></button>').join("")}</div>
 <div class="flex">${[0, 6, 12, 18, 23].map((i) => "<small>" + clock(h.time[first + i]) + "</small>").join("")}</div>
 <p id="hourAqi">Select a bar for the hourly estimate.</p>${airCredits}<br><small>Model estimates for the selected location.</small>`;
  out.querySelectorAll(".airBars button").forEach(
    (b, i) =>
      (b.onclick = () => {
        $("hourAqi").textContent =
          b.title +
          " · " +
          (forecastTools.airBand(values[i])?.label || "Unavailable");
      }),
  );
}
function newMap(el) {
  const map = (leaf = L.map(el, {
    scrollWheelZoom: false,
    worldCopyJump: true,
  }));
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  return map;
}
function marker(map, p, html, color = "#125ac8") {
  return L.marker([p.lat, p.lon], {
    title: p.name,
    icon: L.divIcon({
      className: "mapChip",
      iconSize: [56, 30],
      iconAnchor: [28, 15],
      html: '<span style="background:' + color + '">' + html + "</span>",
    }),
  }).addTo(map);
}
async function weatherMap(view, id) {
  view.innerHTML =
    '<div class="flex toolHead"><h2>' +
    tr("Weather map", "వాతావరణ మ్యాప్", "मौसम का नक्शा") +
    '</h2><button id="recenter">' +
    icon("gps") +
    " " +
    esc(place.name) +
    "</button></div>" +
    choose(
      {
        temperature: tr("Temperature", "ఉష్ణోగ్రత", "तापमान"),
        rain: tr("Rain chance", "వర్షం", "बारिश"),
        air: "US AQI",
      },
      mapLayer,
      "layer",
    ) +
    '<div id="metMap" class="geo"></div><div id="mapReadout" aria-live="polite">Select a marker or tap anywhere on the map.</div><small id="mapSource"></small>';
  const map = newMap($("metMap")).setView([place.lat, place.lon], 6);
  $("recenter").onclick = () => map.setView([place.lat, place.lon], 6);
  let markers = L.layerGroup().addTo(map),
    seq = 0,
    selected = 0;
  async function inspect(p) {
    const n = ++selected;
    $("mapReadout").textContent = "…";
    try {
      const [d] =
        mapLayer === "air"
          ? await airFor([p])
          : await forecastBatch([p], {
              current:
                "temperature_2m,weather_code,precipitation_probability,is_day",
              timezone: "auto",
            });
      if (n !== selected || id !== detailId) return;
      const c = d.current;
      const message =
        mapLayer === "air"
          ? "US AQI " +
            (c.us_aqi ?? "—") +
            " · " +
            (forecastTools.airBand(c.us_aqi)?.label || "Unavailable")
          : condition(c.weather_code, c.is_day) +
            " · " +
            temperature(c.temperature_2m) +
            " · " +
            pct(c.precipitation_probability) +
            " rain";
      $("mapReadout").innerHTML =
        "<div><strong>" +
        esc(p.name) +
        "</strong><br>" +
        message +
        '</div><button class="primary">' +
        tr("Use location", "ఎంచుకోండి", "चुनें") +
        "</button>";
      $("mapReadout").querySelector("button").onclick = async () => {
        previous = {};
        if (await load(p)) showTab("assistant");
      };
    } catch {
      if (id === detailId && n === selected)
        $("mapReadout").textContent = "No reading available at this point.";
    }
  }
  async function paint() {
    const n = ++seq;
    const center = map.getCenter(),
      bounds = map.getBounds();
    const points = [
      place,
      ...cities.filter((p) => !samePlace(p, place)),
    ].filter((p) => bounds.contains([p.lat, p.lon]));
    if (points.length < 3) {
      const size = map.getSize();
      for (const [x, y] of [
        [0.5, 0.5],
        [0.22, 0.27],
        [0.77, 0.28],
        [0.21, 0.74],
        [0.76, 0.75],
      ]) {
        const pos = map.containerPointToLatLng([size.x * x, size.y * y]).wrap();
        const lat = +pos.lat.toFixed(3),
          lon = +pos.lng.toFixed(3);
        if (
          Math.abs(lat) <= 90 &&
          !points.some((p) => samePlace(p, { lat, lon }))
        )
          points.push({ lat, lon, name: lat + ", " + lon });
      }
    }
    const air = mapLayer === "air";
    $("mapSource").innerHTML = air
      ? airCredits
      : "Current conditions · Open-Meteo";
    try {
      const batch = air
        ? await airFor(points)
        : await forecastBatch(points, {
            current: "temperature_2m,precipitation_probability",
            timezone: "auto",
          });
      if (n !== seq || id !== detailId) return;
      markers.clearLayers();
      const positions = [];
      points.forEach((p, i) => {
        const pixel = map.latLngToContainerPoint([p.lat, p.lon]);
        if (
          positions.some(
            (o) => Math.abs(o.x - pixel.x) < 58 && Math.abs(o.y - pixel.y) < 32,
          )
        )
          return;
        positions.push(pixel);
        const c = batch[i].current,
          value = air
            ? c.us_aqi
            : mapLayer === "rain"
              ? c.precipitation_probability
              : c.temperature_2m;
        if (value == null) return;
        const color = air
          ? forecastTools.airBand(value).color
          : mapLayer === "rain"
            ? "#1575db"
            : value >= 32
              ? "#e36b34"
              : value > 20
                ? "#0a8c8e"
                : "#226bdb";
        marker(
          markers,
          p,
          air ? value : mapLayer === "rain" ? pct(value) : temperature(value),
          color,
        ).on("click", () => inspect(p));
      });
    } catch {
      if (id === detailId && seq === n)
        $("mapSource").textContent =
          "Could not update weather markers. Try another layer.";
    }
  }
  let debounce, point;
  map.on("moveend", () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      if (id === detailId) paint();
    }, 450);
  });
  map.on("click", (e) => {
    const pos = e.latlng.wrap(),
      lat = +pos.lat.toFixed(3),
      lon = +pos.lng.toFixed(3);
    point?.remove();
    point = L.circleMarker(e.latlng, {
      radius: 8,
      color: "#165ef5",
      weight: 3,
      fillOpacity: 0.8,
      fillColor: "#fff",
    }).addTo(map);
    inspect({ lat, lon, name: lat + ", " + lon });
  });
  view.querySelectorAll("[data-layer]").forEach(
    (b) =>
      (b.onclick = () => {
        selected++;
        mapLayer = b.dataset.layer;
        view
          .querySelectorAll("[data-layer]")
          .forEach((t) => t.setAttribute("aria-pressed", t === b));
        $("mapReadout").textContent =
          "Select a marker or tap anywhere on the map.";
        paint();
      }),
  );
  await paint();
}
async function compareCities(view, id) {
  compared = compared.filter((p) => !samePlace(place, p));
  const points = [place, ...compared];
  view.innerHTML =
    '<div class="flex toolHead"><h2>' +
    tr("Compare cities", "నగరాల పోలిక", "शहरों की तुलना") +
    '</h2><button id="addCity" class="primary" ' +
    (points.length >= 4 ? "disabled" : "") +
    ">" +
    icon("plus") +
    tr("Add city", "నగరం", "शहर") +
    '</button></div><div class="picks">' +
    points
      .map(
        (p, i) =>
          '<button data-drop="' +
          i +
          '" ' +
          (!i ? "disabled" : "") +
          ">" +
          esc(p.name) +
          (i ? icon("x") : icon("pin")) +
          "</button>",
      )
      .join("") +
    '</div><div id="comparison">…</div>';
  $("addCity").onclick = () =>
    pickPlace(
      (p) => {
        if (points.some((c) => samePlace(c, p)))
          return toast("That location is already listed.");
        compared.push(p);
        showTab("explore");
      },
      tr("Add city", "నగరం", "शहर"),
    );
  view.querySelectorAll("[data-drop]").forEach(
    (b) =>
      (b.onclick = () => {
        compared.splice(+b.dataset.drop - 1, 1);
        showTab("explore");
      }),
  );
  const daily =
    "temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,weather_code";
  const batch = await forecastBatch(points, {
    current: "temperature_2m",
    daily,
    forecast_days: 7,
    timezone: "auto",
  });
  if (id !== detailId) return;
  function draw() {
    const i = comparisonDay;
    $("comparison").innerHTML =
      '<div class="days">' +
      batch[0].daily.time
        .map(
          (t, j) =>
            '<button aria-pressed="' +
            (i === j) +
            '">' +
            (j ? dateLabel(t) : tr("Today", "ఈరోజు", "आज")) +
            "</button>",
        )
        .join("") +
      "</div>" +
      '<div class="compareGrid">' +
      batch
        .map((data, j) => {
          const d = data.daily,
            t = d.temperature_2m_max[i];
          return `<article><div class="flex"><b>${esc(points[j].name)}</b>${art(d.weather_code[i])}</div><strong>${temperature(t)}</strong> / ${temperature(d.temperature_2m_min[i])}
    <div>${condition(d.weather_code[i])}</div><div class="pills">${icon("rain")} ${pct(d.precipitation_probability_max[i])} ${icon("wind")} ${Math.round(d.wind_speed_10m_max[i])} km/h</div></article>`;
        })
        .join("") +
      "</div><p>Daily high / low, peak hourly rain chance and maximum wind. Each day uses the city’s local time.</p>";
    view.querySelectorAll(".days button").forEach(
      (b, j) =>
        (b.onclick = () => {
          comparisonDay = j;
          draw();
        }),
    );
  }
  draw();
}
