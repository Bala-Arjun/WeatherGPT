const unavailable = () =>
  tr(
    "I couldn’t get that data. Try again or choose a city above.",
    "డేటా అందుబాటులో లేదు. మళ్ళీ ప్రయత్నించండి.",
    "डेटा उपलब्ध नहीं है। फिर से प्रयास करें।",
  );
async function answer(q) {
  const d = weather.daily,
    h = weather.hourly,
    c = weather.current;
  const day = q.day ?? 0;
  const startDay = localDate(d.time[0]).getDay();
  const date = (i) =>
    dateLabel(d.time[i], { weekday: "short", day: "numeric", month: "short" });
  const rain = tr("Rain chance", "వర్ష సూచన", "बारिश की संभावना");
  const wind = tr("Wind", "గాలి", "हवा");
  const humidity = tr("Humidity", "తేమ", "नमी");
  const high = (i) => temperature(d.temperature_2m_max[i]),
    low = (i) => temperature(d.temperature_2m_min[i]);
  const overview = (i) =>
    condition(d.weather_code[i]) +
    " · " +
    low(i) +
    " – " +
    high(i) +
    " · " +
    rain +
    " " +
    pct(d.precipitation_probability_max[i]);
  const range = tr(
    "I can forecast today and the next six days. Open Climate for annual history.",
    "ఈరోజు నుండి ఏడు రోజులకు అంచనాలు అందుబాటులో ఉన్నాయి.",
    "आज से सात दिनों का पूर्वानुमान उपलब्ध है।",
  );
  if (q.intent === "range") return range;
  const title = place.name + " · " + date(day) + "\n";
  if (q.intent === "hello")
    return tr(
      "Hi! I can check the weather in " +
        place.name +
        " or another city. Ask about rain, sunset or a time to play outdoors.",
      "నమస్కారం! వర్షం, ఎండ లేదా బయటకు వెళ్లే సమయం గురించి అడగండి.",
      "नमस्ते! बारिश, धूप या बाहर जाने का समय पूछें।",
    );
  if (q.intent === "unknown")
    return tr(
      "Try asking “Will it rain tomorrow?”, “What’s the wind speed?” or “When is sunset?”",
      "రేపు వర్షం పడుతుందా? అని అడగండి.",
      "पूछें “कल बारिश होगी?” या “सूर्यास्त कब होगा?”",
    );
  if (q.intent === "climate") {
    const years = await api("climate" + coord(place));
    const hot = years.reduce((a, b) => (b.temp > a.temp ? b : a)),
      wet = years.reduce((a, b) => (b.rain > a.rain ? b : a));
    return (
      place.name +
      " · " +
      years[0].year +
      " – " +
      years.at(-1).year +
      " · ERA5\n" +
      tr("Warmest year", "అత్యంత వేడి సంవత్సరం", "सबसे गर्म साल") +
      " · " +
      hot.year +
      " (" +
      temperature(hot.temp) +
      ")\n" +
      tr("Wettest year", "అత్యధిక వర్షం", "सबसे अधिक वर्षा") +
      " · " +
      wet.year +
      " (" +
      wet.rain +
      " mm)\n" +
      tr(
        "Open Insights → Climate to explore all ten years.",
        "వివరాలకు వాతావరణం చూడండి.",
        "सभी वर्ष जलवायु में देखें।",
      )
    );
  }
  if (q.intent === "alerts")
    return (
      place.name +
      " · " +
      tr(
        "Forecast indicators only. See Alerts for the official IMD link.",
        "అంచనాలు మాత్రమే. IMD కోసం హెచ్చరికలు చూడండి.",
        "केवल पूर्वानुमान। IMD के लिए चेतावनी देखें।",
      ) +
      "\n" +
      risk()
    );
  if (q.intent === "sun")
    return (
      title +
      tr("Sunrise", "సూర్యోదయం", "सूर्योदय") +
      " · " +
      clock(d.sunrise[day]) +
      "\n" +
      tr("Sunset", "సూర్యాస్తమయం", "सूर्यास्त") +
      " · " +
      clock(d.sunset[day])
    );
  if (q.intent === "week" || (q.weekend && q.intent !== "plan"))
    return (
      place.name +
      "\n" +
      d.time
        .map((_, i) =>
          !q.weekend || [0, 6].includes((startDay + i) % 7)
            ? date(i) + " · " + overview(i)
            : "",
        )
        .filter(Boolean)
        .join("\n")
    );
  if (q.current && !day && q.hour == null && !q.window && q.intent === "rain")
    return (
      title +
      clock(c.time) +
      " · " +
      condition(c.weather_code, c.is_day) +
      " · " +
      rain +
      " " +
      pct(h.precipitation_probability[nowIndex()])
    );
  const specific = q.hour != null || q.period != null || q.window != null;
  const slots = forecastTools.matchingHours(q, h.time, c.time);
  if (!slots.length)
    return (
      title +
      tr(
        "No matching hours left. Try a later time.",
        "తరువాతి సమయం ఎంచుకోండి.",
        "बाद का समय चुनें।",
      )
    );
  const slotTime = (i) =>
    (q.window && h.time[i].slice(0, 10) !== q.date
      ? dateLabel(h.time[i]) + " "
      : "") + clock(h.time[i]);
  const details = (i) =>
    slotTime(i) +
    " · " +
    condition(h.weather_code[i], h.is_day[i]) +
    " · " +
    temperature(h.temperature_2m[i]) +
    " · " +
    rain +
    " " +
    pct(h.precipitation_probability[i]);
  if (q.intent === "hourly") return title + slots.map(details).join("\n");
  if (q.intent === "plan") {
    const score = (i) =>
      Math.abs(h.temperature_2m[i] - 24) * 3 +
      h.precipitation_probability[i] +
      h.uv_index[i] * 3 +
      h.wind_speed_10m[i] * 0.3;
    const best = slots
      .filter(
        (i) =>
          h.is_day[i] &&
          h.weather_code[i] < 95 &&
          h.precipitation_probability[i] != null &&
          h.precipitation_probability[i] < 60 &&
          h.wind_speed_10m[i] < 40 &&
          h.temperature_2m[i] < 38,
      )
      .sort((a, b) => score(a) - score(b))[0];
    if (best == null)
      return (
        title +
        tr(
          "No suitable daylight slot found. Try another day.",
          "అనుకూల సమయం లేదు. మరో రోజు ప్రయత్నించండి.",
          "उपयुक्त समय नहीं मिला। दूसरा दिन चुनें।",
        )
      );
    return (
      place.name +
      " · " +
      date(Math.floor(best / 24)) +
      "\n" +
      tr("Best daylight option", "అనుకూల సమయం", "बेहतर समय") +
      " · " +
      details(best) +
      "\n" +
      wind +
      " " +
      Math.round(h.wind_speed_10m[best]) +
      " km/h · UV " +
      h.uv_index[best]
    );
  }
  if (q.intent === "rain") {
    const valid = slots.filter((i) => h.precipitation_probability[i] != null);
    if (!valid.length) return unavailable();
    const best = valid.reduce((a, b) =>
      h.precipitation_probability[b] > h.precipitation_probability[a] ? b : a,
    );
    const p = h.precipitation_probability[best];
    if (q.hour != null) return title + details(best);
    return (
      title +
      tr(
        "Peak hourly rain chance",
        "గంటల వారీగా అత్యధిక వర్ష సూచన",
        "अधिकतम प्रति घंटा बारिश की संभावना",
      ) +
      " · " +
      pct(p) +
      (p ? " · " + slotTime(best) : "") +
      (q.window
        ? "\n" + slotTime(slots[0]) + " – " + slotTime(slots.at(-1))
        : "") +
      "\n" +
      (p >= 50
        ? tr(
            "Take an umbrella if you go out.",
            "గొడుగు తీసుకెళ్లండి.",
            "छाता साथ रखें।",
          )
        : tr(
            "Rain is less likely during this window.",
            "వర్షం పడే అవకాశం తక్కువ.",
            "बारिश की संभावना कम है।",
          )) +
      (day === 1 && weather.ml && !specific
        ? "\n\n" +
          tr(
            "Experimental local model",
            "స్థానిక ప్రయోగాత్మక అంచనా",
            "प्रयोगात्मक स्थानीय मॉडल",
          ) +
          " · ≥1 mm / 24h · " +
          weather.ml.tomorrow +
          "%"
        : "")
    );
  }
  if (["wind", "humidity", "uv"].includes(q.intent)) {
    if (!specific && !day && q.intent !== "uv")
      return (
        title +
        clock(c.time) +
        " · " +
        (q.intent === "wind"
          ? wind + " " + c.wind_speed_10m + " km/h"
          : humidity + " " + pct(c.relative_humidity_2m))
      );
    const [key, label, u] = {
      wind: ["wind_speed_10m", wind, " km/h"],
      humidity: ["relative_humidity_2m", humidity, "%"],
      uv: ["uv_index", "UV", ""],
    }[q.intent];
    const values = slots.map((i) => h[key][i]).filter((n) => n != null);
    if (!values.length) return unavailable();
    const a = Math.min(...values),
      b = Math.max(...values);
    return (
      title +
      label +
      " · " +
      slotTime(slots[0]) +
      (slots.length > 1 ? " – " + slotTime(slots.at(-1)) : "") +
      "\n" +
      a +
      (a === b ? "" : " – " + b) +
      u
    );
  }
  if (specific) return title + slots.map(details).join("\n");
  if (lang === "en") {
    const intro =
      day === 0
        ? (weather.sample ? "The demo shows " : "It’s ") +
          condition(c.weather_code, c.is_day).toLowerCase() +
          " and " +
          temperature(c.temperature_2m) +
          " in " +
          place.name +
          (weather.sample ? ". Feels like " : " right now. It feels like ") +
          temperature(c.apparent_temperature) +
          "."
        : "Expect " +
          condition(d.weather_code[day]).toLowerCase() +
          " conditions in " +
          place.name +
          " on " +
          date(day) +
          ".";
    return (
      intro +
      "\n\nHigh " +
      high(day) +
      " · Low " +
      low(day) +
      "\nPeak hourly rain chance · " +
      pct(d.precipitation_probability_max[day]) +
      "\nWind up to " +
      Math.round(d.wind_speed_10m_max[day]) +
      " km/h"
    );
  }
  return (
    title +
    (day === 0
      ? condition(c.weather_code, c.is_day) +
        " · " +
        temperature(c.temperature_2m) +
        " · " +
        tr("Feels like", "అనుభూతి", "महसूस") +
        " " +
        temperature(c.apparent_temperature) +
        "\n"
      : "") +
    overview(day) +
    "\n" +
    wind +
    " ≤ " +
    Math.round(d.wind_speed_10m_max[day]) +
    " km/h"
  );
}
function airAnswer(q, data) {
  const { current: air, hourly: h } = data;
  const credit = "\nCAMS / Open-Meteo";
  const limit = tr(
    "Hourly US AQI is available for today and tomorrow only.",
    "గంటల వారీ US AQI ఈరోజు, రేపు మాత్రమే అందుబాటులో ఉంది.",
    "प्रति घंटे US AQI केवल आज और कल के लिए उपलब्ध है।",
  );
  if (
    q.weekend ||
    q.day > 1 ||
    (q.window &&
      q.window >
        h.time.filter((t) => t.slice(0, 13) >= air.time.slice(0, 13)).length)
  )
    return limit;
  if (q.day == null && !q.window && q.hour == null && q.period == null)
    return (
      place.name +
      " · " +
      tr("Current air quality", "ప్రస్తుత గాలి నాణ్యత", "वर्तमान वायु गुणवत्ता") +
      " · " +
      clock(air.time) +
      "\nUS AQI " +
      air.us_aqi +
      " · " +
      forecastTools.airBand(air.us_aqi).label +
      "\nPM2.5 " +
      (air.pm2_5 ?? "—") +
      " µg/m³ · PM10 " +
      (air.pm10 ?? "—") +
      " µg/m³" +
      credit
    );
  const slots = forecastTools.matchingHours(q, h.time, air.time);
  const valid = slots.filter((i) => forecastTools.airBand(h.us_aqi[i]));
  if (!valid.length) return unavailable();
  const low = Math.min(...valid.map((i) => h.us_aqi[i]));
  const peak = valid.reduce((a, b) => (h.us_aqi[b] > h.us_aqi[a] ? b : a));
  const high = h.us_aqi[peak];
  const when = (i) =>
    dateLabel(h.time[i], { weekday: "short", day: "numeric", month: "short" }) +
    " · " +
    clock(h.time[i]);
  return (
    place.name +
    " · " +
    tr("Air quality forecast", "గాలి నాణ్యత అంచనా", "वायु गुणवत्ता पूर्वानुमान") +
    "\nUS AQI " +
    (low === high ? low : low + " – " + high) +
    "\n" +
    (slots.length > 1 ? tr("Peak", "అత్యధికం", "अधिकतम") + " · " : "") +
    when(peak) +
    (valid.length < slots.length
      ? "\n" +
        tr(
          "Some hours unavailable",
          "కొన్ని గంటల డేటా లేదు",
          "कुछ घंटों का डेटा उपलब्ध नहीं है",
        )
      : "") +
    credit
  );
}
let localOnly = localStorage.localOnly === "yes";
function showEngine(configured) {
  const active = configured && !localOnly;
  $("engine").textContent = active ? "Gemini" : "Local";
  $("engine").dataset.active = String(active);
}
async function checkEngine() {
  const { configured } = await api("assistant");
  showEngine(configured);
  return configured;
}
checkEngine().catch(() => showEngine(false));
window.addEventListener("focus", () => checkEngine().catch(() => {}));
$("engine").onclick = async () => {
  const el = modal("WeatherGPT");
  const ready = await checkEngine().catch(() => false);
  const p = document.createElement("p");
  p.textContent = ready
    ? "Gemini key configured. When enabled, Google receives your question, recent chat context, place name and weather data. The label below each answer shows which assistant replied."
    : ["localhost", "127.0.0.1"].includes(location.hostname)
      ? "Local assistant active. To enable Gemini, add your Google AI Studio key after GEMINI_API_KEY= in the project’s .env file. Save it and ask a question."
      : "The local assistant is active. You can ask about temperatures, rain, forecasts and outdoor plans.";
  el.append(p);
  if (ready)
    addButton(
      el,
      localOnly ? "Enable Gemini" : "Use local assistant only",
      () => {
        localOnly = !localOnly;
        localStorage.localOnly = localOnly ? "yes" : "no";
        showEngine(ready);
        $("modal").close();
      },
    );
};
function labelAnswer(el, source) {
  const note = document.createElement("small");
  note.className = "source";
  note.textContent = source;
  el.append(note);
}
async function consultGemini(text, analysis, q) {
  if (
    localOnly ||
    weather.sample ||
    weather.stale ||
    q.intent === "air" ||
    q.intent === "range"
  )
    return { source: "local" };
  const history = session.messages
    .slice(-4)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 500) }));
  const result = await api("assistant" + coord(place), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      analysis: analysis.slice(0, 2500),
      day: q.day,
      hour: q.hour,
      window: q.window,
      lang,
      unit,
      history,
      time: weather.current.time,
      place: place.name,
      snapshot: weather.snapshot,
    }),
  });
  showEngine(result.reason !== "missing");
  return result;
}
function bubble(role, text, source) {
  const b = document.createElement("div");
  b.className = "bubble " + role;
  b.textContent = text;
  if (source) labelAnswer(b, source);
  $("thread").append(b);
  $("thread").scrollTop = $("thread").scrollHeight;
  return b;
}
function reset(s = { id: Date.now(), messages: [] }) {
  generation++;
  session = s;
  pending = false;
  $("send").disabled = false;
  previous = s.context || {};
  $("thread").replaceChildren();
  $("intro").hidden = !!s.messages.length;
  s.messages.forEach((m) => bubble(m.role, m.text, m.source));
  $("query").value = "";
}
async function ask(text) {
  text = text.trim();
  if (!text || pending) return;
  if (!weather) {
    toast("Waiting for forecast…");
    return;
  }
  const id = generation;
  pending = true;
  $("send").disabled = true;
  $("intro").hidden = true;
  $("query").value = "";
  bubble("user", text);
  const out = bubble("bot", "…");
  let response,
    source = "Local";
  try {
    const parsed = await api("parse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (id !== generation) return;
    const { city } = parsed;
    if (city && city.toLowerCase() !== place.name.toLowerCase()) {
      const cities =
        city === "MLRIT"
          ? [{ name: "MLRIT · Dundigal", lat: 17.59, lon: 78.44 }]
          : city === "Hyderabad"
            ? [home]
            : await api("places?q=" + encodeURIComponent(city));
      if (id !== generation) return;
      if (!cities.length || !(await load(cities[0]))) throw Error();
    }
    if (id !== generation) return;
    if (expiredForecast(weather)) await load(place, true);
    if (id !== generation) return;
    const q = forecastTools.resolveQuery(parsed, previous, text, weather);
    previous = session.context = { intent: q.intent, date: q.date };
    const selected = place;
    if (weather.stale) {
      response = savedNotice();
    } else if (q.intent === "air") {
      await refreshAir(selected);
      if (!airData || selected !== place) throw Error();
      response = airAnswer(q, airData);
    } else
      response =
        (weather.sample
          ? "Offline demo · " + weather.current.time.slice(0, 10) + "\n"
          : "") + (await answer(q));
    if (id !== generation) return;
    if (selected === place) {
      const result = await consultGemini(text, response, q).catch(() => ({
        reason: "unavailable",
      }));
      if (result.source === "gemini" && result.answer) {
        response = result.answer;
        source = "Gemini";
      } else if (result.reason && result.reason !== "missing") {
        const reasons = {
          quota: "Gemini quota reached",
          key: "Check Gemini key",
          access: "Check Gemini key or access",
          request: "Check Gemini key or request",
          model: "Gemini model unavailable",
          refresh: "Refresh weather data",
        };
        source = "Local · " + (reasons[result.reason] || "Gemini unavailable");
      }
    }
  } catch {
    response = weather.stale ? savedNotice() : unavailable();
  }
  if (id !== generation) return;
  out.textContent = response;
  labelAnswer(out, source);
  session.messages.push(
    { role: "user", text },
    { role: "bot", text: response, source },
  );
  historyList = [
    session,
    ...historyList.filter((s) => s.id !== session.id),
  ].slice(0, 18);
  pending = false;
  $("send").disabled = false;
  $("thread").scrollTop = $("thread").scrollHeight;
  localStorage.chats = JSON.stringify(historyList);
}
$("chat").onsubmit = (e) => {
  e.preventDefault();
  ask($("query").value);
};
$("reset").onclick = () => reset();
$("history").onclick = () => {
  const el = modal($("histText").textContent);
  if (!historyList.length)
    el.innerHTML =
      "<p>" + tr("No saved chats yet.", "చాట్ చరిత్ర లేదు.", "कोई चैट नहीं।") + "</p>";
  historyList.forEach((s) =>
    addButton(el, s.messages[0].text.slice(0, 80), () => {
      reset(s);
      $("modal").close();
    }),
  );
  if (historyList.length)
    addButton(el, tr("Clear history", "చరిత్ర తొలగించండి", "इतिहास हटाएं"), () => {
      historyList = [];
      localStorage.removeItem("chats");
      reset();
      $("modal").close();
    });
};
let listening;
$("mic").onclick = () => {
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    toast("Voice input unavailable. Try Chrome or type a question.");
    return;
  }
  if (listening) {
    listening.stop();
    return;
  }
  const rec = (listening = new Recognition());
  rec.lang = lang + "-IN";
  rec.onstart = () => {
    $("mic").style.color = "#f04444";
    toast(tr("Listening…", "వింటున్నాను…", "सुन रहा हूँ…"));
  };
  rec.onresult = (e) => {
    $("query").value = e.results[0][0].transcript;
    $("toast").hidden = true;
    $("query").focus();
  };
  rec.onerror = () =>
    toast("Could not hear you. Check microphone access or type instead.");
  rec.onend = () => {
    listening = null;
    $("mic").style.color = "";
  };
  rec.start();
};
translate();
load(place);
setInterval(() => {
  if (!document.hidden && !pending) load(place);
}, 600000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !pending && weather && expiredForecast(weather))
    load(place, true);
});
