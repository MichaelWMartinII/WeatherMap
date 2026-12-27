/**
 * geo.js — HTML5 Geolocation wrapper with blue dot
 */
const GeoModule = (() => {
  let currentPos = null;
  let locationDot = null;
  let accuracyCircle = null;

  function getCurrentPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation not supported'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          currentPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
          resolve(currentPos);
        },
        (err) => reject(err),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    });
  }

  function watchPosition() {
    if (!navigator.geolocation) return;
    navigator.geolocation.watchPosition(
      (pos) => {
        currentPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        updateDot();
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000 }
    );
  }

  function getPosition() {
    return currentPos;
  }

  function showDot(map) {
    if (!currentPos) return;
    const latlng = [currentPos.lat, currentPos.lng];

    if (!locationDot) {
      locationDot = L.marker(latlng, { icon: MapModule.dot('here'), zIndexOffset: 1000 }).addTo(map);
      accuracyCircle = L.circle(latlng, {
        radius: currentPos.accuracy,
        className: 'user-location-accuracy',
        interactive: false,
      }).addTo(map);
    }
  }

  function updateDot() {
    if (!currentPos) return;
    const latlng = [currentPos.lat, currentPos.lng];
    if (locationDot) locationDot.setLatLng(latlng);
    if (accuracyCircle) {
      accuracyCircle.setLatLng(latlng);
      accuracyCircle.setRadius(currentPos.accuracy);
    }
  }

  return {
    getCurrentPosition,
    watchPosition,
    getPosition,
    showDot,
  };
})();
