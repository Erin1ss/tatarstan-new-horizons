import * as maplibregl from './vendor/maplibre-gl.mjs?v=2';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const IMAGERY_URL = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const TERRAIN_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
const CINEMATIC_DETAIL_LAYERS = ['poi_r20', 'poi_r7', 'poi_r1', 'poi_transit'];
const EMPTY = { type: 'FeatureCollection', features: [] };
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const ease = (value) => value * value * (3 - 2 * value);
const rad = (value) => value * Math.PI / 180;
const deg = (value) => value * 180 / Math.PI;

function metersBetween(a, b) {
  const lat1 = rad(a[1]);
  const lat2 = rad(b[1]);
  const dLat = lat2 - lat1;
  const dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6_371_008.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function bearingBetween(a, b) {
  const lat1 = rad(a[1]);
  const lat2 = rad(b[1]);
  const delta = rad(b[0] - a[0]);
  const y = Math.sin(delta) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(delta);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

function angleBlend(from, to, amount) {
  const difference = ((to - from + 540) % 360) - 180;
  return (from + difference * amount + 360) % 360;
}

function lineFeature(route) {
  if (!route) return null;
  const features = route.features || (route.type === 'Feature' ? [route] : []);
  return features.find((feature) => feature.geometry?.type === 'LineString' && feature.geometry.coordinates?.length > 1) || null;
}

function pathMetrics(coordinates) {
  const cumulative = [0];
  for (let index = 1; index < coordinates.length; index += 1) {
    cumulative.push(cumulative[index - 1] + metersBetween(coordinates[index - 1], coordinates[index]));
  }
  return { cumulative, length: cumulative.at(-1) || 0 };
}

function pointAt(metrics, coordinates, progress) {
  const target = clamp(progress, 0, 1) * metrics.length;
  let low = 0;
  let high = metrics.cumulative.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (metrics.cumulative[middle] < target) low = middle + 1;
    else high = middle;
  }
  const next = Math.max(1, low);
  const start = coordinates[next - 1];
  const end = coordinates[next];
  const segmentLength = metrics.cumulative[next] - metrics.cumulative[next - 1];
  const mix = segmentLength ? (target - metrics.cumulative[next - 1]) / segmentLength : 0;
  return [start[0] + (end[0] - start[0]) * mix, start[1] + (end[1] - start[1]) * mix];
}

function fractionAt(metrics, coordinates, target) {
  let nearest = { distance: Infinity, fraction: 0 };
  for (let index = 0; index < coordinates.length; index += 1) {
    const distance = metersBetween(coordinates[index], target);
    if (distance < nearest.distance) {
      nearest = {
        distance,
        fraction: metrics.length ? metrics.cumulative[index] / metrics.length : 0
      };
    }
  }
  return nearest.fraction;
}

function boundsFor(coordinates) {
  const bounds = coordinates.reduce((result, coordinate) => ({
    west: Math.min(result.west, coordinate[0]),
    south: Math.min(result.south, coordinate[1]),
    east: Math.max(result.east, coordinate[0]),
    north: Math.max(result.north, coordinate[1])
  }), { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity });
  if (bounds.west === bounds.east) { bounds.west -= .006; bounds.east += .006; }
  if (bounds.south === bounds.north) { bounds.south -= .006; bounds.north += .006; }
  return [[bounds.west, bounds.south], [bounds.east, bounds.north]];
}

function emptyFeatureCollection() {
  return { type: 'FeatureCollection', features: [] };
}

class CinematicCameraController {
  constructor(owner) {
    this.owner = owner;
    this.map = owner.map;
    this.frame = 0;
    this.isPlaying = false;
    this.isPaused = false;
    this.startedAt = 0;
    this.pausedTotal = 0;
    this.pauseStartedAt = 0;
    this.duration = 0;
    this.lastFrameAt = 0;
    this.isCameraUpdating = false;
    this.cameraState = null;
    this.heading = 0;
    this.progress = 1;
    this.activeStopId = '';
    this.speed = 1;
    this.route = null;
    this.coordinates = [];
    this.metrics = { cumulative: [], length: 0 };
    this.stops = [];
    this.stopFractions = [];
  }

  setRoute(route, stops) {
    this.route = lineFeature(route);
    this.coordinates = this.route?.geometry.coordinates || [];
    this.metrics = this.coordinates.length > 1 ? pathMetrics(this.coordinates) : { cumulative: [], length: 0 };
    this.stops = stops || [];
    this.stopFractions = this.stops.map((stop) => ({
      id: stop.id,
      label: stop.name,
      progress: fractionAt(this.metrics, this.coordinates, stop.coordinates)
    })).sort((a, b) => a.progress - b.progress);
    this.activeStopId = '';
    this.setProgress(1);
  }

  moveCamera(cameraOptions, deltaMs = 16, snap = false) {
    const target = {
      center: cameraOptions.center?.toArray?.() || cameraOptions.center,
      zoom: cameraOptions.zoom,
      bearing: cameraOptions.bearing,
      pitch: cameraOptions.pitch
    };
    if (!this.cameraState || snap) {
      this.cameraState = target;
    } else {
      const elapsed = clamp(deltaMs, 1, 80);
      const blend = (timeConstant) => 1 - Math.exp(-elapsed / timeConstant);
      const positionBlend = blend(180);
      this.cameraState = {
        center: [
          this.cameraState.center[0] + (target.center[0] - this.cameraState.center[0]) * positionBlend,
          this.cameraState.center[1] + (target.center[1] - this.cameraState.center[1]) * positionBlend
        ],
        zoom: this.cameraState.zoom + (target.zoom - this.cameraState.zoom) * blend(230),
        bearing: angleBlend(this.cameraState.bearing, target.bearing, blend(300)),
        pitch: this.cameraState.pitch + (target.pitch - this.cameraState.pitch) * blend(200)
      };
    }
    this.isCameraUpdating = true;
    try { this.map.jumpTo(this.cameraState); }
    finally { this.isCameraUpdating = false; }
  }

  setProgress(progress) {
    this.progress = clamp(progress, 0, 1);
    this.owner.updateRouteProgress(this.progress);
    if (this.coordinates.length > 1) {
      const current = pointAt(this.metrics, this.coordinates, this.progress);
      this.owner.updateHead(current);
    }
    this.updateActiveStop(this.progress);
  }

  updateActiveStop(progress) {
    if (!this.stopFractions.length) return;
    let active = this.stopFractions[0];
    for (const stop of this.stopFractions) {
      if (stop.progress <= progress + .025) active = stop;
      else break;
    }
    if (active.id === this.activeStopId) return;
    this.activeStopId = active.id;
    this.owner.updateCurrentStop(active);
    if (this.isPlaying) this.owner.options.onFlyoverStop?.(active.id);
  }

  pacedProgress(timeFraction) {
    if (!this.stopFractions.length) return ease(timeFraction);
    const stops = [0, ...this.stopFractions.map((stop) => stop.progress), 1]
      .filter((value, index, array) => index === 0 || value - array[index - 1] > .004);
    if (stops.at(-1) < 1) stops.push(1);
    const segments = [];
    let totalWeight = 0;
    for (let index = 1; index < stops.length; index += 1) {
      const range = stops[index] - stops[index - 1];
      const weight = range + (index < stops.length - 1 ? .07 : 0);
      totalWeight += weight;
      segments.push({ start: stops[index - 1], end: stops[index], weight });
    }
    let remaining = clamp(timeFraction, 0, .999999) * totalWeight;
    for (const segment of segments) {
      if (remaining <= segment.weight) {
        return segment.start + (segment.end - segment.start) * ease(remaining / segment.weight);
      }
      remaining -= segment.weight;
    }
    return 1;
  }

  startExcerpt() {
    this.cancel();
    if (!this.route || !this.metrics.length) return;
    const length = this.metrics.length;
    const island = this.stopFractions.find(stop => stop.id === 'sviyazhsk' && stop.progress > 0);
    const end = island?.progress ?? Math.min(1, 320 / length);
    const start = Math.max(0, end - 220 / length);
    const first = pointAt(this.metrics, this.coordinates, start);
    const last = pointAt(this.metrics, this.coordinates, end);
    const camera = { zoom: 14.2, pitch: Math.min(42, this.owner.cameraPitch()), bearing: bearingBetween(first,last) };
    this.map.stop();
    this.moveCamera({ ...camera, center: first }, 0, true);
    this.setProgress(start);
    if (prefersReducedMotion()) {
      this.setProgress(end);
      return;
    }

    this.isPlaying = true;
    this.owner.setCinematicDetails(true);
    this.owner.setPlaybackState('playing');
    this.owner.setStatus('Короткий пролёт по участку маршрута.');
    const began = performance.now();
    let previous = began;
    const follow = now => {
      if (!this.isPlaying) return;
      const t = clamp((now - began) / 4000, 0, 1);
      const progress = start + (end - start) * t * t * (3 - 2 * t);
      this.setProgress(progress);
      this.moveCamera({ ...camera, center: pointAt(this.metrics, this.coordinates, progress) }, now - previous);
      this.owner.updatePlaybackProgress(t);
      previous = now;
      if (t < 1) this.frame = requestAnimationFrame(follow);
      else {
        this.finish();
        this.owner.setStatus('Показан участок маршрута.');
      }
    };
    this.frame = requestAnimationFrame(follow);
  }

  async start(duration = null, fullScreen = false) {
    if (this.isPlaying && this.isPaused) {
      this.resume();
      return;
    }
    if (!this.route || this.coordinates.length < 2) {
      this.owner.setStatus('Сначала выберите маршрут для просмотра.');
      return;
    }
    if (fullScreen) await this.owner.toggleFullscreen();
    if (prefersReducedMotion()) {
      this.owner.fit({ duration: 0 });
      this.owner.setStatus('Упрощённое движение включено настройкой уменьшения анимации.');
      return;
    }

    this.cancel();
    this.owner.setCinematicDetails(true);
    this.isPlaying = true;
    this.isPaused = false;
    this.duration = (duration || this.owner.cinematicDuration()) / this.speed;
    this.startedAt = performance.now();
    this.pausedTotal = 0;
    this.lastFrameAt = this.startedAt;
    this.heading = this.map.getBearing();
    this.setProgress(0);
    this.owner.setPlaybackState('playing');

    const pitch = this.owner.cameraPitch();
    const overviewPitch = Math.min(10, pitch);
    const overview = this.map.cameraForBounds(boundsFor(this.coordinates), {
      padding: this.owner.fitPadding(),
      maxZoom: this.metrics.length > 30_000 ? 8.6 : 12.6,
      bearing: 0,
      pitch: overviewPitch
    }) || {};
    const overviewCenter = overview.center?.toArray?.() || this.coordinates[0];
    const overviewZoom = overview.zoom || (this.metrics.length > 30_000 ? 7.4 : 11.6);
    const followZoom = this.metrics.length > 30_000 ? 12.3 : 14.2;
    this.owner.lastCamera = { overviewCenter, overviewZoom, followZoom, pitch };
    this.map.stop();
    this.cameraState = null;
    this.moveCamera({ center: overviewCenter, zoom: overviewZoom, bearing: 0, pitch: overviewPitch }, 0, true);
    this.owner.setStatus('Путешествие началось · камера следует по реальному маршруту.');
    this.frame = requestAnimationFrame((time) => this.render(time, { overviewCenter, overviewZoom, followZoom, pitch, overviewPitch }));
  }

  render(now, camera) {
    if (!this.isPlaying || this.isPaused) return;
    const elapsed = now - this.startedAt - this.pausedTotal;
    const phase = clamp(elapsed / this.duration, 0, 1);
    const introEnd = 650 / this.duration;
    const descentEnd = 2_600 / this.duration;
    const finishStart = .88;
    const deltaTime = Math.max(1, now - this.lastFrameAt);
    this.lastFrameAt = now;

    if (phase < introEnd) {
      this.setProgress(0);
      this.moveCamera({ center: camera.overviewCenter, zoom: camera.overviewZoom, bearing: 0, pitch: camera.overviewPitch }, deltaTime);
    } else if (phase < descentEnd) {
      const t = ease((phase - introEnd) / (descentEnd - introEnd));
      const destination = this.coordinates[0];
      const zoom = camera.overviewZoom + (camera.followZoom + .6 - camera.overviewZoom) * t;
      const bearing = bearingBetween(destination, this.coordinates[Math.min(5, this.coordinates.length - 1)] || destination);
      this.heading = angleBlend(this.heading, bearing, 1 - Math.exp(-deltaTime / 460));
      this.moveCamera({ center: [camera.overviewCenter[0] + (destination[0] - camera.overviewCenter[0]) * t, camera.overviewCenter[1] + (destination[1] - camera.overviewCenter[1]) * t], zoom, pitch: camera.pitch * t, bearing: this.heading }, deltaTime);
      this.setProgress(0);
    } else if (phase < finishStart) {
      const time = (phase - descentEnd) / (finishStart - descentEnd);
      const progress = this.pacedProgress(time);
      const routeLength = Math.max(1, this.metrics.length);
      const lookAhead = Math.min(1, progress + (this.metrics.length > 30_000 ? 900 : 240) / routeLength);
      const center = pointAt(this.metrics, this.coordinates, lookAhead);
      const directionPoint = pointAt(this.metrics, this.coordinates, Math.min(1, progress + 110 / routeLength));
      const previousPoint = pointAt(this.metrics, this.coordinates, Math.max(0, progress - 35 / routeLength));
      const targetBearing = bearingBetween(previousPoint, directionPoint);
      this.heading = angleBlend(this.heading, targetBearing, 1 - Math.exp(-deltaTime / 380));
      const nearestStopMeters = this.stopFractions.reduce((result, stop) => Math.min(result, Math.abs(stop.progress - progress) * routeLength), Infinity);
      const stopWindow = this.metrics.length > 30_000 ? 700 : 360;
      const landmarkZoom = nearestStopMeters < stopWindow
        ? (this.metrics.length > 30_000 ? 1.15 : .45) * (1 - nearestStopMeters / stopWindow)
        : 0;
      const zoom = camera.followZoom + landmarkZoom;
      this.moveCamera({ center, zoom, pitch: camera.pitch, bearing: this.heading }, deltaTime);
      this.setProgress(progress);
    } else {
      const t = ease((phase - finishStart) / (1 - finishStart));
      const target = this.map.cameraForBounds(boundsFor(this.coordinates), {
        padding: this.owner.fitPadding(),
        maxZoom: this.metrics.length > 30_000 ? 9 : 13.8,
        bearing: 0,
        pitch: Math.min(42, camera.pitch * .75)
      }) || {};
      const endCenter = target.center?.toArray?.() || this.coordinates.at(-1);
      const last = pointAt(this.metrics, this.coordinates, 1);
      const start = pointAt(this.metrics, this.coordinates, .97);
      const zoom = camera.followZoom + (target.zoom - camera.followZoom) * t;
      this.heading = angleBlend(this.heading, 0, 1 - Math.exp(-deltaTime / 600));
      this.moveCamera({ center: [last[0] + (endCenter[0] - last[0]) * t, last[1] + (endCenter[1] - last[1]) * t], zoom, bearing: this.heading, pitch: camera.pitch + ((target.pitch ?? Math.min(42, camera.pitch * .75)) - camera.pitch) * t }, deltaTime);
      this.setProgress(1);
      if (t > .8 && this.activeStopId !== this.stopFractions.at(-1)?.id) this.updateActiveStop(1);
    }

    this.owner.updatePlaybackProgress(phase);
    if (phase >= 1) {
      this.finish();
      return;
    }
    this.frame = requestAnimationFrame((time) => this.render(time, camera));
  }

  pause() {
    if (!this.isPlaying || this.isPaused) return;
    this.isPaused = true;
    this.pauseStartedAt = performance.now();
    cancelAnimationFrame(this.frame);
    this.owner.setCinematicDetails(false);
    this.owner.setPlaybackState('paused');
    this.owner.setStatus('Пауза · перемещайте карту или продолжите просмотр.');
  }

  resume() {
    if (!this.isPlaying || !this.isPaused) return;
    this.pausedTotal += performance.now() - this.pauseStartedAt;
    this.isPaused = false;
    this.owner.setCinematicDetails(true);
    this.lastFrameAt = performance.now();
    this.owner.setPlaybackState('playing');
    this.frame = requestAnimationFrame((time) => this.render(time, this.owner.lastCamera));
    this.owner.setStatus('Путешествие продолжается.');
  }

  finish() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.isPlaying = false;
    this.isPaused = false;
    this.owner.setCinematicDetails(false);
    this.owner.updatePlaybackProgress(1);
    this.owner.setPlaybackState('finished');
    this.owner.setStatus('Весь маршрут показан · карту можно перемещать и масштабировать.');
  }

  cancel(manual = false) {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const wasPlaying = this.isPlaying;
    if (manual && this.route && this.coordinates.length > 1) this.setProgress(1);
    if (wasPlaying) this.owner.setPlaybackState('idle');
    this.isPlaying = false;
    this.isPaused = false;
    this.owner.setCinematicDetails(false);
    this.pausedTotal = 0;
    if (manual) this.owner.setStatus('Камера передана вам · маршрут и точки остаются на карте.');
  }

  async replay(duration = null) {
    await this.start(duration, false);
  }
}

