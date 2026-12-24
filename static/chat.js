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
  let day = q.day ?? 0;
  const startDay = localDate(d.time[0]).getDay();
  if (q.weekday != null) day = (q.weekday + 8 - startDay) % 7;
  const date = (i) =>
    dateLabel(d.time[i], { weekday: "short", day: "numeric", month: "short" });
  const title = place.name + " · " + date(day) + "\n";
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
  if (q.current && !day && q.intent === "rain")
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
  const specific = q.hour != null || q.period != null;
  const slots = h.time
    .map((t, i) => i)
    .filter((i) => {
      let n = i % 24,
        idx = Math.floor(i / 24);
      if (
        i < nowIndex() ||
        (idx !== day && !(q.intent === "plan" && q.weekend))
      )
        return false;
      if (q.weekend && ![0, 6].includes((startDay + idx) % 7)) return false;
      if (q.hour != null) return n === q.hour;
      if (q.period != null)
        return n >= [6, 12, 17, 20][q.period] && n < [12, 17, 20, 24][q.period];
      return true;
    });
  if (!slots.length)
    return (
      title +
      tr(
        "No matching hours left. Try a later time.",
        "తరువాతి సమయం ఎంచుకోండి.",
        "बाद का समय चुनें।",
      )
    );
  const details = (i) =>
    clock(h.time[i]) +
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
      (p ? " · " + clock(h.time[best]) : "") +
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
      clock(h.time[slots[0]]) +
      (slots.length > 1 ? " – " + clock(h.time[slots.at(-1)]) : "") +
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
        ? "It’s " +
          condition(c.weather_code, c.is_day).toLowerCase() +
          " and " +
          temperature(c.temperature_2m) +
          " in " +
          place.name +
          " right now. It feels like " +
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
let reading = null;
function stopReading() {
  if (!reading) return;
  const old = reading;
  reading = null;
  old.restore();
  window.speechSynthesis.cancel();
}
function labelAnswer(el, source, language = lang) {
  const answerText = el.textContent;
  const note = document.createElement("small");
  note.className = "source";
  note.textContent = source;
  const speak = document.createElement("button");
  const readLabel = tr("Read aloud", "చదివి వినిపించు", "सुनें");
  const restore = () => {
    speak.innerHTML = icon("speak") + readLabel;
    speak.setAttribute("aria-pressed", "false");
  };
  restore();
  speak.title = "Read with browser voice";
  speak.onclick = () => {
    const same = reading?.button === speak;
    stopReading();
    if (same) return;
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance)
      return toast("Voice playback unavailable in this browser.");
    const locale = language + "-IN";
    const voices = synth.getVoices();
    const voice =
      voices.find((v) => v.lang.replace("_", "-") === locale) ||
      voices.find((v) => v.lang.startsWith(language));
    if (voices.length && !voice)
      return toast(
        tr(
          "Install a matching voice on your device.",
          "మీ పరికరంలో తెలుగు వాయిస్ ఇన్‌స్టాల్ చేయండి.",
          "अपने डिवाइस पर हिंदी आवाज़ इंस्टॉल करें।",
        ),
      );
    const utterance = new SpeechSynthesisUtterance(
      answerText.replaceAll(" · ", ", ").replaceAll("**", ""),
    );
    utterance.lang = locale;
    if (voice) utterance.voice = voice;
    reading = { button: speak, restore, utterance };
    speak.innerHTML = icon("stop") + tr("Stop", "ఆపు", "रोकें");
    speak.setAttribute("aria-pressed", "true");
    utterance.onend = utterance.onerror = (e) => {
      if (reading?.utterance !== utterance) return;
      restore();
      reading = null;
      if (e.error) toast("Voice unavailable. Check browser and device voices.");
    };
    synth.speak(utterance);
  };
  note.append(speak);
  el.append(note);
}
window.addEventListener("pagehide", stopReading);
async function consultGemini(text, analysis, q) {
  if (localOnly || weather.sample || weather.stale) return { source: "local" };
  const day =
    q.weekday == null
      ? q.day
      : (q.weekday + 8 - localDate(weather.daily.time[0]).getDay()) % 7;
  const history = session.messages
    .slice(-4)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 500) }));
  const result = await api("assistant" + coord(place), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      analysis: analysis.slice(0, 2500),
      day,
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
function bubble(role, text, source, language) {
  const b = document.createElement("div");
  b.className = "bubble " + role;
  b.textContent = text;
  if (source) labelAnswer(b, source, language);
  $("thread").append(b);
  $("thread").scrollTop = $("thread").scrollHeight;
  return b;
}
function reset(s = { id: Date.now(), messages: [] }) {
  stopReading();
  generation++;
  session = s;
  pending = false;
  $("send").disabled = false;
  previous = {};
  $("thread").replaceChildren();
  $("intro").hidden = !!s.messages.length;
  s.messages.forEach((m) => bubble(m.role, m.text, m.source, m.lang));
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
    const q = await api("parse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (id !== generation) return;
    if (q.city && q.city.toLowerCase() !== place.name.toLowerCase()) {
      const cities =
        q.city === "MLRIT"
          ? [{ name: "MLRIT · Dundigal", lat: 17.59, lon: 78.44 }]
          : q.city === "Hyderabad"
            ? [home]
            : await api("places?q=" + encodeURIComponent(q.city));
      if (id !== generation) return;
      if (!cities.length || !(await load(cities[0]))) throw Error();
    }
    if (id !== generation) return;
    if (
      q.follow &&
      q.intent === "general" &&
      ["wind", "humidity", "uv", "sun", "plan", "rain"].includes(
        previous.intent,
      ) &&
      !/weather|temperature|మౌసమ్|मौसम|వాతావరణం|ఉష్ణోగ్రత|तापमान/i.test(text)
    )
      q.intent = previous.intent;
    if (q.day == null && q.weekday == null && q.follow) q.day = previous.day;
    if (/\baqi\b|air quality|pm2\.5|pm10|గాలి నాణ్యత|वायु गुणवत्ता/i.test(text))
      q.intent = "air";
    previous = q;
    const selected = place;
    if (q.intent === "air") {
      await refreshAir(selected);
      if (!airData || selected !== place) throw Error();
      const air = airData.current;
      response =
        place.name +
        " · " +
        tr(
          "Current air quality",
          "ప్రస్తుత గాలి నాణ్యత",
          "वर्तमान वायु गुणवत्ता",
        ) +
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
        " µg/m³\nCAMS / Open-Meteo";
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
    response = unavailable();
  }
  if (id !== generation) return;
  out.textContent = response;
  const replyLang = /[\u0c00-\u0c7f]/.test(response)
    ? "te"
    : /[\u0900-\u097f]/.test(response)
      ? "hi"
      : "en";
  labelAnswer(out, source, replyLang);
  session.messages.push(
    { role: "user", text },
    { role: "bot", text: response, source, lang: replyLang },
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
      "<p>" +
      tr("No saved chats yet.", "చాట్ చరిత్ర లేదు.", "कोई चैट नहीं।") +
      "</p>";
  historyList.forEach((s) =>
    addButton(el, s.messages[0].text.slice(0, 80), () => {
      reset(s);
      $("modal").close();
    }),
  );
  if (historyList.length)
    addButton(
      el,
      tr("Clear history", "చరిత్ర తొలగించండి", "इतिहास हटाएं"),
      () => {
        historyList = [];
        localStorage.removeItem("chats");
        reset();
        $("modal").close();
      },
    );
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
  stopReading();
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
