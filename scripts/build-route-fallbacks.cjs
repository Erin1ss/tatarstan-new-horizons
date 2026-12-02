'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const routesDir = path.join(root, 'assets', 'routes');
const names = ['day-1-foot', 'day-1-car', 'day-2-foot', 'day-2-car', 'gymnasium-122-to-embankment'];
const routes = Object.fromEntries(names.map((name) => {
  const file = path.join(routesDir, `${name}.geojson`);
  return [name, JSON.parse(fs.readFileSync(file, 'utf8'))];
}));
const output = `/* Generated from the attributed route GeoJSON files in assets/routes/. */\nwindow.TNH_ROUTE_GEOJSON = ${JSON.stringify(routes)};\n`;
fs.writeFileSync(path.join(root, 'assets', 'route-fallbacks.js'), output, 'utf8');
console.log(`Embedded ${names.length} real OSM route fallbacks in assets/route-fallbacks.js`);
