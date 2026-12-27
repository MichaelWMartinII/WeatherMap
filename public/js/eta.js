/**
 * eta.js — ETA formatting, display, and weather delta calculation
 */
const ETAModule = (() => {

  /**
   * Format the adjusted ETA display info.
   * Returns: { eta, distance, delta, deltaClass, timelinePoints, directionSteps }
   */
  function formatRouteDisplay(routeWeather, route) {
    const {
      adjustedDuration, weatherAdjustedDuration, baselineDuration,
      timeline, worstCondition, weatherPartial,
    } = routeWeather;

    // Format main ETA (weather + traffic combined)
    const eta = Utils.formatDuration(adjustedDuration);
    const distance = Utils.formatDistance(route.distance);

    // Separate traffic and weather contributions
    const trafficDelaySec = adjustedDuration - weatherAdjustedDuration;
    const weatherDelaySec = weatherAdjustedDuration - baselineDuration;

    const parts = [];
    let deltaClass = 'clear';
    if (weatherDelaySec > 60 && worstCondition) {
      parts.push(`${Utils.formatDuration(weatherDelaySec)} for ${worstCondition.label.toLowerCase()}`);
      deltaClass = worstCondition.cssClass;
    }
    if (trafficDelaySec > 60) parts.push(`${Utils.formatDuration(trafficDelaySec)} for usual traffic`);

    let delta = parts.length ? `Includes about ${parts.join(' and ')}` : 'No delays expected';
    if (weatherPartial) delta += '. No forecast for part of the trip';

    // Weather list — one entry per stretch of the same kind of weather
    const timelinePoints = RouteWeather.stretches(timeline).map((run) => {
      const start = Utils.formatTime(run[0].arrivalTime);
      const end = Utils.formatTime(run[run.length - 1].arrivalTime);
      const worst = worstOf(run).condition;
      return {
        icon: worst.icon,
        time: start === end ? start : `${start}–${end}`,
        label: worst.label,
        cssClass: worst.cssClass,
        temp: worst.temperature == null ? '' : Utils.formatTemp(worst.temperature),
      };
    });

    // Build direction steps with weather annotations
    const directionSteps = buildDirectionSteps(route.steps, timeline, route.distance);

    return { eta, distance, delta, deltaClass, timelinePoints, directionSteps };
  }

  function worstOf(run) {
    return run.reduce((a, b) => (b.condition.speedFactor < a.condition.speedFactor ? b : a));
  }

  /** One map badge per stretch of bad weather, at its worst point. */
  function mapBadges(timeline) {
    return RouteWeather.stretches(timeline)
      .filter((run) => !['clear', 'unknown'].includes(run[0].condition.cssClass))
      .map((run) => {
        const { lat, lng, condition, arrivalTime } = worstOf(run);
        return {
          lat, lng,
          cssClass: condition.cssClass,
          speedFactor: condition.speedFactor,
          html: `${Icons.svg(condition.icon)}${Utils.formatTemp(condition.temperature)}`,
          title: `${condition.label} around ${Utils.formatTime(arrivalTime)}`,
        };
      });
  }

  /** To the nearest 5 minutes: the slowdowns are estimates, so don't sound exact. */
  function aboutMinutes(seconds) {
    return Utils.formatDuration(Math.round(seconds / 300) * 300);
  }

  /** The line above the departure chart. */
  function departureAdvice({ slots, best }) {
    if (slots.length === 0) return '';
    if (best) {
      return `Leave at ${Utils.formatTime(best.time)} to save about ${aboutMinutes(slots[0].delay - best.delay)}`;
    }
    if (slots.every((s) => s.delay < 60)) return 'Clear roads whenever you leave';
    return 'Now is as good a time as any';
  }

  /**
   * Annotate turn-by-turn steps with weather info
   */
  function buildDirectionSteps(steps, timeline, totalDistance) {
    return steps.map((step) => {
      const dist = step.distance > 0 ? Utils.formatDistance(step.distance) : '';

      // Find weather at this step's location
      let weather = null;
      if (step.location && timeline.length > 0) {
        const stepLat = step.location[1]; // OSRM returns [lng, lat]
        const stepLng = step.location[0];

        let nearest = timeline[0];
        let minDist = Infinity;
        for (const pt of timeline) {
          const d = Utils.haversineDistance(stepLat, stepLng, pt.lat, pt.lng);
          if (d < minDist) { minDist = d; nearest = pt; }
        }

        if (nearest.condition.speedFactor < 0.95) {
          weather = nearest.condition;
        }
      }

      return {
        instruction: step.instruction,
        distance: dist,
        weather,
      };
    });
  }

  return { formatRouteDisplay, mapBadges, departureAdvice };
})();
