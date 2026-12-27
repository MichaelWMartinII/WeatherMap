/**
 * icons.js — The weather icons: one set, one line width.
 */
const Icons = (() => {
  const CLOUD = '<path d="M7 16a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 17 8.6 3.8 3.8 0 0 1 17 16z"/>';

  const PATHS = {
    clear: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    night: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5z"/>',
    cloud: '<path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 9.7 4.2 4.2 0 0 1 17.5 18z"/>',
    fog: '<path d="M4 7h12M8 11h12M4 15h12M8 19h9"/>',
    rain: `${CLOUD}<path d="M9 19l-.8 2M13 19l-.8 2M17 19l-.8 2"/>`,
    heavy: `${CLOUD}<path d="M8.6 18.5 7 22M12.6 18.5 11 22M16.6 18.5 15 22"/>`,
    snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
    storm: `${CLOUD}<path d="M12.5 15 10 19h3.5L11.5 22.5"/>`,
    unknown: '<path d="M6 12h12"/>',
  };

  const svg = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] || PATHS.unknown}</svg>`;

  return { svg };
})();
