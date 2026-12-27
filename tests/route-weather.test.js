// Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '../public/js', f), 'utf8');
function app(fetch) {
  return new Function('fetch', 'localStorage',
    ['utils.js', 'search.js', 'routing.js', 'weather.js', 'route-weather.js', 'eta.js'].map(read).join('\n') +
    '\nreturn { Utils, SearchModule, WeatherModule, RouteWeather, ETAModule };')(fetch, {});
}

const HOUR = 3600e3;
const START = Date.UTC(2026, 0, 4, 6); // a Sunday, 6 AM UTC: no traffic estimate before 10
const forecast = (code, utcOffset = 0) => ({
  time: Array.from({ length: 48 }, (_, h) => START + h * HOUR),
  weatherCode: Array.from({ length: 48 }, (_, h) => code(h)),
  temperature: Array(48).fill(-3),
  utcOffset,
});
// 100 km, two hours, a sample every 25 km
const route = { duration: 7200, distance: 100000 };
const samples = (code) => [0, 25, 50, 75, 100].map((km, i) => ({
  lat: 40, lng: i, cumulativeDistance: km * 1000, hourly: forecast((h) => code(h, km)),
}));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1, `${a} is not ${b}`);

test('clear weather adds nothing', () => {
  const p = app().RouteWeather.plan(samples(() => 0), route, new Date(START));
  near(p.adjustedDuration, 7200);
  assert.equal(p.worstCondition, null);
});

test('steady snow slows the whole drive', () => {
  near(app().RouteWeather.plan(samples(() => 73), route, new Date(START)).weatherAdjustedDuration, 7200 / 0.7);
});

test('weather counts at the hour you reach it', () => {
  const { RouteWeather } = app();
  // Snow everywhere, but only from hour 4: a drive starting now is home by then
  const s = samples((h) => (h >= 4 ? 75 : 0));
  near(RouteWeather.plan(s, route, new Date(START)).weatherAdjustedDuration, 7200);
  assert.ok(RouteWeather.plan(s, route, new Date(START + 3 * HOUR)).weatherAdjustedDuration > 8000);
});

test('finds the soonest good time to leave', () => {
  const { RouteWeather, ETAModule } = app();
  const o = RouteWeather.departures(samples((h) => (h < 5 ? 75 : 0)), route, new Date(START));
  assert.equal(o.slots.length, 24);
  assert.equal(o.best.time.getTime(), START + 5 * HOUR);
  assert.match(ETAModule.departureAdvice(o), /^Leave at .+ to save about 1h 40m$/);
});

test("doesn't tell you to wait when waiting won't help", () => {
  const { RouteWeather } = app();
  assert.equal(RouteWeather.departures(samples(() => 73), route, new Date(START)).best, null);
  assert.equal(RouteWeather.departures(samples((h) => (h > 3 ? 75 : 0)), route, new Date(START)).best, null);
});

test('mid-trip, only what is left counts', () => {
  const p = app().RouteWeather.plan(samples(() => 0), route, new Date(START), 60000);
  near(p.adjustedDuration, 2880);
  assert.equal(p.timeline.length, 3);
});

test('past the end of the forecast it says so', () => {
  const { RouteWeather } = app();
  assert.equal(RouteWeather.plan(samples(() => 75), route, new Date(START + 100 * HOUR)).weatherUnavailable, true);
  assert.equal(RouteWeather.plan(samples(() => 0), route, new Date(START + 47 * HOUR)).weatherPartial, true);
});

test('traffic goes by the local hour', () => {
  const { Utils } = app();
  const monday5pmUtc = Date.UTC(2026, 0, 5, 17);
  assert.equal(Utils.getTrafficMultiplier(monday5pmUtc, 0), 1.38);
  assert.equal(Utils.getTrafficMultiplier(monday5pmUtc, -8 * 3600), 1.12); // 9 AM in California
});

test('one request covers every point, with absolute times', async () => {
  const calls = [];
  const one = (offset) => ({ utc_offset_seconds: offset, hourly: { time: [START / 1000], weather_code: [71], temperature_2m: [-2] } });
  const { WeatherModule } = app(async (u) => { calls.push(new URL(u)); return { ok: true, json: async () => [one(-28800), one(-21600)] }; });
  const got = await WeatherModule.fetchWeatherForPoints([{ lat: 39, lng: -119 }, { lat: 41, lng: -87 }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get('latitude'), '39.0000,41.0000');
  assert.equal(got[1].utcOffset, -21600);
  assert.equal(WeatherModule.getConditionAtTime(got[0], START).label, 'Light snow');
});

test('the route is coloured without gaps', () => {
  const { RouteWeather } = app();
  const coords = Array.from({ length: 11 }, (_, i) => [0, i / 10]);
  const timeline = ['clear', 'snow', 'clear'].map((cssClass, i) => ({ cumulativeDistance: i * 55597, condition: { cssClass } }));
  const segs = RouteWeather.colorSegments(coords, timeline);
  assert.deepEqual(segs.map((s) => s.color), ['#f1f0ec', '#b9a5f7', '#f1f0ec']);
  for (let i = 1; i < segs.length; i++) assert.deepEqual(segs[i].coords[0], segs[i - 1].coords.at(-1));
});

test('search falls back when Photon is down', async () => {
  const { SearchModule } = app(async (u) => {
    if (u.includes('photon')) throw new TypeError('network');
    return { ok: true, json: async () => [{ name: 'Reno', display_name: 'Reno, Nevada', lat: '39.5', lon: '-119.8' }] };
  });
  assert.equal((await SearchModule.geocode('reno'))[0].name, 'Reno');
});

test('durations never read 1h 60m', () => {
  assert.equal(app().Utils.formatDuration(7190), '2h');
});

test('a clear night gets a moon, and snow at night is still snow', () => {
  const { WeatherModule } = app();
  const at = (code, day) => WeatherModule.getConditionAtTime({ ...forecast(() => code), isDay: Array(48).fill(day) }, START).icon;
  assert.deepEqual([at(0, 1), at(0, 0), at(75, 0)], ['clear', 'night', 'snow']);
});
