'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.resolve(root, 'offline');
if (!output.startsWith(`${root}${path.sep}`)) throw new Error('Offline output must stay inside this project');
fs.mkdirSync(output, { recursive: true });
fs.copyFileSync(path.join(root, 'index.html'), path.join(output, 'index.html'));
fs.mkdirSync(path.join(output, 'assets'), { recursive: true });
const obsoleteMapConfig = path.join(output, 'assets', 'map-config.js');
if (fs.existsSync(obsoleteMapConfig)) fs.rmSync(obsoleteMapConfig);
for (const file of fs.readdirSync(path.join(root, 'assets'))) {
  if (file === 'commons-candidates.json') continue;
  fs.copyFileSync(path.join(root, 'assets', file), path.join(output, 'assets', file));
}
for (const file of ['README.md', 'SOURCES.md', 'DESIGN_RESEARCH.md']) {
  if (fs.existsSync(path.join(root, file))) fs.copyFileSync(path.join(root, file), path.join(output, file));
}
const docsSource = path.join(root, 'docs');
if (fs.existsSync(docsSource)) {
  const copyDirectory = (source, destination) => {
    fs.mkdirSync(destination, { recursive: true });
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
      const from = path.join(source, entry.name);
      const to = path.join(destination, entry.name);
      if (entry.isDirectory()) copyDirectory(from, to);
      else if (entry.isFile()) fs.copyFileSync(from, to);
    }
  };
  copyDirectory(docsSource, path.join(output, 'docs'));
}
fs.writeFileSync(path.join(output, 'Откройте.txt'), 'Откройте index.html в браузере.\nФотографии, схема и локальный планировщик работают без интернета.\nЖивая карта и построение маршрута открываются при подключении к интернету.\nGroq доступен только на основном сервере с настроенным ключом.\n', 'utf8');
console.log(`Offline site prepared at ${path.relative(root, output)}`);
