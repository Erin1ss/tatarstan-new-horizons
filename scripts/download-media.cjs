'use strict';

const fs = require('node:fs');
const path = require('node:path');

const images = [
  { file: 'sviyazhsk-church', title: 'File:Sviyazhsk. Church of Constantine and Helena DSC05379 2575.jpg' },
  { file: 'sviyazhsk', title: 'File:Панорама Ансамбль Успенского монастыря Свияжск Татарстан.jpg' },
  { file: 'kazan-kremlin', title: 'File:Kazan Kremlin exterior view 08-2016 img3.jpg' },
  { file: 'tatar-settlement', title: 'File:Old Tatar Sloboda in Kazan (April 2025) - 0 1.jpg' },
  { file: 'volga', title: 'File:Volga River. Kazan P6200630 2430.jpg' },
  { file: 'bolgar', title: 'File:Bolgar. White Mosque P6270630 2575.jpg' },
  { file: 'forest', title: 'File:Raifa Bogoroditsky Monastery P6200607 2400.jpg' }
];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function imageInfo(title) {
  const params = new URLSearchParams({ action: 'query', titles: title, prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: '1800', format: 'json' });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { 'User-Agent': 'TatarstanNewHorizons/1.0 (educational project)' } });
  const raw = await response.text();
  if (!response.ok) throw new Error(`Commons API returned ${response.status}`);
  const data = JSON.parse(raw);
  const page = Object.values(data.query?.pages || {})[0];
  if (!page?.imageinfo?.[0]?.thumburl) throw new Error(`No image info for ${title}`);
  return { page, image: page.imageinfo[0] };
}

(async () => {
  const output = path.join(__dirname, '..', 'assets');
  const credits = [];
  for (const item of images) {
    const { page, image } = await imageInfo(item.title);
    const response = await fetch(image.thumburl, { headers: { 'User-Agent': 'TatarstanNewHorizons/1.0' } });
    if (!response.ok) throw new Error(`Image download returned ${response.status}: ${item.title}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    const ext = response.headers.get('content-type')?.includes('png') ? 'png' : response.headers.get('content-type')?.includes('webp') ? 'webp' : 'jpg';
    const filename = `${item.file}.${ext}`;
    fs.writeFileSync(path.join(output, filename), buffer);
    const meta = image.extmetadata || {};
    credits.push({
      file: `assets/${filename}`, title: page.title,
      creator: (meta.Artist?.value || 'Не указан').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'),
      license: meta.LicenseShortName?.value || 'Уточнить лицензию',
      licenseUrl: meta.LicenseUrl?.value || '', source: image.descriptionurl,
      width: image.width, height: image.height, savedBytes: buffer.length
    });
    console.log(`${page.title} -> ${filename} (${buffer.length} bytes; ${meta.LicenseShortName?.value || 'no license'})`);
    await sleep(1_200);
  }
  fs.writeFileSync(path.join(output, 'media-credits.json'), JSON.stringify(credits, null, 2), 'utf8');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
