# WeatherMap

See the weather you'll drive through, and when to leave. A route planner with live radar and weather-adjusted ETAs. Built with vanilla JavaScript and Leaflet — no build step, no framework, no API keys required.

![WeatherMap](public/icons/icon-192.png)

---

## Features

**Navigation**
- Route planning with turn-by-turn directions (OSRM)
- Place search with proximity-biased autocomplete (Photon / Komoot)
- Tap the map to set origin or destination
- **Open in Maps** hands the trip to Apple or Google Maps for the drive itself

**Weather-Adjusted ETAs**
- Routes divided into sample points; Open-Meteo weather fetched at each
- Weather is read at the hour you'd reach each point, in absolute time, so crossing a time zone doesn't shift it
- Snow and rain are weighed by their chance: under 30% adds no delay, 30–60% is shown as possible and counts for half
- Speed factors per condition: storms 55–70%, snow 55–80%, rain 65–95%, fog 75–85%, clear 100%
- Color-coded route segments (white clear, blue rain, red heavy rain or storms, purple snow, gray fog)
- Weather list showing conditions along the full route
- **When to leave**: weather delay for each of the next 24 departure hours. Drag across the bars and the route, badges and ETA follow at once

**Radar**
- Animated radar overlay via RainViewer (the past two hours)
- Frame playback with timeline slider and time labels
- Auto-refreshes every 10 minutes

**PWA**
- Installs to home screen on iOS and Android
- Offline-capable: app shell, tiles, and cached routes available without network
- Network-first for live data (radar, routing, weather), cache-first for app shell

---

## Stack

| Concern | Solution |
|---------|----------|
| Map | [Leaflet v1.9.4](https://leafletjs.com) + OpenStreetMap tiles |
| Routing | [OSRM](http://project-osrm.org) (demo server) |
| Geocoding | [Photon by Komoot](https://photon.komoot.io) |
| Weather | [Open-Meteo](https://open-meteo.com) (free, no key) |
| Radar | [RainViewer](https://www.rainviewer.com/api.html) |
| Offline | Service worker (Cache API, `weathermap-v8`) |

No npm. No build step. All dependencies via CDN.

---

## Running

```bash
# Any static file server works
python3 -m http.server 8080 --directory public
# then open http://localhost:8080
```

Or just open `public/index.html` directly in a browser. The service worker requires a server origin for full PWA functionality.

---

## How the ETA Algorithm Works

1. Sample ~20 evenly-spaced points along the route (min 5km apart)
2. Fetch every point's hourly forecast in one request (Open-Meteo)
3. Map WMO weather codes to speed factors (0.55–1.0)
4. Drive the route on paper: each stretch is half in the weather of the point behind and half in the weather of the point ahead, at the hour you'd be there, with the delays so far included
5. Repeat step 4 for each of the next 24 hours to find the soonest departure with little weather delay. This needs no network, so it takes no noticeable time

The speed factors and the time-of-day traffic allowance are estimates, not measurements. Traffic is left out when picking a departure time.

Past the end of the 7-day forecast, the app says it has no forecast instead of guessing.

## Tests

```bash
node --test tests/*.test.js
```

---

## Project Structure

```
tests/              Checks for the drive calculation (Node, no packages)
server.py           Static files (public/ only) + live location relay
public/             Everything the browser loads
index.html          App shell
manifest.json       PWA manifest
sw.js               Service worker (offline + caching)
css/main.css        All styles; the weather colors are the only colors
fonts/              STIX Two Text (SIL Open Font License)
js/
├── app.js          Orchestrator — state, initialization, user flows
├── map.js          Leaflet setup, markers, route polylines
├── geo.js          HTML5 Geolocation wrapper
├── search.js       Photon geocoding + autocomplete
├── routing.js      OSRM route computation + step extraction
├── weather.js      Open-Meteo fetch + WMO code mapping
├── radar.js        RainViewer tile layer + playback
├── route-weather.js  Weather sampling + two-pass ETA adjustment
├── icons.js        The weather icons, one line-drawn set
├── eta.js          ETA formatting and display
├── ui.js           Search box, route panel, settings
└── utils.js        Polyline decoding, haversine, formatting
```

---

## License

MIT
