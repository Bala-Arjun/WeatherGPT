// Shared calculations for maps, route forecast times and air quality.
const forecastTools = (() => {
  const categories = [
    "Good",
    "Moderate",
    "Unhealthy for sensitive groups",
    "Unhealthy",
    "Very unhealthy",
    "Hazardous",
  ];
  function airBand(value) {
    if (!Number.isFinite(value) || value < 0) return null;
    const level = [50, 100, 150, 200, 300, Infinity].findIndex(
      (n) => value <= n,
    );
    return {
      level,
      label: categories[level],
      color: ["#16ac85", "#e6ad1b", "#f18637", "#e24e5a", "#885ec0", "#9d3458"][
        level
      ],
    };
  }
  function waypoints(route) {
    const path = route.geometry.coordinates,
      times = route.legs[0].annotation.duration;
    if (
      path.length < 2 ||
      path.length !== times.length + 1 ||
      !(route.duration > 0)
    )
      throw Error("Invalid route");
    const total = times.reduce((s, t) => s + t, 0);
    const count = Math.max(
      3,
      Math.min(7, 1 + Math.ceil(route.duration / 3600)),
    );
    let idx = 0,
      elapsed = 0;
    return Array.from({ length: count }, (_, i) => {
      const share = i / (count - 1),
        target = share * total;
      while (idx < times.length - 1 && elapsed + times[idx] < target) {
        elapsed += times[idx];
        idx++;
      }
      const ratio =
        i === count - 1 ? 1 : (target - elapsed) / (times[idx] || 1);
      const interp = (k) =>
        path[idx][k] + ratio * (path[idx + 1][k] - path[idx][k]);
      return {
        lat: interp(1),
        lon: interp(0),
        seconds: Math.round(share * route.duration),
      };
    });
  }
  function arrival(data, epoch) {
    const hours = data.hourly;
    const i = hours.time.findIndex(
      (t, j) => epoch >= t && epoch < (hours.time[j + 1] ?? t + 3600),
    );
    if (i < 0) return null;
    return Object.fromEntries(Object.entries(hours).map(([k, v]) => [k, v[i]]));
  }
  function sky(code, day) {
    if (code >= 95) return "storm";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
    if (code >= 51) return "rain";
    return !day ? "night" : code >= 3 ? "cloudy" : "clear";
  }
  function resolveQuery(parsed, previous, text, weather) {
    const q = { ...parsed };
    const dates = weather.daily.time;
    const now = Number(weather.current.time.slice(11, 13));
    if (
      q.follow &&
      q.intent === "general" &&
      ["wind", "humidity", "uv", "sun", "plan", "rain", "air"].includes(
        previous.intent,
      ) &&
      !/weather|temperature|మౌసమ్|मौसम|వాతావరణం|ఉష్ణోగ్రత|तापमान/i.test(text)
    )
      q.intent = previous.intent;
    if (q.offset != null) {
      q.day = Math.floor((now + q.offset) / 24);
      q.hour = (now + q.offset) % 24;
    } else if (q.weekday != null) {
      q.day = dates.findIndex(
        (date) =>
          (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7 === q.weekday,
      );
    } else if (
      q.day == null &&
      q.follow &&
      previous.date &&
      !q.current &&
      !q.window &&
      !q.weekend
    ) {
      q.day = dates.indexOf(previous.date);
    }
    if (
      q.day < 0 ||
      q.day >= dates.length ||
      now + (q.window || 0) > weather.hourly.time.length
    )
      q.intent = "range";
    if (q.intent !== "range") q.date = dates[q.day ?? 0];
    return q;
  }
  function matchingHours(q, times, current) {
    const first = times.findIndex(
      (t) => t.slice(0, 13) === current.slice(0, 13),
    );
    if (first < 0) return [];
    const slots = [];
    for (let i = first; i < times.length; i++) {
      const t = times[i],
        hour = Number(t.slice(11, 13));
      if (q.window) {
        if (i >= first + q.window) break;
      } else if (q.weekend) {
        if (
          ![0, 6].includes(new Date(t.slice(0, 10) + "T12:00:00Z").getUTCDay())
        )
          continue;
      } else if (t.slice(0, 10) !== q.date) continue;
      if (
        q.hour != null
          ? hour !== q.hour
          : q.period != null &&
            (hour < [6, 12, 17, 20][q.period] ||
              hour >= [12, 17, 20, 24][q.period])
      )
        continue;
      slots.push(i);
    }
    return slots;
  }
  function rainTimeline(hourly, first) {
    const hours = hourly.time.slice(first, first + 24).map((time, i) => {
      const value = hourly.precipitation_probability[first + i];
      return {
        time,
        chance:
          Number.isFinite(value) && value >= 0 && value <= 100 ? value : null,
      };
    });
    const periods = [];
    let peak = null;
    for (const [i, h] of hours.entries()) {
      if (h.chance == null) continue;
      if (!peak || h.chance > peak.chance) peak = h;
      if (h.chance >= 50) {
        if (periods.at(-1)?.last === i - 1) periods.at(-1).last = i;
        else periods.push({ first: i, last: i });
      }
    }
    return { hours, peak, periods };
  }
  return {
    airBand,
    waypoints,
    arrival,
    sky,
    resolveQuery,
    matchingHours,
    rainTimeline,
  };
})();
if (typeof module !== "undefined") module.exports = forecastTools;