class RouteMap {
  constructor(options) {
    this.options = options;
    this.container = options.container;
    this.fallback = options.fallback;
    this.statusNode = options.statusNode;
    this.map = null;
    this.loaded = false;
    this.failed = false;
    this.quality = 'balanced';
    this.automaticQuality = true;
    this.hasSatellite = true;
    this.activeStops = [];
    this.routeFeature = null;
    this.fpsFrames = 0;
    this.fpsStartedAt = 0;
    this.lastRoutePaintAt = 0;
    this.lastRoutePaintProgress = -1;
    this.lastHeadUpdateAt = 0;
    this.lastHeadCoordinate = null;
    this.lastCamera = null;
    this.progressElement = null;
    this.currentStopElement = null;
    this.playButton = null;
    this.pauseButton = null;
    this.skipButton = null;
    this.layerButton = null;
    this.fullscreenButton = null;
    this.transitNotice = null;
    this.transitLink = null;
    this.progressBar = null;
    this.fallbackTimeout = 0;
    this.controller = null;

    this.createOverlay();
    this.ready = new Promise((resolve) => { this.resolveReady = resolve; });
    try {
      this.map = new maplibregl.Map({
        container: this.container,
        style: STYLE_URL,
        locale: {
          'AttributionControl.ToggleAttribution': 'Показать источники карты',
          'AttributionControl.MapFeedback': 'Обратная связь по карте',
          'FullscreenControl.Enter': 'Развернуть карту',
          'FullscreenControl.Exit': 'Выйти из полноэкранного режима',
          'GeolocateControl.FindMyLocation': 'Показать моё местоположение',
          'GeolocateControl.LocationNotAvailable': 'Местоположение недоступно',
          'LogoControl.Title': 'Логотип MapLibre',
          'Map.Title': 'Карта',
          'Marker.Title': 'Метка на карте',
          'NavigationControl.ResetBearing': 'Вернуть ориентацию карты на север',
          'NavigationControl.ZoomIn': 'Увеличить масштаб',
          'NavigationControl.ZoomOut': 'Уменьшить масштаб',
          'Popup.Close': 'Закрыть всплывающее окно',
          'ScaleControl.Feet': 'фут',
          'ScaleControl.Meters': 'м',
          'ScaleControl.Kilometers': 'км',
          'ScaleControl.Miles': 'мили',
          'ScaleControl.NauticalMiles': 'морские мили',
          'GlobeControl.Enable': 'Включить глобус',
          'GlobeControl.Disable': 'Выключить глобус',
          'TerrainControl.Enable': 'Включить рельеф',
          'TerrainControl.Disable': 'Выключить рельеф',
          'CooperativeGesturesHandler.WindowsHelpText': 'Удерживайте Ctrl и прокручивайте колесо, чтобы изменить масштаб',
          'CooperativeGesturesHandler.MacHelpText': 'Удерживайте ⌘ и прокручивайте колесо, чтобы изменить масштаб',
          'CooperativeGesturesHandler.MobileHelpText': 'Перемещайте карту двумя пальцами'
        },
        transformStyle: (_previous, next) => ({
          ...next,
          layers: next.layers.map((layer) => {
            if (layer.id === 'building-3d') {
              return {
                ...layer,
                minzoom: 12.3,
                paint: {
                  ...layer.paint,
                  'fill-extrusion-base': ['to-number', ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0], 0],
                  'fill-extrusion-height': ['to-number', ['coalesce', ['get', 'render_height'], ['get', 'height'], 0], 0],
                  'fill-extrusion-color': '#beb9af',
                  'fill-extrusion-opacity': 0.76,
                  'fill-extrusion-vertical-gradient': true
                }
              };
            }
            if (layer.id === 'water' && layer.type === 'fill') {
              return {
                ...layer,
                paint: {
                  ...layer.paint,
                  'fill-color': '#71847a',
                  'fill-outline-color': '#71847a'
                }
              };
            }
            const field = layer.layout?.['text-field'];
            if (layer.type !== 'symbol' || !field || !JSON.stringify(field).includes('name:latin')) return layer;
            return { ...layer, layout: { ...layer.layout, 'text-field': ['coalesce', ['get', 'name:nonlatin'], ['get', 'name']] } };
          })
        }),
        center: [49.106, 55.798],
        zoom: 10.2,
        bearing: -8,
        pitch: 43,
        maxPitch: 60,
        minZoom: 5,
        maxZoom: 18,
        cancelPendingTileRequestsWhileZooming: false,
        maxTileCacheZoomLevels: window.matchMedia('(max-width: 700px)').matches ? 6 : 9,
        renderWorldCopies: false,
        antialias: this.container.id === 'main-map',
        cooperativeGestures: true,
        fadeDuration: 260,
        attributionControl: false
      });
      this.map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right');
      this.map.addControl(new maplibregl.ScaleControl({ maxWidth: 105, unit: 'metric' }), 'bottom-left');
      this.map.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: '<a href="https://maplibre.org/" target="_blank" rel="noopener">MapLibre</a>' }), 'bottom-right');
      this.controller = new CinematicCameraController(this);
      this.bindMapEvents();
      this.fallbackTimeout = window.setTimeout(() => {
        if (!this.loaded) {
          this.showFallback('Не удалось загрузить базовую карту. Проверьте сеть и обновите страницу.');
          this.resolveReady(false);
        }
      }, 20_000);
    } catch (error) {
      const noWebGL2 = error instanceof maplibregl.GPUInitializationError;
      this.showFallback(noWebGL2
        ? 'Этот браузер не смог открыть карту. Маршрут доступен по ссылке в Яндекс Картах.'
        : 'Не удалось запустить карту на этом устройстве. Список остановок и ссылки на маршрут доступны ниже.');
      this.resolveReady(false);
    }
  }

  createOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'map-cinema-ui';
    overlay.setAttribute('aria-label', 'Управление просмотром маршрута');
    overlay.innerHTML = `
      <div class="map-cinema-ui__head">
        <div class="map-cinema-ui__place"><strong data-map-stop>Маршрут</strong></div>
        <button class="map-cinema-ui__fullscreen" type="button" data-action="fullscreen" aria-label="Развернуть карту" title="Посмотреть в полноэкранном режиме">⛶</button>
      </div>
      <div class="map-cinema-ui__transit" data-transit-note hidden>
        <p>Пунктир соединяет остановки схематично. Точные линии и пересадки — в Яндекс Картах.</p>
        <a data-transit-link href="https://yandex.ru/maps/" target="_blank" rel="noopener noreferrer">Открыть в Яндекс Картах ↗</a>
      </div>
      <div class="map-cinema-ui__progress" role="progressbar" aria-label="Прогресс путешествия" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>
      <div class="map-cinema-ui__controls">
        <button class="map-cinema-ui__play" type="button" data-action="play">▶ <span>Смотреть маршрут</span></button>
        <button class="map-cinema-ui__pause" type="button" data-action="pause" aria-label="Пауза" title="Пауза" hidden>Ⅱ</button>
        <button class="map-cinema-ui__replay" type="button" data-action="replay" hidden>↻ Повторить</button>
        <button class="map-cinema-ui__skip" type="button" data-action="skip" hidden>Пропустить →</button>
        <label class="map-cinema-ui__speed"><span>Скорость</span><select data-action="speed" aria-label="Скорость путешествия"><option value="1">1×</option><option value="1.5">1,5×</option></select></label>
        <button class="map-cinema-ui__full" type="button" data-action="full" aria-label="Смотреть маршрут на полном экране">Кинопоказ ↗</button>
      </div>`;
    this.container.append(overlay);
    this.overlay = overlay;
    this.playbackControls = overlay.querySelector('.map-cinema-ui__controls');
    this.playbackControls.hidden = true;
    this.currentStopElement = overlay.querySelector('[data-map-stop]');
    this.transitNotice = overlay.querySelector('[data-transit-note]');
    this.transitLink = overlay.querySelector('[data-transit-link]');
    this.progressElement = overlay.querySelector('.map-cinema-ui__progress');
    this.progressBar = this.progressElement.querySelector('span');
    this.playButton = overlay.querySelector('[data-action="play"]');
    this.pauseButton = overlay.querySelector('[data-action="pause"]');
    this.replayButton = overlay.querySelector('[data-action="replay"]');
    this.skipButton = overlay.querySelector('[data-action="skip"]');
    this.fullscreenButton = overlay.querySelector('[data-action="fullscreen"]');
    this.layerButton = null;
    overlay.querySelector('[data-action="play"]').addEventListener('click', () => this.controller?.start());
    overlay.querySelector('[data-action="pause"]').addEventListener('click', () => {
      if (this.controller?.isPaused) this.controller.resume();
      else this.controller?.pause();
    });
    overlay.querySelector('[data-action="replay"]').addEventListener('click', () => this.controller?.replay());
    overlay.querySelector('[data-action="skip"]').addEventListener('click', () => this.skip());
    overlay.querySelector('[data-action="full"]').addEventListener('click', () => this.controller?.start(this.cinematicDuration(), true));
    overlay.querySelector('[data-action="fullscreen"]').addEventListener('click', () => this.toggleFullscreen());
    overlay.querySelector('[data-action="speed"]').addEventListener('change', (event) => {
      const nextSpeed = Number(event.currentTarget.value) || 1;
      if (this.controller) {
        if (this.controller.isPlaying && !this.controller.isPaused) {
          const elapsed = Math.max(0, performance.now() - this.controller.startedAt - this.controller.pausedTotal);
          const remaining = Math.max(0, this.controller.duration - elapsed);
          this.controller.duration = elapsed + remaining * this.controller.speed / nextSpeed;
        }
        this.controller.speed = nextSpeed;
      }
    });
    document.addEventListener('fullscreenchange', () => {
      if (!this.fullscreenTarget?.matches(':fullscreen')) this.fullscreenTarget?.classList.remove('is-fullscreen');
      this.updateFullscreenControl();
      window.setTimeout(() => this.map?.resize(), 80);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || document.fullscreenElement || !this.fullscreenTarget?.classList.contains('is-fullscreen')) return;
      event.preventDefault();
      this.toggleFullscreen();
    });
  }

  cinematicDuration() {
    return clamp(32_000 + Math.max(0, this.activeStops.length - 2) * 3_000 + (this.controller?.metrics.length > 30_000 ? 8_000 : 0), 32_000, 55_000);
  }

  bindMapEvents() {
    this.map.on('load', () => {
      clearTimeout(this.fallbackTimeout);
      this.container.parentElement.removeAttribute('data-loading-map');
      this.loaded = true;
      this.addLayers();
      this.bindLayerEvents();
      this.applyQuality(this.automaticQuality ? 'auto' : this.quality);
      this.fallback.hidden = true;
      this.resolveReady(true);
      this.setStatus('Карта готова · выберите остановку или посмотрите маршрут.');
      if (this.options.onReady) this.options.onReady(this);
    });
    this.map.on('error', (event) => {
      const sourceId = event.sourceId || '';
      const message = String(event.error?.message || '');
      if (/cinematic-terrain/.test(sourceId) || message.includes('mapterhorn')) {
        this.map.setTerrain(null);
        this.options.onTerrainFailure?.();
      }
      if (!this.loaded && event.error) this.options.onMapError?.(event.error);
    });
    for (const eventName of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) {
      this.map.on(eventName, () => {
        if (this.controller?.isPlaying && !this.controller.isPaused && !this.controller.isCameraUpdating) this.controller.cancel(true);
      });
    }
    this.map.on('render', () => this.monitorPerformance());
  }

  addLayers() {
    const style = this.map.getStyle();
    const building3DIndex = style.layers.findIndex((layer) => layer.id === 'building-3d');
    const beforeBuilding = style.layers[building3DIndex]?.id || style.layers.find((layer) => layer.type === 'symbol')?.id;
    const beforeLabels = style.layers.find((layer, index) => index > building3DIndex && layer.type === 'symbol')?.id;

    this.map.addSource('satellite', {
      type: 'raster',
      tiles: [IMAGERY_URL],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 19,
      attribution: '<a href="https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer" target="_blank" rel="noopener">World Imagery · Sources: Esri, Vantor, Earthstar Geographics, GIS User Community</a>'
    });
    this.map.addLayer({
      id: 'satellite-layer',
      type: 'raster',
      source: 'satellite',
      paint: {
        'raster-opacity': 1,
        'raster-saturation': 0,
        'raster-contrast': 0,
        'raster-resampling': 'linear',
        'raster-fade-duration': 220
      }
    }, beforeBuilding);

    this.map.addSource('cinematic-terrain', {
      type: 'raster-dem',
      tiles: [TERRAIN_TILES],
      tileSize: 512,
      minzoom: 5,
      maxzoom: 12,
      scheme: 'xyz',
      encoding: 'terrarium',
      attribution: '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">© Mapterhorn</a>'
    });
    this.map.addSource('route-geometry', { type: 'geojson', data: EMPTY, lineMetrics: true, tolerance: .15 });
    this.map.addSource('route-schematic', { type: 'geojson', data: EMPTY, tolerance: .15 });
    this.map.addSource('route-stops', { type: 'geojson', data: EMPTY, tolerance: .2 });
    this.map.addSource('route-head', { type: 'geojson', data: EMPTY });

    this.map.addLayer({ id: 'route-underlay', type: 'line', source: 'route-geometry', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#f6efdf', 'line-width': 8, 'line-opacity': .9, 'line-blur': .15 } }, beforeLabels);
    this.map.addLayer({ id: 'route-progress', type: 'line', source: 'route-geometry', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': 4.2, 'line-opacity': .98, 'line-gradient': ['step', ['line-progress'], '#a94431', 0, 'rgba(169,68,49,0)'] } }, beforeLabels);
    this.map.addLayer({ id: 'route-schematic-underlay', type: 'line', source: 'route-schematic', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#f6efdf', 'line-width': 7, 'line-opacity': .92 } }, beforeLabels);
    this.map.addLayer({ id: 'route-schematic-line', type: 'line', source: 'route-schematic', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#a94431', 'line-width': 3.5, 'line-opacity': .96, 'line-dasharray': [2, 1.5] } }, beforeLabels);

    const fonts = style.layers.find((layer) => layer.type === 'symbol' && layer.layout?.['text-font'])?.layout['text-font'] || ['Open Sans Bold'];
    this.map.addLayer({
      id: 'route-stop-circles', type: 'circle', source: 'route-stops',
      paint: {
        'circle-radius': ['case', ['boolean', ['get', 'selected'], false], 7, 5.2],
        'circle-color': ['case', ['boolean', ['get', 'selected'], false], '#a94431', '#f7f0e2'],
        'circle-stroke-color': '#17382d', 'circle-stroke-width': 2,
        'circle-opacity': .98
      }
    }, beforeLabels);
    this.map.addLayer({
      id: 'route-stop-numbers', type: 'symbol', source: 'route-stops',
      layout: { 'text-field': ['get', 'index'], 'text-font': fonts, 'text-size': 9, 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': ['case', ['boolean', ['get', 'selected'], false], '#fff8e9', '#1d372d'], 'text-halo-color': '#f7f0e2', 'text-halo-width': .4 }
    }, beforeLabels);
    this.map.addLayer({
      id: 'route-stop-labels', type: 'symbol', source: 'route-stops',
      minzoom: 11.6,
      layout: { 'text-field': ['get', 'label'], 'text-font': fonts, 'text-size': ['interpolate', ['linear'], ['zoom'], 11.6, 10, 15, 12], 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-max-width': 12, 'text-optional': true, 'text-allow-overlap': false },
      paint: { 'text-color': '#20392e', 'text-halo-color': '#f4eddd', 'text-halo-width': 1.2 }
    }, beforeLabels);
    this.map.addLayer({
      id: 'route-head-halo', type: 'circle', source: 'route-head',
      paint: { 'circle-radius': 10, 'circle-color': '#a94431', 'circle-opacity': .22, 'circle-blur': .15 }
    }, beforeLabels);
    this.map.addLayer({
      id: 'route-head-dot', type: 'circle', source: 'route-head',
      paint: { 'circle-radius': 4.6, 'circle-color': '#17382d', 'circle-stroke-color': '#f7f0e2', 'circle-stroke-width': 2.2 }
    }, beforeLabels);

    this.map.setLayoutProperty('satellite-layer', 'visibility', this.hasSatellite ? 'visible' : 'none');
  }

  bindLayerEvents() {
    this.map.on('click', 'route-stop-circles', (event) => {
      const feature = event.features?.[0];
      if (feature?.properties?.id) this.options.onPlaceSelect?.(feature.properties.id);
    });
    this.map.on('click', 'route-stop-labels', (event) => {
      const feature = event.features?.[0];
      if (feature?.properties?.id) this.options.onPlaceSelect?.(feature.properties.id);
    });
    for (const layer of ['route-stop-circles', 'route-stop-labels']) {
      this.map.on('mouseenter', layer, () => { this.map.getCanvas().style.cursor = 'pointer'; });
      this.map.on('mouseleave', layer, () => { this.map.getCanvas().style.cursor = ''; });
    }
  }

  async setRoute(route, stops = [], { fit = true, animate = false, schematic = false, directionsUrl = '' } = {}) {
    const ready = await this.ready;
    if (!ready || this.failed) return false;
    this.controller.cancel();
    this.lastRoutePaintAt = 0;
    this.lastRoutePaintProgress = -1;
    this.lastHeadUpdateAt = 0;
    this.lastHeadCoordinate = null;
    this.activeStops = stops;
    this.routeFeature = lineFeature(route);
    this.controller.setRoute(route, stops);
    const source = this.map.getSource('route-geometry');
    source.setData(this.routeFeature ? { type: 'FeatureCollection', features: [this.routeFeature] } : emptyFeatureCollection());
    this.setStops(stops);
    const visible = Boolean(this.routeFeature);
    const schematicCoordinates = schematic ? stops
      .map((stop) => stop.coordinates)
      .filter((coordinates) => Array.isArray(coordinates) && coordinates.length === 2 && coordinates.every(Number.isFinite)) : [];
    const showSchematic = schematicCoordinates.length > 1;
    this.map.getSource('route-schematic').setData(showSchematic ? {
      type: 'Feature',
      properties: { schematic: true },
      geometry: { type: 'LineString', coordinates: schematicCoordinates }
    } : EMPTY);
    this.map.setLayoutProperty('route-schematic-underlay', 'visibility', showSchematic ? 'visible' : 'none');
    this.map.setLayoutProperty('route-schematic-line', 'visibility', showSchematic ? 'visible' : 'none');
    if (this.transitNotice) this.transitNotice.hidden = !showSchematic;
    if (this.transitLink && directionsUrl) this.transitLink.href = directionsUrl;
    const selectedStop = stops.find((stop) => stop.selected);
    if (selectedStop && this.currentStopElement) this.currentStopElement.textContent = selectedStop.name;
    this.playbackControls.hidden = !visible;
    if (this.progressElement) this.progressElement.hidden = !visible;
    this.setPlaybackState('idle');
    for (const layer of ['route-underlay', 'route-progress']) this.map.setLayoutProperty(layer, 'visibility', visible ? 'visible' : 'none');
    this.updateRouteProgress(visible ? 1 : 0, { force: true });
    if (!visible) this.map.getSource('route-head').setData(emptyFeatureCollection());
    if (fit) this.fit({ duration: prefersReducedMotion() ? 0 : 1_000 });
    if (animate && visible) this.controller.start();
    return visible;
  }

  setStops(stops = []) {
    this.activeStops = stops;
    if (!this.loaded || !this.map.getSource('route-stops')) return;
    const features = stops.map((stop, index) => ({
      type: 'Feature',
      properties: { id: stop.id, label: stop.name, index: String(index + 1), selected: stop.selected === true },
      geometry: { type: 'Point', coordinates: stop.coordinates }
    }));
    this.map.getSource('route-stops').setData({ type: 'FeatureCollection', features });
    if (this.controller) this.controller.stops = stops;
  }

  setSelectedPlace(id) {
    if (!this.loaded) return;
    this.setStops(this.activeStops.map((stop) => ({ ...stop, selected: stop.id === id })));
    const active = this.activeStops.find((stop) => stop.id === id);
    if (active && this.currentStopElement) this.currentStopElement.textContent = active.name;
  }

  setStatus(message) {
    if (this.statusNode && message) this.statusNode.textContent = message;
  }

  showFallback(message) {
    this.container.parentElement.removeAttribute('data-loading-map');
    this.failed = true;
    if (this.fallback) {
      this.fallback.hidden = false;
      const detail = this.fallback.querySelector('[data-fallback-message]');
      if (detail) detail.textContent = message;
      else this.fallback.querySelector('span')?.replaceChildren(document.createTextNode(message));
    }
    if (this.statusNode) this.statusNode.textContent = message;
  }

  fitPadding() {
    const mobile = window.matchMedia('(max-width: 620px)').matches;
    return mobile ? { top: 66, right: 56, bottom: 160, left: 34 } : { top: 72, right: 88, bottom: 132, left: 48 };
  }

  fit({ duration = 1_000 } = {}) {
    if (!this.loaded) return;
    const coordinates = this.routeFeature ? this.controller.coordinates : this.activeStops.map(stop => stop.coordinates);
    if (coordinates.length < 2) return;
    const long = this.controller.metrics.length > 30_000;
    this.map.fitBounds(boundsFor(coordinates), {
      padding: this.fitPadding(),
      maxZoom: long ? 9 : 14.1,
      bearing: 0,
      pitch: this.quality === 'compatibility' ? 0 : 34,
      duration: prefersReducedMotion() ? 0 : duration,
      essential: false
    });
  }

  focusPlace(stop, { manual = true } = {}) {
    if (!this.loaded || !stop) return;
    if (manual && this.controller?.isPlaying) this.controller.cancel(true);
    this.setSelectedPlace(stop.id);
    this.currentStopElement.textContent = stop.name;
    const zoom = this.quality === 'compatibility' ? 14.2 : 14.8;
    this.map.easeTo({ center: stop.coordinates, zoom: Math.max(this.map.getZoom(), zoom), bearing: this.map.getBearing(), pitch: this.cameraPitch(), duration: prefersReducedMotion() ? 0 : 900, essential: false });
  }

  updateRouteProgress(progress, { force = false } = {}) {
    if (!this.loaded || !this.map.getSource('route-geometry')) return;
    const safeProgress = clamp(progress, 0, 1);
    const now = performance.now();
    if (!force && safeProgress === this.lastRoutePaintProgress) return;
    if (!force && now - this.lastRoutePaintAt < 40 && Math.abs(safeProgress - this.lastRoutePaintProgress) < .002) return;
    this.lastRoutePaintAt = now;
    this.lastRoutePaintProgress = safeProgress;
    this.map.setPaintProperty('route-progress', 'line-gradient', [
      'step', ['line-progress'], '#a94431', safeProgress, 'rgba(169,68,49,0)'
    ]);
  }

  updateHead(coordinate, { force = false } = {}) {
    if (!this.loaded || !this.map.getSource('route-head')) return;
    const now = performance.now();
    if (!force && now - this.lastHeadUpdateAt < 33) return;
    if (!force && this.lastHeadCoordinate?.[0] === coordinate[0] && this.lastHeadCoordinate?.[1] === coordinate[1]) return;
    this.lastHeadUpdateAt = now;
    this.lastHeadCoordinate = coordinate;
    this.map.getSource('route-head').setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: coordinate } }]
    });
  }

  updateCurrentStop(stop) {
    if (!stop) return;
    this.currentStopElement.textContent = stop.label;
    this.setSelectedPlace(stop.id);
  }

  updatePlaybackProgress(progress) {
    const percent = Math.round(clamp(progress, 0, 1) * 100);
    this.progressBar.style.width = `${percent}%`;
    this.progressElement.setAttribute('aria-valuenow', String(percent));
  }

  setPlaybackState(state) {
    this.overlay.dataset.state = state;
    this.playButton.hidden = state !== 'idle';
    this.pauseButton.hidden = state !== 'playing' && state !== 'paused';
    this.replayButton.hidden = state !== 'finished';
    this.skipButton.hidden = state !== 'playing' && state !== 'paused';
    this.pauseButton.textContent = state === 'paused' ? '▶' : 'Ⅱ';
    this.pauseButton.setAttribute('aria-label', state === 'paused' ? 'Продолжить' : 'Пауза');
    this.pauseButton.title = state === 'paused' ? 'Продолжить' : 'Пауза';
    if (state === 'idle') this.updatePlaybackProgress(this.controller?.progress || 0);
  }

  cameraPitch() {
    if (this.quality === 'compatibility') return 0;
    return this.quality === 'ultra' ? 57 : 52;
  }

  chooseAutomaticQuality() {
    const threads = Number(navigator.hardwareConcurrency || 4);
    const memory = Number(navigator.deviceMemory || 4);
    const mobile = window.matchMedia('(max-width: 700px)').matches;
    if (threads <= 2 || (mobile && memory <= 4)) return 'compatibility';
    if (!mobile && threads >= 8 && memory >= 8) return 'ultra';
    return 'balanced';
  }

  applyQuality(value, { preservePlayback = false } = {}) {
    if (!this.loaded) return;
    this.automaticQuality = value === 'auto';
    const quality = value === 'auto' ? this.chooseAutomaticQuality() : value;
    this.quality = ['ultra', 'balanced', 'compatibility'].includes(quality) ? quality : 'balanced';
    const terrain = this.quality !== 'compatibility';
    const exaggeration = this.quality === 'ultra' ? 1.32 : 1.14;
    if (terrain) {
      try { this.map.setTerrain({ source: 'cinematic-terrain', exaggeration }); }
      catch { this.map.setTerrain(null); }
    } else this.map.setTerrain(null);

    const buildingLayer = this.map.getLayer('building-3d');
    if (buildingLayer) {
      this.map.setLayoutProperty('building-3d', 'visibility', this.quality === 'compatibility' ? 'none' : 'visible');
      this.map.setPaintProperty('building-3d', 'fill-extrusion-opacity', this.hasSatellite ? .76 : .94);
    }
    if (this.controller?.isPlaying && !preservePlayback) this.controller.cancel(true);
  }

  monitorPerformance() {
    if (!this.loaded || !this.automaticQuality || this.quality !== 'ultra' || this.reducedAutomatically) return;
    this.fpsFrames += 1;
    const now = performance.now();
    if (!this.fpsStartedAt) this.fpsStartedAt = now;
    if (now - this.fpsStartedAt < 2_500) return;
    const fps = this.fpsFrames * 1000 / (now - this.fpsStartedAt);
    this.fpsFrames = 0;
    this.fpsStartedAt = now;
    if (fps < 22) {
      this.reducedAutomatically = true;
      this.applyQuality('balanced', { preservePlayback: true });
      this.automaticQuality = true;
    }
  }

  setLayerVisible(visible) {
    this.hasSatellite = Boolean(visible);
    if (!this.loaded) return;
    this.map.setLayoutProperty('satellite-layer', 'visibility', visible ? 'visible' : 'none');
    if (this.map.getLayer('building-3d')) {
      this.map.setPaintProperty('building-3d', 'fill-extrusion-opacity', visible ? .76 : .94);
    }
  }

  setCinematicDetails(visible) {
    if (!this.loaded) return;
    for (const layer of CINEMATIC_DETAIL_LAYERS) {
      if (this.map.getLayer(layer)) this.map.setLayoutProperty(layer, 'visibility', visible ? 'none' : 'visible');
    }
  }

  async toggleFullscreen() {
    const target = this.options.fullscreenTarget || this.container;
    this.fullscreenTarget = target;
    try {
      if (document.fullscreenElement === target) {
        await document.exitFullscreen();
      } else if (target.classList.contains('is-fullscreen')) {
        target.classList.remove('is-fullscreen');
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else {
        target.classList.add('is-fullscreen');
      }
    } catch {
      target.classList.toggle('is-fullscreen');
    }
    this.updateFullscreenControl();
    window.setTimeout(() => this.map?.resize(), 80);
  }

  updateFullscreenControl() {
    const target = this.fullscreenTarget || this.options.fullscreenTarget || this.container;
    const active = document.fullscreenElement === target || target.classList.contains('is-fullscreen');
    this.fullscreenButton.textContent = active ? '×' : '⛶';
    this.fullscreenButton.setAttribute('aria-label', active ? 'Выйти из полноэкранного режима' : 'Развернуть карту');
    this.fullscreenButton.title = active ? 'Выйти из полного экрана' : 'Полный экран';
  }

  skip() {
    if (!this.controller?.isPlaying) return;
    this.controller.setProgress(1);
    this.fit({ duration: 1_100 });
    this.controller.finish();
  }
}

export function createRouteMap(options) {
  return new RouteMap(options);
}

export const MAP_SOURCES = Object.freeze({ STYLE_URL, IMAGERY_URL, TERRAIN_TILES });
