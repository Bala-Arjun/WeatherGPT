const $ = (id) => document.getElementById(id);
const home = { name: "Hyderabad", lat: 17.385, lon: 78.486, country: "India" };
let place = JSON.parse(localStorage.place || "null") || home,
  weather,
  lang = localStorage.lang || "en",
  unit = localStorage.unit || "C";
let tab = "assistant",
  outlook = "week",
  pending = false,
  generation = 0,
  weatherSeq = 0,
  timer;
let historyList = JSON.parse(localStorage.chats || "[]"),
  session = { id: Date.now(), messages: [] },
  previous = {};
const tr = (en, te, hi) => ({ en, te, hi })[lang];
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const temperature = (t, full = true) =>
  Math.round(unit === "C" ? t : t * 1.8 + 32) + "°" + (full ? unit : "");
const localDate = (s) => new Date(s.slice(0, 10) + "T12:00:00");
const dateLabel = (s, options = { weekday: "short" }) =>
  localDate(s).toLocaleDateString(lang + "-IN", options);
const clock = (t) => {
  let h = +t.slice(11, 13);
  return (
    (h % 12 || 12) +
    (t.slice(13, 16) === ":00" ? "" : t.slice(13, 16)) +
    (h < 12 ? " AM" : " PM")
  );
};
const pct = (v) => (v == null ? "—" : v + "%");
const nowIndex = () => Number(weather.current.time.slice(11, 13));
const coord = (p) => "?lat=" + p.lat + "&lon=" + p.lon;
const imd =
  '<a href="https://mausam.imd.gov.in/" rel="noopener" target="_blank">IMD ↗</a>';
