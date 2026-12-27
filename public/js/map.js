/**
 * map.js — Leaflet initialization, markers, polylines
 */
const MapModule = (() => {
  let map;
  let originMarker;
  let destMarker;
  let routePolylines = [];
  let badges = [];
  let badgeList = [];

  const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>';

  function init(containerId) {
    map = L.map(containerId, {
      zoomControl: false,
      zoomSnap: 0.25, // lets a route fill the space it has
      attributionControl: true,
    }).setView([39.8283, -98.5795], 5); // Center of US

    L.tileLayer(TILE_URL, {
      attribution: TILE_ATTR,
      maxZoom: 19,
      className: 'base-tiles',
    }).addTo(map);

    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');

    // Zoom control, clear of the search and radar bars
    L.control.zoom({ position: 'bottomright' }).addTo(map);

    map.on('zoomend', () => drawBadges(badgeList));

    return map;
  }

  function getMap() {
    return map;
  }

  /** kind: here, start, end or tracked */
  function dot(kind) {
    return L.divIcon({ className: `dot ${kind}`, iconSize: [18, 18] });
  }

  function setOriginMarker(lat, lng, label) {
    if (originMarker) map.removeLayer(originMarker);
    originMarker = L.marker([lat, lng], { icon: dot('start') }).addTo(map);
    if (label) originMarker.bindTooltip(textEl(label));
    return originMarker;
  }

  // Leaflet renders string tooltips as HTML; place names come from OpenStreetMap,
  // which anyone can edit, so hand Leaflet a text-only element instead.
  function textEl(text) {
    const span = document.createElement('span');
    span.textContent = String(text);
    return span;
  }

  function setDestMarker(lat, lng, label) {
    if (destMarker) map.removeLayer(destMarker);
    destMarker = L.marker([lat, lng], { icon: dot('end') }).addTo(map);
    if (label) destMarker.bindTooltip(textEl(label));
    return destMarker;
  }

  function clearMarkers() {
    if (originMarker) { map.removeLayer(originMarker); originMarker = null; }
    if (destMarker) { map.removeLayer(destMarker); destMarker = null; }
  }

  /**
   * Draw route with optional color-coded segments.
   * segments: [{ coords: [[lat,lng],...], color: '#hex' }]
   */
  function drawRoute(segments) {
    clearRoute();
    if (!segments || segments.length === 0) return;

    for (const seg of segments) {
      const line = L.polyline(seg.coords, {
        color: seg.color,
        weight: 5,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
      routePolylines.push(line);
    }
  }

  function clearRoute() {
    for (const line of routePolylines) {
      map.removeLayer(line);
    }
    routePolylines = [];
    drawBadges([]);
  }

  /** badges: [{ lat, lng, html, title, cssClass }] */
  function drawBadges(list) {
    badgeList = list;
    for (const b of badges) map.removeLayer(b);
    badges = withRoom(list).map((b) => L.marker([b.lat, b.lng], {
      icon: L.divIcon({ className: `weather-badge ${b.cssClass}`, html: `<span>${b.html}</span>`, iconSize: [0, 0] }),
      title: b.title,
      interactive: false,
    }).addTo(map));
  }

  /** Where badges would overlap at this zoom, keep the one that slows you most. */
  function withRoom(list) {
    const kept = [];
    for (const b of [...list].sort((a, c) => a.speedFactor - c.speedFactor)) {
      const at = map.latLngToContainerPoint([b.lat, b.lng]);
      if (kept.every((k) => Math.abs(k.at.x - at.x) > 78 || Math.abs(k.at.y - at.y) > 36)) kept.push({ b, at });
    }
    return kept.map((k) => k.b);
  }

  function fitToRoute(coords, covered) {
    if (!coords || coords.length === 0) return;
    const bounds = L.latLngBounds(coords);
    // Keep clear of the search bar and the route panel
    map.fitBounds(bounds, {
      paddingTopLeft: [40 + covered.left, covered.top],
      paddingBottomRight: [40, 24 + covered.bottom],
      maxZoom: 16,
    });
  }

  function flyTo(lat, lng, zoom) {
    map.flyTo([lat, lng], zoom || 14, { duration: 1 });
  }

  return {
    init,
    getMap,
    dot,
    setOriginMarker,
    setDestMarker,
    clearMarkers,
    drawRoute,
    drawBadges,
    clearRoute,
    fitToRoute,
    flyTo,
  };
})();
