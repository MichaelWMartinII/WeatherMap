/**
 * ui.js — The search box, the route panel and the settings.
 *
 * On a phone the panel slides up in steps: peek (time), half (+ when to leave), full.
 * On a wide screen it sits beside the map.
 */
const UI = (() => {

  // ── state ────────────────────────────────────────────────────
  let sheet, sheetHandle, sheetContent;
  let inputTo, inputFrom, searchDropdown, searchResults;
  let fromLabel, fromEditRow;
  let routeEta, routeDistance, weatherDelta;
  let weatherList, directionsList, departureInput, btnDepartNow;
  let btnClearRoute, openMaps, welcome;

  let snapLevel = -1; // -1=hidden, 0=peek, 1=half, 2=full
  let dragging  = false;
  let dragStartY = 0, dragStartTy = 0;

  let onSelectResult   = null;
  let onClearRoute     = null;
  let onDepartureChange = null;
  let _refreshDisplay   = null;

  // ── init ─────────────────────────────────────────────────────
  function init({ onResult, onClear, onDeparture }) {
    onSelectResult    = onResult;
    onClearRoute      = onClear;
    onDepartureChange = onDeparture;

    sheet          = document.getElementById('sheet');
    sheetHandle    = document.getElementById('sheet-handle');
    sheetContent   = document.getElementById('sheet-content');
    inputTo        = document.getElementById('input-to');
    inputFrom      = document.getElementById('input-from');
    searchDropdown = document.getElementById('search-dropdown');
    searchResults  = document.getElementById('search-results');
    fromLabel      = document.getElementById('from-label');
    fromEditRow    = document.getElementById('from-edit-row');
    routeEta       = document.getElementById('route-eta');
    routeDistance  = document.getElementById('route-distance');
    weatherDelta   = document.getElementById('weather-delta');
    weatherList    = document.getElementById('weather-list');
    directionsList = document.getElementById('directions-list');
    departureInput = document.getElementById('departure-time');
    btnDepartNow   = document.getElementById('btn-depart-now');
    openMaps       = document.getElementById('open-maps');
    welcome        = document.getElementById('welcome');
    btnClearRoute  = document.getElementById('btn-clear-route');

    setupSearch();
    setupSearchClear();
    setupFromChange();
    setupDrag();
    setupDepartureTime();
    setupClearRoute();
    setupSettings();
    new ResizeObserver(updateCovered).observe(welcome);
  }

  // ── sheet drag ───────────────────────────────────────────────
  const isWide = () => window.matchMedia('(min-width: 640px)').matches;

  // How far down to push the sheet, which is anchored to the bottom and as tall as its content
  function getSnapTy(level) {
    const vh = window.innerHeight;
    if (level < 0) return vh;
    if (level === 2 || isWide()) return 0;
    return Math.max(0, sheet.offsetHeight - (level === 0 ? peekHeight() : vh * 0.55));
  }

  const peekHeight = () => weatherDelta.offsetTop + weatherDelta.offsetHeight + 14;

  /** Lifts the map's credits clear of whichever panel is showing. */
  function updateCovered() {
    let px = 0;
    if (!isWide()) px = snapLevel >= 0 ? sheet.offsetHeight - getSnapTy(snapLevel) : welcome.offsetHeight;
    document.documentElement.style.setProperty('--covered', `${px}px`);
  }

  function showWelcome(on) {
    welcome.classList.toggle('hidden', !on);
    updateCovered();
  }

  /** Pixels of map the panel hides, so the route can be fitted beside it. */
  function coveredArea() {
    const top = document.getElementById('radar-controls').classList.contains('hidden') ? 110 : 165;
    return isWide() ? { top, left: 412, bottom: 0 } : { top, left: 0, bottom: window.innerHeight * 0.55 };
  }

  function applyTy(ty, animate) {
    sheet.style.transition = animate
      ? 'transform 0.38s cubic-bezier(0.25, 0.46, 0.45, 0.94)'
      : 'none';
    sheet.style.transform = `translateY(${ty}px)`;
    updateCovered();
  }

  function snapTo(level) {
    if (snapLevel === -1 && level >= 0) {
      // Was hidden — snap without animation first frame, then animate in
      sheet.classList.remove('hidden');
      sheet.style.transition = 'none';
      sheet.style.transform  = `translateY(${window.innerHeight}px)`;
      requestAnimationFrame(() => {
        snapLevel = level;
        applyTy(getSnapTy(level), true);
      });
    } else {
      snapLevel = level;
      if (level < 0) {
        applyTy(window.innerHeight, true);
        setTimeout(() => { if (snapLevel < 0) sheet.classList.add('hidden'); }, 380);
      } else {
        applyTy(getSnapTy(level), true);
      }
    }
  }

  function setupDrag() {
    // Content arrives after the sheet opens; keep the same part of it showing
    new ResizeObserver(() => { if (!dragging && snapLevel >= 0) applyTy(getSnapTy(snapLevel), false); }).observe(sheet);

    function onStart(e) {
      dragging = true;
      dragStartY  = e.touches ? e.touches[0].clientY : e.clientY;
      const matrix = new DOMMatrix(getComputedStyle(sheet).transform);
      dragStartTy = matrix.m42;
      sheet.style.transition = 'none';
      document.addEventListener('touchmove', onMove, { passive: false });
      document.addEventListener('mousemove', onMove);
      document.addEventListener('touchend', onEnd);
      document.addEventListener('mouseup', onEnd);
    }

    function onMove(e) {
      if (!dragging) return;
      e.preventDefault();
      const y  = e.touches ? e.touches[0].clientY : e.clientY;
      const dy = y - dragStartY;
      const ty = Math.max(0, dragStartTy + dy);
      sheet.style.transform = `translateY(${ty}px)`;
    }

    function onEnd(e) {
      if (!dragging) return;
      dragging = false;
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('mouseup', onEnd);

      const y  = e.changedTouches ? e.changedTouches[0].clientY : e.clientY;
      const dy = y - dragStartY;
      const matrix = new DOMMatrix(getComputedStyle(sheet).transform);
      const ty = matrix.m42;

      // Fast swipe
      let target = snapLevel;
      if (Math.abs(dy) > 50) {
        if (dy < 0) target = Math.min(snapLevel + 1, 2);
        else        target = Math.max(snapLevel - 1, 0);
      } else {
        // Find nearest snap
        let minDist = Infinity;
        [0, 1, 2].forEach((lvl) => {
          const d = Math.abs(ty - getSnapTy(lvl));
          if (d < minDist) { minDist = d; target = lvl; }
        });
      }

      snapLevel = target;
      applyTy(getSnapTy(target), true);
    }

    sheetHandle.addEventListener('touchstart', onStart, { passive: true });
    sheetHandle.addEventListener('mousedown', onStart);

    // Tapping peek area expands to half
    document.getElementById('sheet-peek').addEventListener('click', (e) => {
      if (e.target.closest('a, button')) return;
      if (snapLevel === 0) snapTo(1);
    });

    // Swiping up or scrolling anywhere on the panel opens it fully, not just the handle
    let swipeFrom = null;
    sheetContent.addEventListener('touchstart', (e) => {
      swipeFrom = e.target.closest('#leave-chart') ? null : e.touches[0].clientY;
    }, { passive: true });
    sheetContent.addEventListener('touchmove', (e) => {
      if (swipeFrom === null || snapLevel === 2 || swipeFrom - e.touches[0].clientY < 24) return;
      swipeFrom = null;
      snapTo(2);
    }, { passive: true });
    sheetContent.addEventListener('wheel', (e) => { if (e.deltaY > 0 && snapLevel < 2) snapTo(2); }, { passive: true });

    // Tabbing into a part that's below the screen's edge opens the panel fully
    sheetContent.addEventListener('focusin', (e) => {
      if (snapLevel < 2 && e.target.matches(':focus-visible') && !e.target.closest('#sheet-peek')) snapTo(2);
    });
  }

  // ── search ───────────────────────────────────────────────────
  function setupSearch() {
    const debouncedSearch = Utils.debounce(async (query, field) => {
      if (query.length < 2) {
        if (field === 'to' && !query) showSuggestions();
        else clearResults();
        return;
      }
      try {
        const map    = MapModule.getMap();
        const center = map ? map.getCenter() : null;
        const loc    = center ? { lat: center.lat, lng: center.lng } : null;
        const results = await SearchModule.geocode(query, loc);
        showResults(results, field);
      } catch { showMessage('Search isn’t available right now'); }
    }, 400);

    inputTo.addEventListener('focus', () => {
      searchDropdown.classList.remove('hidden');
      if (!inputTo.value.trim()) showSuggestions();
    });

    inputTo.addEventListener('input', (e) => {
      document.getElementById('btn-search-clear').classList.toggle('hidden', !e.target.value);
      debouncedSearch(e.target.value, 'to');
    });

    inputFrom.addEventListener('input', (e) => {
      debouncedSearch(e.target.value, 'from');
    });

    // Enter takes the first place, Escape closes the list
    [inputTo, inputFrom].forEach((input) => input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') searchResults.querySelector('button')?.click();
      if (e.key === 'Escape') { input.blur(); closeSearch(); }
    }));

    // Close dropdown when map is tapped
    document.getElementById('map').addEventListener('click', closeSearch);
  }

  function showSuggestions() {
    clearResults();
    for (const [key, label] of [['home', 'Home'], ['work', 'Work']]) {
      const place = SearchModule.getSavedPlace(key);
      if (place) addPlace(label, place.displayName, () => selectSuggestion(place));
    }
    for (const r of SearchModule.getRecents()) addPlace(r.name, r.displayName, () => selectSuggestion(r));
  }

  function addPlace(name, where, onChoose) {
    const button = document.createElement('button');
    button.className = 'place-result';
    button.innerHTML = `<span>${esc(name)}</span>`;
    if (where && where !== name) button.innerHTML += `<span class="where">${esc(where)}</span>`;
    button.addEventListener('click', onChoose);
    searchResults.appendChild(button);
  }

  function showMessage(text) {
    clearResults();
    const p = document.createElement('p');
    p.className = 'place-result';
    p.textContent = text;
    searchResults.appendChild(p);
  }

  function selectSuggestion(place) {
    inputTo.value = place.name;
    document.getElementById('btn-search-clear').classList.remove('hidden');
    inputTo.blur();
    closeSearch();
    SearchModule.saveRecent(place);
    if (onSelectResult) onSelectResult('to', place);
  }

  function setupSearchClear() {
    document.getElementById('btn-search-clear').addEventListener('click', () => {
      inputTo.value = '';
      document.getElementById('btn-search-clear').classList.add('hidden');
      clearResults();
      inputTo.focus();
    });
  }

  function setupFromChange() {
    document.getElementById('btn-change-from').addEventListener('click', () => {
      fromEditRow.classList.toggle('hidden');
      if (!fromEditRow.classList.contains('hidden')) inputFrom.focus();
    });
  }

  function closeSearch() {
    searchDropdown.classList.add('hidden');
    clearResults();
  }

  function showResults(results, field) {
    clearResults();
    if (!results || !results.length) { showMessage('No places found'); return; }

    for (const r of results) {
      addPlace(r.name, r.displayName, () => {
        if (field === 'to') {
          inputTo.value = r.name;
          document.getElementById('btn-search-clear').classList.remove('hidden');
          SearchModule.saveRecent(r);
        } else {
          inputFrom.value = '';
          setFromText(r.name);
          fromEditRow.classList.add('hidden');
        }
        inputTo.blur(); inputFrom.blur();
        closeSearch();
        if (onSelectResult) onSelectResult(field, r);
      });
    }
  }

  /** Open the search box at the starting point, when we don't know where they are. */
  function askForStart() {
    searchDropdown.classList.remove('hidden');
    fromEditRow.classList.remove('hidden');
    inputFrom.focus();
  }

  function clearResults() { searchResults.innerHTML = ''; }

  let departureSlots = [];
  let leaveSlider, leaveAdvice;

  // ── departure ────────────────────────────────────────────────
  function setupDepartureTime() {
    setDepartureNow();

    btnDepartNow.addEventListener('click', () => {
      setDepartureNow();
      if (onDepartureChange) onDepartureChange(new Date());
    });

    leaveSlider = document.getElementById('leave-slider');
    leaveSlider.addEventListener('input', () => {
      chooseSlot(departureSlots[leaveSlider.value]);
    });
    leaveAdvice = document.getElementById('leave-advice');

    const debounced = Utils.debounce((val) => {
      if (onDepartureChange) onDepartureChange(new Date(val));
    }, 800);

    departureInput.addEventListener('change', () => debounced(departureInput.value));
  }

  function setDepartureNow() {
    setDepartureTime(new Date());
  }

  function setDepartureTime(now) {
    const pad = (n) => String(n).padStart(2, '0');
    departureInput.value = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  function getDepartureTime() {
    return departureInput.value ? new Date(departureInput.value) : new Date();
  }

  // ── when to leave ────────────────────────────────────────────
  // One bar per departure hour, as tall as its weather delay. The slider lies over the bars.
  function renderDepartures({ slots, best }, advice) {
    departureSlots = slots;
    document.getElementById('leave-when').classList.toggle('hidden', slots.length < 2);
    if (slots.length < 2) return;

    leaveAdvice.textContent = advice;
    leaveAdvice.disabled = !best;
    leaveAdvice.onclick = () => chooseSlot(best);
    const most = Math.max(600, ...slots.map((s) => s.delay)); // under 10 minutes shouldn't look dramatic
    document.getElementById('leave-bars').replaceChildren(...slots.map((s) => {
      const bar = document.createElement('i');
      bar.className = s.condition ? s.condition.cssClass : 'clear';
      bar.style.height = `${Math.max(6, 100 * s.delay / most)}%`;
      return bar;
    }));
    const hours = document.getElementById('leave-hours');
    hours.replaceChildren(...[0, 0.25, 0.5, 0.75].map((f) => {
      const label = document.createElement('span');
      const i = Math.round(f * slots.length);
      label.textContent = i === 0 ? 'Now' : slots[i].time.toLocaleTimeString([], { hour: 'numeric' });
      return label;
    }));
    leaveSlider.max = slots.length - 1;
    markDeparture(getDepartureTime());
  }

  function chooseSlot({ time }) {
    setDepartureTime(time);
    if (onDepartureChange) onDepartureChange(time);
  }

  function markDeparture(time) {
    // The picker drops seconds, so allow a minute either way
    let i = departureSlots.findIndex((s) => s.time.getTime() > time.getTime() + 60000);
    i = i === 0 ? -1 : (i < 0 ? departureSlots.length : i) - 1;
    const last = departureSlots[departureSlots.length - 1];
    if (last && time - last.time > 3600000) i = -1; // beyond the chart
    document.querySelectorAll('#leave-bars i').forEach((bar, n) => bar.classList.toggle('chosen', n === i));
    if (i < 0) return;
    const { time: at, delay } = departureSlots[i];
    leaveSlider.value = i;
    leaveSlider.setAttribute('aria-valuetext',
      `${Utils.formatTime(at)}, weather delay ${delay < 60 ? 'none' : Utils.formatDuration(delay)}`);
  }

  // ── clear route ──────────────────────────────────────────────
  function setupClearRoute() {
    btnClearRoute.addEventListener('click', () => {
      inputTo.value = '';
      document.getElementById('btn-search-clear').classList.add('hidden');
      if (onClearRoute) onClearRoute();
    });
  }

  // ── settings ─────────────────────────────────────────────────
  function setupSettings() {
    const dialog = document.getElementById('settings');
    document.getElementById('btn-settings').addEventListener('click', () => dialog.showModal());
    document.getElementById('btn-settings-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => { // outside the box
      const r = dialog.getBoundingClientRect();
      if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dialog.close();
    });

    // Units
    const saved = localStorage.getItem('wm-units') || 'mi';
    Utils.setUnits(saved);
    dialog.querySelectorAll('[name="units"]').forEach((radio) => {
      radio.checked = radio.value === saved;
      radio.addEventListener('change', () => {
        localStorage.setItem('wm-units', radio.value);
        Utils.setUnits(radio.value);
        if (_refreshDisplay) _refreshDisplay();
      });
    });

    // Home and work
    dialog.querySelectorAll('.place').forEach((form) => {
      const key = form.dataset.place;
      const input = form.querySelector('input');

      function show() {
        const place = SearchModule.getSavedPlace(key);
        form.classList.toggle('saved', !!place);
        input.readOnly = !!place;
        input.value = place ? place.name : '';
      }

      input.addEventListener('input', () => input.setCustomValidity(''));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const query = input.value.trim();
        if (!query || input.readOnly) return;
        const results = await SearchModule.geocode(query).catch(() => []);
        if (!results.length) {
          input.setCustomValidity('Couldn’t find that place');
          input.reportValidity();
          return;
        }
        SearchModule.setSavedPlace(key, results[0]);
        show();
      });
      form.querySelector('.remove').addEventListener('click', () => {
        SearchModule.deleteSavedPlace(key);
        show();
        input.focus();
      });
      show();
    });

    const btnRecents = document.getElementById('btn-clear-recents');
    btnRecents.addEventListener('click', () => {
      SearchModule.clearRecents();
      btnRecents.textContent = 'Recent places cleared';
    });

    document.getElementById('btn-reload').addEventListener('click', async () => {
      if ('caches' in window) { const k = await caches.keys(); await Promise.all(k.map(c => caches.delete(c))); }
      if (navigator.serviceWorker) { const r = await navigator.serviceWorker.getRegistrations(); await Promise.all(r.map(s => s.unregister())); }
      location.reload();
    });
  }

  // ── route panel ──────────────────────────────────────────────
  function showRoutePanel() {
    closeSearch();
    emptyPanel();
    weatherDelta.textContent = 'Finding a route…';
    welcome.classList.add('hidden');
    snapTo(1); // open to half automatically
  }

  function hideRoutePanel() {
    snapTo(-1);
    emptyPanel();
    showWelcome(true);
  }

  function emptyPanel() {
    updateRouteInfo({});
    openMaps.classList.add('hidden');
    renderDepartures({ slots: [], best: null });
    renderWeather([]);
    renderDirections([]);
  }

  function setMapsLink(url) {
    openMaps.href = url;
    openMaps.classList.remove('hidden');
  }

  function updateRouteInfo({ eta, distance, delta, deltaClass }) {
    routeEta.textContent      = eta      || '';
    routeDistance.textContent = distance || '';
    if (delta) {
      weatherDelta.textContent = delta;
      weatherDelta.className   = deltaClass || 'clear';
    } else {
      weatherDelta.className   = '';
      weatherDelta.textContent = '';
    }
  }

  function renderWeather(points) {
    weatherList.classList.toggle('hidden', points.length === 0);
    weatherList.innerHTML = points.map((pt) => `
      <li class="${pt.cssClass}">
        ${Icons.svg(pt.icon)}
        <span class="label">${pt.label}</span>
        <span class="time">${pt.time}</span>
        <span class="temp">${pt.temp}</span>
      </li>`).join('');
  }

  function renderDirections(steps) {
    document.getElementById('directions').classList.toggle('hidden', steps.length === 0);
    directionsList.innerHTML = steps.map((step) => `
      <li>
        <span>${esc(step.instruction)}${step.weather ? `<small class="${step.weather.cssClass}">${step.weather.label}</small>` : ''}</span>
        <span class="dist">${step.distance}</span>
      </li>`).join('');
  }

  // ── toast ────────────────────────────────────────────────────
  function toast(msg, duration = 4000) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.getElementById('toast-container').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, duration);
  }

  // ── text helpers ─────────────────────────────────────────────
  function setFromText(text) { if (fromLabel) fromLabel.textContent = text || 'a place you choose'; }
  function setToText(text)   { if (inputTo)   { inputTo.value = text || ''; document.getElementById('btn-search-clear').classList.toggle('hidden', !text); } }
  function setRefreshDisplay(fn) { _refreshDisplay = fn; }
  function esc(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  return {
    init,
    showRoutePanel, hideRoutePanel,
    updateRouteInfo,
    renderWeather, renderDirections, renderDepartures, markDeparture, coveredArea,
    setMapsLink, showWelcome, askForStart,
    toast,
    setFromText, setToText,
    getDepartureTime,
    setRefreshDisplay,
  };
})();
