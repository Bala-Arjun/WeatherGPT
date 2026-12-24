const test = require("node:test");
const assert = require("node:assert/strict");
const tools = require("../static/forecast-tools.js");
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
