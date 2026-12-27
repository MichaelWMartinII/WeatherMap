/**
 * weather.js — Open-Meteo forecast fetching and WMO code mapping
 */
const WeatherModule = (() => {

  const BASE_URL = 'https://api.open-meteo.com/v1/forecast';

  /**
   * WMO Weather Code → condition info
   * See: https://open-meteo.com/en/docs#weathervariables
   */
  const WMO_MAP = {
    0:  { label: 'Clear',           icon: 'clear', speedFactor: 1.0,  cssClass: 'clear' },
    1:  { label: 'Mostly clear',    icon: 'clear', speedFactor: 1.0,  cssClass: 'clear' },
    2:  { label: 'Partly cloudy',   icon: 'cloud', speedFactor: 1.0,  cssClass: 'clear' },
    3:  { label: 'Overcast',        icon: 'cloud', speedFactor: 1.0,  cssClass: 'clear' },
    45: { label: 'Fog',             icon: 'fog', speedFactor: 0.85, cssClass: 'fog' },
    48: { label: 'Freezing fog',    icon: 'fog', speedFactor: 0.75, cssClass: 'fog' },
    51: { label: 'Light drizzle',   icon: 'rain', speedFactor: 0.95, cssClass: 'rain' },
    53: { label: 'Drizzle',         icon: 'rain', speedFactor: 0.93, cssClass: 'rain' },
    55: { label: 'Dense drizzle',   icon: 'rain', speedFactor: 0.90, cssClass: 'rain' },
    56: { label: 'Freezing drizzle',icon: 'rain', speedFactor: 0.70, cssClass: 'heavy' },
    57: { label: 'Heavy freezing drizzle',icon: 'rain', speedFactor: 0.65, cssClass: 'heavy' },
    61: { label: 'Light rain',      icon: 'rain', speedFactor: 0.93, cssClass: 'rain' },
    63: { label: 'Rain',            icon: 'rain', speedFactor: 0.85, cssClass: 'rain' },
    65: { label: 'Heavy rain',      icon: 'heavy', speedFactor: 0.75, cssClass: 'heavy' },
    66: { label: 'Freezing rain',   icon: 'rain', speedFactor: 0.65, cssClass: 'heavy' },
    67: { label: 'Heavy freezing rain',  icon: 'heavy', speedFactor: 0.55, cssClass: 'heavy' },
    71: { label: 'Light snow',      icon: 'snow', speedFactor: 0.80, cssClass: 'snow' },
    73: { label: 'Snow',            icon: 'snow', speedFactor: 0.70, cssClass: 'snow' },
    75: { label: 'Heavy snow',      icon: 'snow', speedFactor: 0.55, cssClass: 'snow' },
    77: { label: 'Snow grains',     icon: 'snow', speedFactor: 0.75, cssClass: 'snow' },
    80: { label: 'Light showers',   icon: 'rain', speedFactor: 0.90, cssClass: 'rain' },
    81: { label: 'Showers',         icon: 'rain', speedFactor: 0.80, cssClass: 'rain' },
    82: { label: 'Heavy showers',   icon: 'heavy', speedFactor: 0.70, cssClass: 'heavy' },
    85: { label: 'Snow showers',    icon: 'snow', speedFactor: 0.70, cssClass: 'snow' },
    86: { label: 'Heavy snow showers',icon: 'snow', speedFactor: 0.55, cssClass: 'snow' },
    95: { label: 'Thunderstorm',    icon: 'storm', speedFactor: 0.70, cssClass: 'storm' },
    96: { label: 'Thunderstorm with hail', icon: 'storm', speedFactor: 0.60, cssClass: 'storm' },
    99: { label: 'Thunderstorm with hail', icon: 'storm', speedFactor: 0.55, cssClass: 'storm' },
  };

  const NO_FORECAST = { label: 'No forecast', icon: 'unknown', speedFactor: 1.0, cssClass: 'unknown' };
  const MAX_GAP_MS = 90 * 60 * 1000; // further than this from any hour we have: say so, don't guess

  /**
   * Look up condition from WMO code
   */
  function weatherCodeToCondition(code) {
    return WMO_MAP[code] || NO_FORECAST;
  }

  /**
   * Fetch hourly forecasts for several points in one request.
   * points: [{ lat, lng }]
   * Returns, in the same order: [{ time: [ms], weatherCode, temperature, isDay, utcOffset }]
   * Times are absolute, so a drive that crosses time zones reads the right hour.
   */
  async function fetchWeatherForPoints(points) {
    if (!points || points.length === 0) return [];

    const params = new URLSearchParams({
      latitude: points.map((p) => p.lat.toFixed(4)).join(','),
      longitude: points.map((p) => p.lng.toFixed(4)).join(','),
      hourly: 'weather_code,temperature_2m,is_day',
      forecast_days: '7',
      timezone: 'auto',
      timeformat: 'unixtime',
    });

    const url = `${BASE_URL}?${params}`;
    const res = await fetch(url).catch(async () => {
      await new Promise((r) => setTimeout(r, 800)); // a dropped connection is worth one more try
      return fetch(url);
    });
    if (!res.ok) throw new Error(`Open-Meteo error: ${res.status}`);

    const data = [].concat(await res.json()); // one point comes back as a bare object
    if (data.length !== points.length) throw new Error('Open-Meteo returned the wrong number of points');
    return data.map((d) => ({
      time: d.hourly.time.map((t) => t * 1000),
      weatherCode: d.hourly.weather_code,
      temperature: d.hourly.temperature_2m,
      isDay: d.hourly.is_day,
      utcOffset: d.utc_offset_seconds,
    }));
  }

  /**
   * Weather at a point at a given time (ms or Date)
   */
  function getConditionAtTime(hourly, targetTime) {
    const target = Number(targetTime);
    let best = -1;
    let bestGap = MAX_GAP_MS;
    hourly.time.forEach((t, i) => {
      const gap = Math.abs(t - target);
      if (gap < bestGap) { bestGap = gap; best = i; }
    });
    if (best < 0) return NO_FORECAST;

    const condition = weatherCodeToCondition(hourly.weatherCode[best]);
    const dark = hourly.isDay?.[best] === 0;
    return {
      ...condition,
      icon: dark && condition.icon === 'clear' ? 'night' : condition.icon,
      temperature: hourly.temperature[best],
      weatherCode: hourly.weatherCode[best],
    };
  }

  return {
    fetchWeatherForPoints,
    weatherCodeToCondition,
    getConditionAtTime,
    WMO_MAP,
  };
})();
