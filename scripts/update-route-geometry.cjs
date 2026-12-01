'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { places } = require('../assets/data.js');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'assets', 'routes');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const routes = [
  { file: 'day-1-foot.geojson', mode: 'foot', stopIds: ['kremlin', 'sloboda', 'embankment'] },
  { file: 'day-1-car.geojson', mode: 'car', stopIds: ['kremlin', 'sloboda', 'embankment'] },
  { file: 'day-2-foot.geojson', mode: 'foot', stopIds: ['kremlin', 'sviyazhsk', 'monastery', 'kremlin'] },
  { file: 'day-2-car.geojson', mode: 'car', stopIds: ['kremlin', 'sviyazhsk', 'monastery', 'kremlin'] }
];

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  let lastRequestAt = 0;

  for (const route of routes) {
    const wait = Math.max(0, 1_200 - (Date.now() - lastRequestAt));
    if (wait) await pause(wait);
    const coordinates = route.stopIds.map((id) => {
      const place = places[id];
      if (!place) throw new Error(`Unknown place: ${id}`);
      return `${place.lon},${place.lat}`;
    }).join(';');
    const endpoint = route.mode === 'foot' ? 'routed-foot' : 'routed-car';
    const url = new URL(`https://routing.openstreetmap.de/${endpoint}/route/v1/driving/${coordinates}`);
    url.searchParams.set('alternatives', 'false');
    url.searchParams.set('steps', 'false');
    url.searchParams.set('overview', 'full');
    url.searchParams.set('geometries', 'geojson');
    url.searchParams.set('generate_hints', 'false');

    const response = await fetch(url, {
      headers: { 'User-Agent': 'TatarstanNewHorizons/1.0 (+https://github.com/Erin1ss/tatarstan-new-horizons)' },
      signal: AbortSignal.timeout(45_000)
    });
    lastRequestAt = Date.now();
    if (!response.ok) throw new Error(`${route.file}: routing service returned HTTP ${response.status}`);
    const result = await response.json();
    const chosen = result.routes?.[0];
    if (result.code !== 'Ok' || chosen?.geometry?.type !== 'LineString' || chosen.geometry.coordinates.length < 2) {
      throw new Error(`${route.file}: no route geometry returned (${result.code || 'unknown error'})`);
    }

    const featureCollection = {
      type: 'FeatureCollection',
      name: route.file.replace('.geojson', ''),
      metadata: {
        provider: 'OSRM via FOSSGIS routing.openstreetmap.de',
        data: '© OpenStreetMap contributors',
        generatedAt: new Date().toISOString(),
        mode: route.mode,
        stopIds: route.stopIds,
        distanceMeters: Math.round(chosen.distance),
        durationSeconds: Math.round(route.mode === 'foot' ? Math.max(chosen.duration, chosen.distance / 1.4) : chosen.duration),
        snappedWaypoints: (result.waypoints || []).map((waypoint) => ({
          name: waypoint.name || '',
          coordinates: waypoint.location
        }))
      },
      features: [{
        type: 'Feature',
        properties: { mode: route.mode },
        geometry: chosen.geometry
      }]
    };

    await fs.writeFile(path.join(outDir, route.file), `${JSON.stringify(featureCollection)}\n`, 'utf8');
    console.log(`${route.file}: ${(chosen.distance / 1000).toFixed(1)} km, ${chosen.geometry.coordinates.length} road/path points`);
  }
}

main().catch((error) => {
  console.error(error.message || 'Could not refresh route geometry');
  process.exitCode = 1;
});
