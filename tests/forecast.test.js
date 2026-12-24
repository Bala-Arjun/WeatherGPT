const test = require("node:test");
const assert = require("node:assert/strict");
const tools = require("../static/forecast-tools.js");
const weather = require("../data/sample.json");
test("Follow-up uses the resolved Friday and retains the rain intent", () => {
  const friday = tools.resolveQuery(
    { intent: "rain", weekday: 4 },
    {},
    "Rain on Friday?",
    weather,
  );
  const follow = tools.resolveQuery(
    { intent: "general", follow: true, hour: 17 },
    friday,
    "What about 5 pm?",
    weather,
  );
  assert.equal(follow.date, "2026-12-25");
  assert.equal(follow.intent, "rain");
  assert.deepEqual(
    tools.matchingHours(follow, weather.hourly.time, weather.current.time),
    [41],
  );
  const explicit = tools.resolveQuery(
    { intent: "general", follow: true, day: 0 },
    friday,
    "What about today?",
    weather,
  );
  assert.equal(explicit.day, 0);
});
test("Relative times cross midnight without overrunning the forecast", () => {
  const late = { ...weather, current: { time: "2026-12-24T23:45" } };
  const q = tools.resolveQuery({ offset: 2 }, {}, "", late);
  assert.equal(q.day, 1);
  assert.equal(q.hour, 1);
  assert.deepEqual(
    tools.matchingHours({ window: 3 }, late.hourly.time, late.current.time),
    [23, 24, 25],
  );
  assert.equal(
    tools.resolveQuery({ offset: 145 }, {}, "", late).intent,
    "range",
  );
  assert.equal(
    tools.resolveQuery({ window: 146 }, {}, "", late).intent,
    "range",
  );
});
test("AQI matching isolates tomorrow and excludes elapsed hours", () => {
  const times = weather.hourly.time.slice(0, 48);
  const slots = tools.matchingHours(
    { date: weather.daily.time[1] },
    times,
    weather.current.time,
  );
  assert.equal(slots.length, 24);
  assert.equal(slots[0], 24);
  assert.deepEqual(
    tools.matchingHours(
      { date: weather.daily.time[0], hour: 8 },
      times,
      weather.current.time,
    ),
    [],
  );
});
test("Rain timeline covers 24 slots, separates gaps and highlights the peak", () => {
  const values = Array(48).fill(0);
  values.splice(22, 7, 49, 50, 62, null, 75, 43, 99);
  const series = {
    time: weather.hourly.time.slice(0, 48),
    precipitation_probability: values,
  };
  const { hours, periods, peak } = tools.rainTimeline(series, 4);
  assert.equal(hours.length, 24);
  assert.equal(peak.chance, 75);
  assert.equal(hours[21].chance, null);
  assert.deepEqual(periods, [
    { first: 19, last: 20 },
    { first: 22, last: 22 },
  ]);
  values.fill(null);
  assert.equal(tools.rainTimeline(series, 4).peak, null);
  values.fill(0);
  assert.equal(tools.rainTimeline(series, 4).peak.chance, 0);
});
test("Air quality band boundaries and missing data", () => {
  assert.deepEqual(
    [0, 50, 51, 100, 101, 150, 151, 201, 301].map(
      (v) => tools.airBand(v).level,
    ),
    [0, 0, 1, 1, 2, 2, 3, 4, 5],
  );
  assert.equal(tools.airBand(null), null);
});
test("Sample by time along the road instead of midpoint distance", () => {
  const route = {
    duration: 7200,
    geometry: {
      coordinates: [
        [0, 0],
        [1, 1],
        [3, 1],
      ],
    },
    legs: [{ annotation: { duration: [1800, 5400] } }],
  };
  const pts = tools.waypoints(route);
  assert.equal(pts.length, 3);
  assert.equal(pts[1].seconds, 3600);
  assert.equal(pts[1].lat, 1);
  assert.ok(Math.abs(pts[1].lon - 1.66666667) < 0.0001);
  assert.equal(pts[2].lon, 3);
});
test("Reject route without aligned segment times", () => {
  assert.throws(() =>
    tools.waypoints({
      duration: 60,
      geometry: {
        coordinates: [
          [1, 1],
          [2, 2],
        ],
      },
      legs: [{ annotation: { duration: [] } }],
    }),
  );
});
test("Forecast hour selection uses epoch time and rejects missing periods", () => {
  const data = { hourly: { time: [3600, 7200], temperature_2m: [22, 23] } };
  assert.equal(tools.arrival(data, 7199).temperature_2m, 22);
  assert.equal(tools.arrival(data, 7200).temperature_2m, 23);
  assert.equal(tools.arrival(data, 10800), null);
});
test("Weather scene follows WMO code and local day/night", () => {
  assert.deepEqual(
    [0, 3, 61, 73, 85, 95].map((c) => tools.sky(c, 1)),
    ["clear", "cloudy", "rain", "snow", "snow", "storm"],
  );
  assert.equal(tools.sky(0, 0), "night");
});
