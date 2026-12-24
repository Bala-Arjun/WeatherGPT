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
  return { airBand, waypoints, arrival, sky };
})();
if (typeof module !== "undefined") module.exports = forecastTools;
