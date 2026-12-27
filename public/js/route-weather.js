/**
 * route-weather.js — What the weather does to a drive.
 *
 * load()       samples the route and fetches one forecast per sample (one request)
 * plan()       drives the route on paper from a given departure time
 * departures() does that for each of the next 24 hours, to find a good time to leave
 *
 * Only load() touches the network, so trying another departure time is instant.
 */
const RouteWeather = (() => {

  const TARGET_SAMPLES = 20;
  const MIN_SAMPLE_DISTANCE = 5000; // 5 km

  // The same colours as in main.css
  const COLORS = {
    clear: '#f1f0ec',
    fog: '#a3abb3',
    rain: '#6cb0ea',
    heavy: '#ec6f55',
    snow: '#b9a5f7',
    storm: '#ec6f55',
    unknown: '#a9a8a3',
  };

  /**
   * route: { rawCoords: [[lat,lng], ...], distance }
   * Returns: [{ lat, lng, cumulativeDistance, hourly }]
   */
  async function load(route) {
    const interval = Math.max(MIN_SAMPLE_DISTANCE, route.distance / TARGET_SAMPLES);
    const points = Utils.samplePointsAlongRoute(route.rawCoords, interval);
    const forecasts = await WeatherModule.fetchWeatherForPoints(points);
    return points.map((pt, i) => ({ ...pt, hourly: forecasts[i] }));
  }

  /**
   * Drive the route on paper. Each stretch between two samples is driven half in
   * the first one's weather and half in the second's, at the hour you'd be there.
   *
   * startAt: metres already driven, for recalculating mid-trip.
   */
  function plan(samples, route, departure, startAt = 0) {
    const total = samples.length ? samples[samples.length - 1].cumulativeDistance : 0;
    const pace = total > 0 ? route.duration / total : 0; // seconds per metre
    const stops = remaining(samples, startAt);

    let now = departure.getTime();
    let baseline = 0;
    let weather = 0;
    let withTraffic = 0;
    const timeline = [];

    stops.forEach((stop, i) => {
      if (i > 0) {
        const prev = stops[i - 1];
        const half = (stop.cumulativeDistance - prev.cumulativeDistance) * pace / 2;
        const traffic = Utils.getTrafficMultiplier(now, prev.hourly.utcOffset);
        const first = half / timeline[i - 1].condition.speedFactor;
        const there = WeatherModule.getConditionAtTime(stop.hourly, now + (first + half) * traffic * 1000);
        const seconds = first + half / there.speedFactor;
        baseline += half * 2;
        weather += seconds;
        withTraffic += seconds * traffic;
        now += seconds * traffic * 1000;
      }
      timeline.push({
        lat: stop.lat,
        lng: stop.lng,
        cumulativeDistance: stop.cumulativeDistance,
        arrivalTime: new Date(now),
        condition: WeatherModule.getConditionAtTime(stop.hourly, now),
      });
    });

    const known = timeline.filter((pt) => pt.condition.cssClass !== 'unknown');
    const worst = known.reduce((a, pt) => (!a || pt.condition.speedFactor < a.speedFactor ? pt.condition : a), null);

    return {
      timeline,
      baselineDuration: baseline,
      weatherAdjustedDuration: weather,
      adjustedDuration: withTraffic,
      worstCondition: worst && worst.speedFactor < 1 ? worst : null,
      weatherUnavailable: known.length === 0,
      weatherPartial: known.length > 0 && known.length < timeline.length,
    };
  }

  /** The samples still ahead, starting from where you are now. */
  function remaining(samples, startAt) {
    if (startAt <= 0) return samples;
    const next = samples.findIndex((s) => s.cumulativeDistance > startAt);
    if (next < 1) return samples.slice(-1);
    const a = samples[next - 1];
    const b = samples[next];
    const f = (startAt - a.cumulativeDistance) / (b.cumulativeDistance - a.cumulativeDistance);
    return [{
      lat: a.lat + f * (b.lat - a.lat),
      lng: a.lng + f * (b.lng - a.lng),
      cumulativeDistance: startAt,
      hourly: f < 0.5 ? a.hourly : b.hourly,
    }, ...samples.slice(next)];
  }

  /**
   * Weather delay for leaving now and on each of the next hours.
   * Traffic is left out: it's only an estimate, so it shouldn't pick the time.
   * Returns: { slots: [{ time, delay, condition }], best }
   * best is the soonest slot close to the smallest delay, or null if waiting
   * wouldn't save at least 5 minutes.
   */
  function departures(samples, route, now = new Date(), count = 24) {
    const slots = [];
    for (let i = 0; i < count; i++) {
      const time = new Date(now);
      if (i > 0) time.setHours(now.getHours() + i, 0, 0, 0);
      const p = plan(samples, route, time);
      if (p.weatherUnavailable || p.weatherPartial) break;
      slots.push({
        time,
        delay: p.weatherAdjustedDuration - p.baselineDuration,
        condition: p.worstCondition,
      });
    }
    if (slots.length === 0) return { slots, best: null };
    const least = Math.min(...slots.map((s) => s.delay));
    const best = slots[0].delay - least >= 300 ? slots.find((s) => s.delay <= least + 120) : null;
    return { slots, best };
  }

  /** Split the route into coloured lines; the colour changes midway between samples. */
  function colorSegments(coords, timeline) {
    const segments = [];
    let t = 0;
    let dist = 0;

    coords.forEach((coord, i) => {
      if (i > 0) dist += Utils.haversineDistance(...coords[i - 1], ...coord);
      while (
        t < timeline.length - 1 &&
        dist > (timeline[t].cumulativeDistance + timeline[t + 1].cumulativeDistance) / 2
      ) t++;

      const color = COLORS[timeline[t]?.condition.cssClass] || COLORS.unknown;
      const last = segments[segments.length - 1];
      if (last && last.color === color) last.coords.push(coord);
      else segments.push({ color, coords: last ? [last.coords[last.coords.length - 1], coord] : [coord] });
    });

    return segments.filter((s) => s.coords.length > 1);
  }

  /** Neighbouring samples with the same kind of weather, as one stretch each. */
  function stretches(timeline) {
    const runs = [];
    for (const pt of timeline) {
      const last = runs[runs.length - 1];
      if (last && last[0].condition.cssClass === pt.condition.cssClass) last.push(pt);
      else runs.push([pt]);
    }
    return runs;
  }

  return { load, plan, departures, colorSegments, stretches, COLORS };
})();
