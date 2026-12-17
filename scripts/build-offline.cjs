'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.resolve(root, 'offline');
if (!output.startsWith(`${root}${path.sep}`)) throw new Error('Offline output must stay inside this project');
fs.mkdirSync(output, { recursive: true });
for (const page of ['index.html', 'route-notes.html']) {
  fs.copyFileSync(path.join(root, page), path.join(output, page));
}
const copyDirectory = (source, destination, excluded = new Set()) => {
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (excluded.has(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyDirectory(from, to);
    else if (entry.isFile()) fs.copyFileSync(from, to);
  }
};
copyDirectory(path.join(root, 'assets'), path.join(output, 'assets'), new Set(['commons-candidates.json']));
for (const file of ['README.md', 'SOURCES.md', 'DESIGN_RESEARCH.md']) {
  if (fs.existsSync(path.join(root, file))) fs.copyFileSync(path.join(root, file), path.join(output, file));
}
const docsSource = path.join(root, 'docs');
if (fs.existsSync(docsSource)) {
  copyDirectory(docsSource, path.join(output, 'docs'));
}
fs.writeFileSync(path.join(output, 'Откройте.txt'), 'Откройте index.html в браузере.\nФотографии, схема и локальный планировщик работают без интернета.\nЖивая карта и построение маршрута открываются при подключении к интернету.\nGitHub Pages обращается к серверному HTTPS API для Groq; если он недоступен, сайт использует локальный подбор. Ключ остаётся на сервере. Локальный файл всегда использует резервный подбор.\n', 'utf8');
console.log(`Offline site prepared at ${path.relative(root, output)}`);
