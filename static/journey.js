async function routeView(view, id) {
  const start = routeStart || place,
    end = routeEnd;
  const point = (which, label, p) =>
    '<button id="' +
    which +
    '"><small>' +
    label +
    "</small><b>" +
    esc(p.name) +
    "</b></button>";
  view.innerHTML =
    "<h2>" +
    tr("Route weather", "ప్రయాణ వాతావరణం", "मार्ग का मौसम") +
    '</h2><div class="routeBar">' +
    point("from", tr("From", "నుండి", "से"), start) +
    '<button id="swap" aria-label="Swap route">' +
    icon("swap") +
    "</button>" +
    point("to", tr("To", "వరకు", "तक"), end) +
    "</div>" +
    '<div class="flex routeTime"><label>' +
    tr("Depart", "ప్రారంభం", "प्रस्थान") +
    '<select id="depart">' +
    [0, 1, 3, 6, 12, 24, 48]
      .map(
        (v) =>
          '<option value="' +
          v +
          '" ' +
          (v === departure ? "selected" : "") +
          ">" +
          (v ? "+" + v + " h" : tr("Now", "ఇప్పుడు", "अब")) +
          "</option>",
      )
      .join("") +
    '</select></label><button id="plan" class="primary">' +
    tr("Check route", "మార్గం చూడండి", "मार्ग देखें") +
    "</button></div>" +
    '<div id="journey"></div><small>Driving times by <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> · OpenStreetMap. Estimates exclude traffic and stops.</small>';
  $("from").onclick = () =>
    pickPlace((p) => {
      routeStart = p;
      showTab("explore");
    }, "Start location");
  $("to").onclick = () =>
    pickPlace((p) => {
      routeEnd = p;
      showTab("explore");
    }, "Destination");
  $("swap").onclick = () => {
    routeStart = end;
    routeEnd = start;
    showTab("explore");
  };
  $("depart").onchange = (e) => {
    departure = Number(e.target.value);
    showTab("explore");
  };
  const panel = $("journey");
  const map = newMap(
    panel.appendChild(
      Object.assign(document.createElement("div"), {
        className: "geo routeMap",
      }),
    ),
  );
  const positions = [start, end].map((p) => [p.lat, p.lon]);
  map.fitBounds(positions, { padding: [38, 32], maxZoom: 12 });
  const group = L.layerGroup().addTo(map);
  const summary = document.createElement("div");
  panel.append(summary);
  function resetPins() {
    group.clearLayers();
    marker(group, start, "A");
    marker(group, end, "B", "#008681");
  }
  resetPins();
  summary.innerHTML =
    "<p>Choose two locations and a departure time to see forecast conditions along the road.</p>";
  const run = $("plan");
  run.onclick = async () => {
    if (samePlace(start, end)) return toast("Choose two different locations.");
    run.disabled = true;
    resetPins();
    summary.innerHTML = "<p>Finding driving route…</p>";
    try {
      const path = [start, end].map((p) => p.lon + "," + p.lat).join(";");
      const route = (
        await remote(
          "https://router.project-osrm.org/route/v1/driving/" +
            path +
            "?overview=full&geometries=geojson&annotations=duration",
          3600000,
        )
      ).routes[0];
      if (id !== detailId) return;
      const pts = forecastTools.waypoints(route);
      const line = L.geoJSON(route.geometry, {
        style: { color: "#1e6dfe", weight: 5 },
      }).addTo(group);
      map.fitBounds(line.getBounds(), { padding: [35, 30] });
      const departAt = Math.floor(Date.now() / 1000) + departure * 3600;
      if (pts.at(-1).seconds + 3600 * departure > 6 * 86400)
        throw Error("range");
      summary.innerHTML =
        "<p>Loading forecasts for " + pts.length + " stops…</p>";
      const batch = await forecastBatch(pts, {
        hourly:
          "temperature_2m,precipitation_probability,weather_code,wind_speed_10m,is_day",
        forecast_days: 7,
        timezone: "GMT",
        timeformat: "unixtime",
      });
      if (id !== detailId) return;
      const duration = Math.round(route.duration / 60);
      const fmt = new Intl.DateTimeFormat(lang + "-IN", {
        weekday: "short",
        hour: "numeric",
        minute: "2-digit",
      });
      summary.innerHTML =
        "<h3>" +
        Math.round(route.distance / 1000) +
        " km · " +
        Math.floor(duration / 60) +
        " h " +
        (duration % 60) +
        " min</h3><small>Arrival times in " +
        esc(fmt.resolvedOptions().timeZone) +
        " · Select a stop to locate it</small>";
      pts.forEach((p, i) => {
        const eta = departAt + p.seconds,
          reading = forecastTools.arrival(batch[i], eta);
        const name =
          i === 0 ? start.name : i === pts.length - 1 ? end.name : "Stop " + i;
        if (i > 0 && i < pts.length - 1)
          marker(group, { ...p, name }, i, "#4075c7");
        const b = document.createElement("button");
        b.className = "routeRow";
        b.innerHTML =
          "<span><b>" +
          esc(name) +
          "</b><small>" +
          fmt.format(eta * 1000) +
          "</small></span>" +
          (reading
            ? art(reading.weather_code, reading.is_day) +
              "<span>" +
              temperature(reading.temperature_2m) +
              " · " +
              pct(reading.precipitation_probability) +
              " <small>" +
              condition(reading.weather_code, reading.is_day) +
              " · " +
              Math.round(reading.wind_speed_10m) +
              " km/h</small></span>"
            : "No forecast");
        b.onclick = () => {
          map.setView([p.lat, p.lon], 10);
          panel.scrollIntoView({ block: "nearest" });
        };
        summary.append(b);
      });
    } catch (e) {
      summary.innerHTML =
        "<p>" +
        (e.message === "range"
          ? "Arrival is beyond the forecast window."
          : "Route or forecast unavailable. Try nearby road-connected cities or retry shortly.") +
        "</p>";
    } finally {
      run.disabled = false;
    }
  };
}
