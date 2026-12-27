/**
 * app.js — Orchestrator: state, bootstrap, route flow
 */
const App = (() => {

  // App state
  const state = {
    origin: null,       // { lat, lng, name }
    destination: null,   // { lat, lng, name }
    route: null,         // from RoutingModule
    forecast: null,      // weather samples along the route
    forecastAt: 0,
    routeWeather: null,  // the plan for the chosen departure time
    departureTime: new Date(),
    hasGps: false,
  };

  const FORECAST_MAX_AGE_MS = 30 * 60 * 1000;

  async function init() {
    try {
      // 1. Init map
      const map = MapModule.init('map');

      // 2. Init radar and show by default
      RadarModule.init(map);
      RadarModule.show();

      // 3. Init UI
      UI.init({
        onResult: handleSearchResult,
        onClear: handleClearRoute,
        onDeparture: handleDepartureChange,
      });
      UI.setRefreshDisplay(refreshDisplay);

      // 4. Wire up top bar buttons
      document.getElementById('btn-radar').addEventListener('click', () => RadarModule.toggle());
      document.getElementById('btn-locate').addEventListener('click', handleLocate);
      document.getElementById('btn-sample').addEventListener('click', showSample);
      document.getElementById('btn-share').addEventListener('click', handleShareToggle);
      document.getElementById('btn-stop-tracking').addEventListener('click', handleStopTracking);

      // 6. Tap-on-map to set origin/destination
      setupMapTap(map);

      // 7. Get current location
      try {
        const pos = await GeoModule.getCurrentPosition();
        state.hasGps = true;
        GeoModule.showDot(map);
        GeoModule.watchPosition();
        state.origin = here(pos);
        UI.setFromText('your location');
        MapModule.flyTo(pos.lat, pos.lng, 12);
      } catch {
        state.hasGps = false;
        if (!state.origin) UI.setFromText('');
      }

      // 8. Check for incoming share link (?track=TOKEN)
      const incomingToken = ShareModule.getIncomingToken();
      if (incomingToken) {
        history.replaceState({}, '', location.pathname); // clean URL
        startTracking(incomingToken);
      }

      // 8. Register service worker
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
      }
    } catch (err) {
      console.error('[WM] INIT FAILED:', err);
    }
  }

  function here(pos) {
    return { lat: pos.lat, lng: pos.lng, name: 'Your location', isHere: true };
  }

  /** A winter drive over the Sierra, for anyone who wants to look before typing. */
  async function showSample() {
    state.origin = { lat: 39.5296, lng: -119.8138, name: 'Reno', isSample: true };
    state.destination = { lat: 38.5816, lng: -121.4944, name: 'Sacramento' };
    UI.setFromText('Reno');
    UI.setToText('Sacramento');
    await computeRoute();
  }

  async function handleLocate() {
    try {
      const pos = await GeoModule.getCurrentPosition();
      state.hasGps = true;
      const map = MapModule.getMap();
      GeoModule.showDot(map);
      state.origin = here(pos);
      UI.setFromText('your location');
      MapModule.flyTo(pos.lat, pos.lng, 14);

      // If destination already set, auto-route
      if (state.destination && !state.route) {
        await computeRoute();
      }
    } catch {
      UI.toast('Couldn’t get your location');
    }
  }

  async function handleSearchResult(field, result) {
    if (field === 'to') {
      state.destination = { lat: result.lat, lng: result.lng, name: result.name };
      MapModule.setDestMarker(result.lat, result.lng, result.name);

      // If no origin set, try GPS (only if it worked before), otherwise prompt
      if (!state.origin) {
        if (state.hasGps) {
          try {
            const pos = await GeoModule.getCurrentPosition();
            state.origin = here(pos);
            UI.setFromText('your location');
          } catch {
            state.hasGps = false;
          }
        }
        if (!state.origin) {
          MapModule.flyTo(result.lat, result.lng, 13);
          UI.askForStart();
          return;
        }
      }

      await computeRoute();
    } else if (field === 'from') {
      state.origin = { lat: result.lat, lng: result.lng, name: result.name };
      MapModule.setOriginMarker(result.lat, result.lng, result.name);

      if (state.destination) {
        await computeRoute();
      } else {
        MapModule.flyTo(result.lat, result.lng, 13);
        UI.toast('Now choose a destination');
      }
    }
  }

  async function computeRoute() {
    if (!state.origin || !state.destination) {
      return;
    }

    UI.showRoutePanel();
    state.departureTime = UI.getDepartureTime();

    try {
      // 1. Get route from OSRM
      state.route = await RoutingModule.getRoute(state.origin, state.destination);

      // 2. Show on map immediately with base color
      MapModule.drawRoute([{ coords: state.route.rawCoords, color: RouteWeather.COLORS.unknown }]);
      MapModule.setOriginMarker(state.origin.lat, state.origin.lng, state.origin.name);
      MapModule.setDestMarker(state.destination.lat, state.destination.lng, state.destination.name);
      MapModule.fitToRoute(state.route.rawCoords, UI.coveredArea());

      // 3. Show basic route info while weather loads
      UI.setMapsLink(mapsLink());
      UI.updateRouteInfo({
        eta: Utils.formatDuration(state.route.duration),
        distance: Utils.formatDistance(state.route.distance),
        delta: 'Checking the weather…',
        deltaClass: 'clear',
      });

      // 4. Weather along the route, then everything that depends on it
      state.forecast = null;
      await updateForecast();
      showPlan();

    } catch (err) {
      console.error('Route error:', err);
      state.route = null;
      state.forecast = null;
      MapModule.clearRoute();
      UI.hideRoutePanel();
      UI.toast('Couldn’t find a route between those places');
    }
  }

  /** The same trip in the phone's own maps app, which is better at giving directions. */
  function mapsLink() {
    const at = (p) => `${p.lat},${p.lng}`;
    const from = state.origin.isHere ? '' : at(state.origin); // empty means wherever they are
    const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
    const params = apple
      ? { ...(from && { saddr: from }), daddr: at(state.destination), dirflg: 'd' }
      : { api: 1, ...(from && { origin: from }), destination: at(state.destination), travelmode: 'driving' };
    return `${apple ? 'https://maps.apple.com/' : 'https://www.google.com/maps/dir/'}?${new URLSearchParams(params)}`;
  }

  /** Fetch the forecast if there's none or it's getting old. An old one beats nothing. */
  async function updateForecast() {
    if (state.forecast && Date.now() - state.forecastAt < FORECAST_MAX_AGE_MS) return;
    const route = state.route;
    try {
      const forecast = await RouteWeather.load(route);
      if (route !== state.route) return; // a newer route replaced this one meanwhile
      state.forecast = forecast;
      state.forecastAt = Date.now();
      const options = RouteWeather.departures(forecast, route);
      UI.renderDepartures(options, ETAModule.departureAdvice(options));
    } catch (err) {
      console.warn('Weather fetch failed:', err);
    }
  }

  /** Work out the trip for the chosen departure time and show it. */
  function showPlan() {
    if (!state.route) return;
    const plan = state.forecast && RouteWeather.plan(state.forecast, state.route, state.departureTime);
    state.routeWeather = plan;

    if (!plan || plan.weatherUnavailable) {
      MapModule.drawRoute([{ coords: state.route.rawCoords, color: RouteWeather.COLORS.unknown }]);
      UI.updateRouteInfo({
        eta: Utils.formatDuration(state.route.duration),
        distance: Utils.formatDistance(state.route.distance),
        delta: plan ? 'No forecast for that time' : 'Weather unavailable',
        deltaClass: 'unknown',
      });
      UI.renderWeather([]);
      UI.renderDirections(ETAModule.formatRouteDisplay({ timeline: [] }, state.route).directionSteps);
    } else {
      const display = ETAModule.formatRouteDisplay(plan, state.route);
      MapModule.drawRoute(RouteWeather.colorSegments(state.route.rawCoords, plan.timeline));
      MapModule.drawBadges(ETAModule.mapBadges(plan.timeline));
      UI.updateRouteInfo(display);
      UI.renderWeather(display.timelinePoints);
      UI.renderDirections(display.directionSteps);
    }
    UI.markDeparture(state.departureTime);
  }

  async function handleDepartureChange(newTime) {
    state.departureTime = newTime;
    if (!state.route) return;
    showPlan(); // instant, from the forecast we have
    const had = state.forecastAt;
    await updateForecast();
    if (state.forecastAt !== had) showPlan();
  }

  function refreshDisplay() {
    if (state.route) showPlan();
  }

  // --- Tap-on-map ---

  function setupMapTap(map) {
    map.on('click', async (e) => {
      const { lat, lng } = e.latlng;
      const coordName = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

      // Determine what this tap sets
      const isSettingOrigin = !state.origin;

      if (isSettingOrigin) {
        state.origin = { lat, lng, name: coordName };
        UI.setFromText(coordName);
        MapModule.setOriginMarker(lat, lng, coordName);
        // If destination already set (from search), auto-route
        if (state.destination) {
          await computeRoute();
        } else {
          UI.toast('Now tap your destination');
        }
      } else {
        state.destination = { lat, lng, name: coordName };
        UI.setToText(coordName);
        MapModule.setDestMarker(lat, lng, coordName);
        await computeRoute();
      }

      // Reverse geocode in background to update the name
      SearchModule.reverseGeocode(lat, lng).then((resolved) => {
        if (!resolved) return;
        if (isSettingOrigin && state.origin && state.origin.lat === lat) {
          state.origin.name = resolved;
          UI.setFromText(resolved);
        } else if (!isSettingOrigin && state.destination && state.destination.lat === lat) {
          state.destination.name = resolved;
          UI.setToText(resolved);
        }
      });
    });
  }

  function handleClearRoute() {
    state.destination = null;
    state.route = null;
    state.forecast = null;
    state.routeWeather = null;

    MapModule.clearRoute();
    MapModule.clearMarkers();
    UI.hideRoutePanel();
    UI.setToText('');

    const pos = GeoModule.getPosition();
    if (pos && (state.origin?.isSample || state.origin?.isHere)) {
      state.origin = here(pos);
      UI.setFromText('your location');
      GeoModule.showDot(MapModule.getMap());
      MapModule.flyTo(pos.lat, pos.lng, 12);
    } else if (state.origin?.isSample) {
      state.origin = null;
      UI.setFromText('');
    }
  }

  // ── Share (outbound) ─────────────────────────────────────────
  async function handleShareToggle() {
    if (ShareModule.isSharing()) {
      await ShareModule.stopSharing();
      document.getElementById('btn-share').setAttribute('aria-pressed', 'false');
      UI.toast('Stopped sharing your location');
      return;
    }

    if (!state.hasGps) {
      UI.toast('Allow location access to share where you are');
      return;
    }

    const shareUrl = await ShareModule.startSharing(() => GeoModule.getPosition());
    document.getElementById('btn-share').setAttribute('aria-pressed', 'true');

    const result = await ShareModule.sendShareSheet(shareUrl);
    if (result === 'copied') UI.toast('Link copied. Send it to share your live location');
    else if (result === 'cancelled') {
      await ShareModule.stopSharing();
      document.getElementById('btn-share').setAttribute('aria-pressed', 'false');
    }
  }

  // ── Track (inbound) ──────────────────────────────────────────
  let trackedMarker = null;

  function startTracking(token) {
    document.getElementById('tracking-banner').classList.remove('hidden');
    UI.showWelcome(false);
    ShareModule.startTracking(token, handleTrackUpdate);
  }

  function handleTrackUpdate(pos, status) {
    const map = MapModule.getMap();
    if (!map) return;

    if (!pos || status === 'expired') {
      UI.toast('Live location ended');
      handleStopTracking();
      return;
    }

    const ago = Math.round((Date.now() / 1000) - pos.updated_at);
    document.getElementById('tracking-label').textContent =
      ago < 10 ? 'Live location' : `Updated ${ago}s ago`;

    if (!trackedMarker) {
      trackedMarker = L.marker([pos.lat, pos.lng], { icon: MapModule.dot('tracked'), zIndexOffset: 900 }).addTo(map);
    } else {
      trackedMarker.setLatLng([pos.lat, pos.lng]);
    }

    if (!state.hasGps) MapModule.flyTo(pos.lat, pos.lng, 15);
  }

  function handleStopTracking() {
    ShareModule.stopTracking();
    document.getElementById('tracking-banner').classList.add('hidden');
    UI.showWelcome(!state.route);
    if (trackedMarker) {
      MapModule.getMap()?.removeLayer(trackedMarker);
      trackedMarker = null;
    }
  }

  // Boot
  document.addEventListener('DOMContentLoaded', init);

  return { state };
})();