async function api(url, opts = {}) {
  const r = await fetch("/api/" + url, {
    signal: AbortSignal.timeout(36000),
    ...opts,
  });
  if (!r.ok) throw Error("Request failed");
  return await r.json();
}
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 4500);
}
function condition(c, day = 1) {
  return c === 0
    ? day
      ? tr("Sunny", "ఎండ", "धूप")
      : tr("Clear night", "నిర్మలమైన రాత్రి", "साफ रात")
    : c === 1
      ? tr("Mostly clear", "నిర్మలంగా", "अधिकतर साफ")
      : c === 2
        ? tr("Partly cloudy", "కొన్ని మేఘాలు", "आंशिक बादल")
        : c === 3
          ? tr("Overcast", "మేఘావృతం", "बादल छाए हैं")
          : c <= 48
            ? tr("Fog", "పొగమంచు", "कोहरा")
            : c >= 95
              ? tr("Thunderstorms", "ఉరుములతో వర్షం", "आंधी और बारिश")
              : (c >= 71 && c < 80) || c >= 85
                ? tr("Snow", "మంచు", "बर्फबारी")
                : c <= 57
                  ? tr("Drizzle", "చినుకులు", "बूंदाबांदी")
                  : tr("Rain", "వర్షం", "बारिश");
}
function translate() {
  document.documentElement.lang = lang;
  $("lang").value = lang;
  $("units").textContent = "°" + unit;
  const labels = {
    assistText: ["Assistant", "సహాయకుడు", "सहायक"],
    exploreText: ["Explore", "మ్యాప్", "नक्शा"],
    climText: ["Insights", "విశ్లేషణ", "विश्लेषण"],
    alertText: ["Alerts", "హెచ్చరికలు", "चेतावनी"],
    histText: ["History", "చరిత్ర", "इतिहास"],
    newText: ["New chat", "కొత్త చాట్", "नई चैट"],
    heading: ["What’s the weather like?", "వాతావరణం ఎలా ఉంది?", "मौसम कैसा है?"],
    subtitle: [
      "Ask about forecasts, rain chances, or the best time to go out.",
      "వర్షం, ఉష్ణోగ్రత లేదా బయటికి వెళ్ళే సమయం గురించి అడగండి.",
      "पूर्वानुमान, बारिश या बाहर जाने का सबसे अच्छा समय पूछें।",
    ],
    week: ["7-day forecast", "7 రోజుల అంచనా", "7 दिन का मौसम"],
    hour: ["Hourly", "గంటల వారీగా", "हर घंटे"],
    rain: ["Rain", "వర్షం", "बारिश"],
  };
  Object.entries(labels).forEach(([id, l]) => ($(id).textContent = tr(...l)));
  $("query").placeholder = tr(
    "Ask WeatherGPT…",
    "WeatherGPT ని అడగండి…",
    "WeatherGPT से पूछें…",
  );
  $("hero").innerHTML = art(2, 1, true);
  const questions = [
    ["rain", "Will it rain today?", "ఈరోజు వర్షం పడుతుందా?", "आज बारिश होगी?"],
    ["sun", "Best time to go outside?", "బయటికి వెళ్లే సమయం?", "बाहर कब जाएं?"],
    ["calendar", "Weekly forecast", "ఈ వారం వాతావరణం", "सप्ताह का मौसम"],
    ["sunset", "When is sunset?", "సూర్యాస్తమయం ఎప్పుడు?", "सूर्यास्त कब होगा?"],
  ];
  $("suggestions").innerHTML = questions
    .map(
      ([key, ...q]) =>
        '<button><span class="tile">' +
        icon(key) +
        "</span>" +
        tr(...q) +
        icon("arrow") +
        "</button>",
    )
    .join("");
  $("suggestions")
    .querySelectorAll("button")
    .forEach((b) => (b.onclick = () => ask(b.textContent)));
  if (weather) render();
  showTab(tab);
}
function expiredForecast(data) {
  return (
    !data.sample && (data.stale || Date.now() - data.fetched * 1000 >= 600000)
  );
}
function savedNotice() {
  return (
    place.name +
    " · " +
    weather.current.time.replace("T", " ") +
    "\n" +
    tr(
      "Saved forecast only. Refresh for live weather.",
      "ఇది పాత అంచనా. తాజా సమాచారం కోసం రిఫ్రెష్ చేయండి.",
      "यह पुराना पूर्वानुमान है। ताज़ा जानकारी के लिए रीफ़्रेश करें।",
    )
  );
}
function render() {
  const c = weather.current,
    d = weather.daily,
    h = weather.hourly;
  updateSky(c);
  refreshAir(place);
  const metrics = [
    ["drop", tr("Humidity", "తేమ", "नमी"), pct(c.relative_humidity_2m)],
    ["wind", tr("Wind", "గాలి", "हवा"), Math.round(c.wind_speed_10m) + " km/h"],
    [
      "rain",
      tr("Rain chance", "వర్షం", "बारिश"),
      pct(h.precipitation_probability[nowIndex()]),
    ],
  ];
  $("city").textContent =
    place.name +
    (weather.sample
      ? " · Offline demo"
      : weather.stale
        ? tr(" · Saved forecast", " · పాత అంచనా", " · पुराना पूर्वानुमान")
        : "");
  $("conditions").innerHTML =
    '<div class="date">' +
    dateLabel(c.time, { weekday: "long", day: "numeric", month: "short" }) +
    " · " +
    clock(c.time) +
    '</div><div class="tempWrap"><div class="big">' +
    temperature(c.temperature_2m, false) +
    "<sup>" +
    unit +
    '</sup></div><div class="desc">' +
    condition(c.weather_code, c.is_day) +
    "</div></div>" +
    art(c.weather_code, c.is_day) +
    '<div class="metrics">' +
    metrics
      .map(
        ([k, label, v]) =>
          "<div><span>" +
          icon(k) +
          label +
          "</span><strong>" +
          v +
          "</strong></div>",
      )
      .join("") +
    "</div>";
  $("stamp").innerHTML =
    '<button id="reload">' +
    icon("refresh") +
    (weather.sample
      ? "Offline demo · " + c.time.slice(0, 10)
      : weather.stale
        ? tr("Retry", "మళ్ళీ ప్రయత్నించండి", "फिर कोशिश करें") +
          " · " +
          esc(c.time.replace("T", " "))
        : tr("Updated", "నవీకరణ", "अपडेट") +
          " " +
          clock(c.time) +
          " · " +
          esc(weather.timezone)) +
    "</button>";
  $("reload").onclick = () => load(place, true);
  for (const button of document.querySelectorAll(".switch button")) {
    button.classList.toggle("on", outlook === button.id);
    button.setAttribute("aria-pressed", String(outlook === button.id));
  }
  if (outlook === "rain") return renderRain();
  let lo = Math.min(...d.temperature_2m_min),
    range = Math.max(1, Math.max(...d.temperature_2m_max) - lo);
  const pop = (v) => '<span class="pop">' + icon("drop") + pct(v) + "</span>";
  let rows = "";
  if (outlook === "week")
    d.time.forEach((t, i) => {
      const a = d.temperature_2m_min[i],
        b = d.temperature_2m_max[i];
      rows +=
        '<div class="row" title="' +
        condition(d.weather_code[i]) +
        '"><span>' +
        (i || weather.stale || weather.sample
          ? dateLabel(t)
          : tr("Today", "ఈరోజు", "आज")) +
        "</span>" +
        art(d.weather_code[i]) +
        pop(d.precipitation_probability_max[i]) +
        '<span class="low">' +
        temperature(a, false) +
        '</span><div class="track"><b style="left:' +
        (100 * (a - lo)) / range +
        "%;width:" +
        (100 * (b - a)) / range +
        '%"></b></div><span>' +
        temperature(b, false) +
        "</span></div>";
    });
  else
    for (let i = nowIndex(); i < nowIndex() + 24; i++)
      rows +=
        '<div class="row hourly"><span>' +
        clock(h.time[i]) +
        "</span>" +
        art(h.weather_code[i], h.is_day[i]) +
        pop(h.precipitation_probability[i]) +
        "<span>" +
        temperature(h.temperature_2m[i]) +
        "</span></div>";
  $("rows").innerHTML = rows;
}
function renderRain() {
  const box = $("rows");
  if (weather.stale) {
    box.textContent = savedNotice();
    return;
  }
  const { hours, peak, periods } = forecastTools.rainTimeline(
    weather.hourly,
    nowIndex(),
  );
  const timeline = document.createElement("div");
  timeline.className = "rainTimeline";
  box.replaceChildren(timeline);
  const heading = document.createElement("strong");
  heading.textContent = tr("Rain timeline", "వర్ష సూచన", "बारिश का अनुमान");
  const span = document.createElement("small");
  span.textContent = weather.sample
    ? "Demo · " + hours[0].time.slice(0, 10)
    : tr("Next 24 hours", "రాబోయే 24 గంటలు", "अगले 24 घंटे");
  heading.append(span);
  const summary = document.createElement("div");
  summary.className = "rainSummary";
  timeline.append(heading, summary);
  const missing = tr("No data", "డేటా లేదు", "डेटा उपलब्ध नहीं है");
  if (!peak) {
    summary.textContent = missing;
    return;
  }
  const when = (h) => dateLabel(h.time) + " " + clock(h.time);
  const period = ({ first, last }) => {
    const a = hours[first],
      b = hours[last];
    if (first === last) return when(a);
    return (
      when(a) +
      " – " +
      (a.time.slice(0, 10) === b.time.slice(0, 10) ? clock(b.time) : when(b))
    );
  };
  summary.textContent = periods.length
    ? tr("Hours ≥50%", "≥50% అవకాశం", "≥50% संभावना") +
      " · " +
      periods.map(period).join(", ")
    : tr("Peak chance", "అత్యధిక అవకాశం", "अधिकतम संभावना") +
      " · " +
      pct(peak.chance) +
      (peak.chance ? " · " + when(peak) : "");
  const detail = document.createElement("output");
  detail.className = "rainDetail";
  const controls = [];
  function select(h) {
    controls.forEach((button, i) =>
      button.setAttribute("aria-pressed", String(hours[i] === h)),
    );
    detail.textContent =
      when(h) +
      " · " +
      (h.chance == null
        ? missing
        : tr("Rain chance", "వర్ష సూచన", "बारिश की संभावना") +
          " " +
          pct(h.chance));
  }
  for (let start = 0; start < hours.length; start += 12) {
    const chart = document.createElement("div");
    chart.className = "rainChart";
    const labels = document.createElement("div");
    labels.className = "rainLabels";
    labels.setAttribute("aria-hidden", "true");
    hours.slice(start, start + 12).forEach((h, i) => {
      const button = document.createElement("button");
      button.title =
        when(h) + " · " + (h.chance == null ? missing : pct(h.chance));
      button.setAttribute("aria-label", button.title);
      if (h.chance == null) button.textContent = "–";
      else {
        const fill = document.createElement("i");
        fill.style.height = pct(h.chance);
        if (h.chance >= 50) fill.className = "likely";
        button.append(fill);
      }
      button.onclick = () => select(h);
      controls.push(button);
      chart.append(button);
      if (i % 3 === 0) {
        const tick = document.createElement("span");
        tick.textContent = clock(h.time);
        labels.append(tick);
      }
    });
    timeline.append(chart, labels);
  }
  timeline.append(detail);
  select(peak);
}
async function browserForecast(p) {
  const params = new URLSearchParams({
    latitude: p.lat,
    longitude: p.lon,
    timezone: "auto",
    past_days: 7,
    forecast_days: 7,
    current:
      "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m",
    hourly:
      "temperature_2m,precipitation_probability,weather_code,wind_speed_10m,relative_humidity_2m,is_day,uv_index",
    daily:
      "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,uv_index_max,sunrise,sunset",
  });
  const r = await fetch("https://api.open-meteo.com/v1/forecast?" + params, {
    signal: AbortSignal.timeout(12000),
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error("Forecast unavailable");
  return api("weather" + coord(p), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(await r.json()),
  });
}
async function load(p, force = false) {
  const id = ++weatherSeq;
  $("city").textContent = p.name + "…";
  try {
    const serverForecast = () =>
      api("weather" + coord(p) + (force ? "&refresh=1" : ""));
    const w = ["localhost", "127.0.0.1"].includes(location.hostname)
      ? await serverForecast().catch(() => browserForecast(p))
      : await browserForecast(p).catch(serverForecast);
    if (id !== weatherSeq) return false;
    weather = w;
    place = p;
    localStorage.place = JSON.stringify(p);
    render();
    showTab(tab);
    return true;
  } catch {
    if (id !== weatherSeq) return false;
    if (weather) {
      if (
        !weather.sample &&
        (coord(p) === coord(place) || expiredForecast(weather))
      )
        weather.stale = true;
      render();
      if (tab === "alerts") showTab(tab);
      toast("Forecast unavailable. Keeping the previous data.");
      return false;
    }
    const sample = await api("sample");
    if (id !== weatherSeq) return false;
    weather = sample;
    place = home;
    render();
    showTab(tab);
    toast("Offline demo · saved Hyderabad forecast, not live");
    return false;
  }
}
function risk() {
  const d = weather.daily,
    items = [];
  d.time.forEach((t, i) => {
    let labels = [];
    if (d.weather_code[i] >= 95) labels.push(condition(95));
    if (d.precipitation_sum[i] >= 40)
      labels.push(
        tr("Heavy precipitation", "భారీ వర్షం", "भारी वर्षा") +
          " " +
          d.precipitation_sum[i] +
          " mm",
      );
    if (d.temperature_2m_max[i] >= 38)
      labels.push(
        tr("Heat", "వేడి", "गर्मी") + " " + temperature(d.temperature_2m_max[i]),
      );
    if (d.wind_speed_10m_max[i] >= 40)
      labels.push(
        tr("Wind", "గాలి", "हवा") +
          " " +
          Math.round(d.wind_speed_10m_max[i]) +
          " km/h",
      );
    if (d.uv_index_max[i] >= 8) labels.push("UV " + d.uv_index_max[i]);
    if (labels.length) items.push(dateLabel(t) + " · " + labels.join(", "));
  });
  return items.length
    ? items.join("\n")
    : tr(
        "No forecast thresholds crossed in the next seven days.",
        "వచ్చే ఏడు రోజుల్లో సూచించిన పరిమితులు దాటలేదు.",
        "अगले सात दिनों में तय सीमा पार नहीं हुई।",
      );
}
let detailId = 0;
async function showTab(next) {
  closeMap();
  tab = next;
  const id = ++detailId;
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  $("assistant").hidden = tab !== "assistant";
  $("detail").hidden = tab === "assistant";
  if (tab === "assistant") return;
  const box = $("detail");
  box.scrollTop = 0;
  if (tab === "explore") return explorePanel(box, id);
  if (tab === "climate" && insightMode === "models") return modelPanel(box, id);
  box.innerHTML =
    "<h2>" +
    $(tab === "climate" ? "climText" : "alertText").textContent +
    " · " +
    esc(place.name) +
    "</h2>";
  if (!weather) return;
  if (tab === "alerts") {
    if (weather.stale) {
      box.innerHTML +=
        '<p style="white-space:pre-line">' + esc(savedNotice()) + "</p>" + imd;
      return;
    }
    box.innerHTML +=
      "<p>" +
      tr(
        "Forecast indicators only. Check official warnings before making decisions.",
        "ఇవి అంచనాలు మాత్రమే. అధికారిక హెచ్చరికలను చూడండి.",
        "ये केवल अनुमान हैं। आधिकारिक चेतावनी देखें।",
      ) +
      " " +
      imd +
      '</p><div class="block" style="white-space:pre-line">' +
      (weather.sample ? "Offline demo\n" : "") +
      risk() +
      "</div><p>" +
      tr("App thresholds", "పరిమితులు", "सीमाएं") +
      " · ≥40 mm/day · ≥40 km/h · ≥" +
      temperature(38) +
      " · UV ≥8 · " +
      condition(95) +
      "</p>";
    if (weather.ml)
      box.innerHTML +=
        "<h3>" +
        tr(
          weather.ml.region + " rain model",
          weather.ml.region + " వర్ష అంచనా",
          weather.ml.region + " वर्षा मॉडल",
        ) +
        '</h3><div class="block">' +
        tr("Tomorrow", "రేపు", "कल") +
        " · ≥1 mm · <b>" +
        weather.ml.tomorrow +
        "%</b><p>Experimental random forest · ERA5 2010–2022<br>2023–25 Brier score " +
        weather.ml.brier +
        " · seasonal baseline " +
        weather.ml.baseline_brier +
        "<br>Open-Meteo peak hourly probability · " +
        pct(weather.daily.precipitation_probability_max[1]) +
        "</p></div>";
    return;
  }
  box.innerHTML =
    insightNav() +
    "<h2>" +
    tr("Climate", "వాతావరణం", "जलवायु") +
    " · " +
    esc(place.name) +
    '</h2><p>ERA5 · Open-Meteo</p><div id="chart">…</div>';
  bindInsights();
  try {
    const years = await api("climate" + coord(place));
    if (id !== detailId) return;
    function plot(key) {
      const rain = key === "rain",
        values = years.map((y) => y[key]),
        max = Math.max(...values);
      const value = (v) =>
        rain
          ? v + " mm"
          : (unit === "C" ? v : v * 1.8 + 32).toFixed(2) + "°" + unit;
      $("chart").innerHTML =
        '<div class="switch"><button id="ct">' +
        tr("Mean temperature", "సగటు ఉష్ణోగ్రత", "औसत तापमान") +
        '</button><button id="cr">' +
        tr("Precipitation", "వర్షపాతం", "वर्षा") +
        '</button></div><div class="bars">' +
        years
          .map(
            (y) =>
              "<div>" +
              y.year +
              '<b style="width:' +
              (100 * Math.abs(y[key])) / Math.max(1, ...values.map(Math.abs)) +
              '%"></b><span>' +
              value(y[key]) +
              "</span></div>",
          )
          .join("") +
        "</div><p>" +
        tr("Highest annual value", "అత్యధిక వార్షిక విలువ", "सबसे अधिक वार्षिक मान") +
        " · " +
        years[values.indexOf(max)].year +
        " · " +
        value(max) +
        "</p>";
      $("ct").onclick = () => plot("temp");
      $("cr").onclick = () => plot("rain");
      $(rain ? "cr" : "ct").className = "on";
    }
    plot("temp");
  } catch {
    if (id === detailId)
      $("chart").textContent = "Archive unavailable. Try again later.";
  }
}
function modal(title) {
  $("modalTitle").textContent = title;
  $("content").replaceChildren();
  $("modal").showModal();
  return $("content");
}
function addButton(el, label, callback) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = callback;
  el.append(b);
}
$("close").onclick = () => $("modal").close();
function pickPlace(onChoose, title) {
  const el = modal(tr("Change location", "ప్రాంతం మార్చండి", "स्थान बदलें"));
  el.innerHTML =
    '<input id="find" autocomplete="off" placeholder="Search city…" aria-label="Search city"><button id="gps">' +
    icon("gps") +
    tr("Use my location", "నా ప్రాంతం", "मेरा स्थान") +
    '</button><div id="places"></div>';
  const choose = (p) => {
    $("modal").close();
    onChoose(p);
  };
  if (title) $("modalTitle").textContent = title;
  $("gps").onclick = () =>
    navigator.geolocation
      ? navigator.geolocation.getCurrentPosition(
          (pos) =>
            choose({
              name: tr("My location", "నా ప్రాంతం", "मेरा स्थान"),
              lat: +pos.coords.latitude.toFixed(3),
              lon: +pos.coords.longitude.toFixed(3),
            }),
          () =>
            ($("places").textContent = "Location unavailable. Search by name."),
        )
      : null;
  const results = $("places"),
    input = $("find");
  input.focus();
  let timeout;
  function search() {
    const name = input.value.trim();
    clearTimeout(timeout);
    results.replaceChildren();
    if (name.length < 2) {
      [
        home,
        { name: "MLRIT · Dundigal", lat: 17.59, lon: 78.44 },
        { name: "Delhi", lat: 28.65, lon: 77.23 },
        { name: "Mumbai", lat: 19.076, lon: 72.878 },
        { name: "Bengaluru", lat: 12.9716, lon: 77.5946 },
        { name: "Chennai", lat: 13.0878, lon: 80.2785 },
        { name: "Vijayawada", lat: 16.506, lon: 80.648 },
      ].forEach((p) => addButton(results, p.name, () => choose(p)));
      return;
    }
    results.textContent = "…";
    timeout = setTimeout(async () => {
      try {
        const list = await api("places?q=" + encodeURIComponent(name));
        if (name !== input.value.trim()) return;
        results.textContent = list.length ? "" : "No results";
        list.forEach((p) =>
          addButton(
            results,
            [p.name, p.region, p.country].filter(Boolean).join(", "),
            () => choose(p),
          ),
        );
      } catch {
        results.textContent = "Search unavailable";
      }
    }, 350);
  }
  input.oninput = search;
  search();
}
$("place").onclick = () =>
  pickPlace((p) => {
    previous = {};
    load(p);
  });
for (const button of document.querySelectorAll(".switch button"))
  button.onclick = () => {
    outlook = button.id;
    $("rows").scrollTop = 0;
    if (weather) render();
  };
$("units").onclick = () => {
  localStorage.unit = unit = unit === "C" ? "F" : "C";
  translate();
};
$("lang").onchange = (e) => {
  localStorage.lang = lang = e.target.value;
  translate();
};
document
  .querySelectorAll("nav button")
  .forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
