/**
 * routing.js — Route provider abstraction + OSRM implementation
 */
const RoutingModule = (() => {

  /**
   * OSRM demo server provider
   * getRoute(origin, dest) → { geometry, distance, duration, steps, rawCoords }
   */
  class OSRMProvider {
    constructor() {
      this.baseUrl = 'https://router.project-osrm.org/route/v1/driving';
    }

    async getRoute(origin, dest) {
      // OSRM uses lng,lat order
      const coords = `${origin.lng},${origin.lat};${dest.lng},${dest.lat}`;
      const params = new URLSearchParams({
        overview: 'full',
        geometries: 'polyline',
        steps: 'true',
      });

      const res = await fetch(`${this.baseUrl}/${coords}?${params}`);
      if (!res.ok) throw new Error(`OSRM error: ${res.status}`);

      const data = await res.json();
      if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
        throw new Error(data.message || 'No route found');
      }

      const route = data.routes[0];
      const rawCoords = Utils.decodePolyline(route.geometry);

      // Extract turn-by-turn steps
      const steps = [];
      for (const leg of route.legs) {
        for (const step of leg.steps) {
          if (step.maneuver.type === 'arrive' && steps.length > 0) {
            steps.push({
              instruction: 'Arrive at destination',
              distance: 0,
              duration: 0,
              maneuver: step.maneuver.type,
              modifier: step.maneuver.modifier || '',
              name: step.name || '',
              location: step.maneuver.location, // [lng, lat]
            });
            continue;
          }
          steps.push({
            instruction: buildInstruction(step),
            distance: step.distance,
            duration: step.duration,
            maneuver: step.maneuver.type,
            modifier: step.maneuver.modifier || '',
            name: step.name || '',
            location: step.maneuver.location,
          });
        }
      }

      return {
        rawCoords,            // [[lat, lng], ...]
        distance: route.distance,  // meters
        duration: route.duration,  // seconds
        steps,
      };
    }
  }

  /**
   * Build human-readable instruction from OSRM step
   */
  function buildInstruction(step) {
    const type = step.maneuver.type;
    const mod = step.maneuver.modifier || '';
    const on = step.name ? ` on ${step.name}` : ''; // plenty of roads and ramps have no name
    const onto = step.name ? ` onto ${step.name}` : '';

    switch (type) {
      case 'depart':
        return `Head ${mod || 'out'}${on}`;
      case 'turn':
      case 'end of road':
        return `Turn ${mod}${onto}`;
      case 'merge':
        return `Merge ${mod}${onto}`;
      case 'on ramp':
      case 'off ramp':
        return `Take the ramp${mod && mod !== 'straight' ? ` ${mod}` : ''}${onto}`;
      case 'fork':
        return `Keep ${mod} at the fork${onto}`;
      case 'roundabout':
      case 'rotary':
        return `Take the roundabout${onto}`;
      case 'arrive':
        return 'Arrive at destination';
      default:
        return `Continue${on}`;
    }
  }

  // Default provider
  const provider = new OSRMProvider();

  return {
    getRoute: (origin, dest) => provider.getRoute(origin, dest),
  };
})();
