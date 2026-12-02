(function () {
  'use strict';
  const data = window.TNH_DATA;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const places = data.places;
  const routeApiBase = location.hostname === 'erin1ss.github.io' ? 'https://ervietpasta.top/tatarstan-new-horizons-api' : '';
  const routeApiUrl = path => `${routeApiBase}${path}`;
  let activeDay = 1;
  let selectedPlace = 'kremlin';
  let selectedPlanPlace = 'kremlin';
  let planRevision = 0;
  let lastPlan = data.route.routeIds;
  let lastPlanDays = 2;
  let lastPace = 'balanced';
  let liveAI = false;
  let routeMode = 'foot';
  const dayModes = { 1: 'foot', 2: 'car' };
  let mainRouteRevision = 0;
  let planRouteMode = 'car';
  let currentRouteIds = [];
  let primaryMap = null;
  let planMap = null;
  let routeModule = null;
  let lastRouteRequestAt = 0;
  let routeQueue = Promise.resolve();
  const routeCache = new Map();
  const routeRequestInterval = 1_150;
  const outsideIds = new Set(['sviyazhsk', 'monastery', 'bolgar', 'raifa']);
  const outsideRegion = { sviyazhsk: 'island', monastery: 'island', bolgar: 'bolgar', raifa: 'raifa' };
  const placeOrder = ['kremlin', 'sloboda', 'embankment', 'sviyazhsk', 'monastery', 'raifa', 'bolgar'];
  const dayRoutes = {
    1: ['kremlin', 'sloboda', 'embankment'],
    2: ['kremlin', 'sviyazhsk', 'monastery']
  };
  const staticRouteNames = {
    'foot|kremlin,sloboda,embankment': 'day-1-foot',
    'car|kremlin,sloboda,embankment': 'day-1-car',
    'foot|kremlin,sviyazhsk,monastery,kremlin': 'day-2-foot',
    'car|kremlin,sviyazhsk,monastery,kremlin': 'day-2-car'
  };
  const paceLabels = { relaxed: 'спокойно', balanced: 'в меру', full: 'насыщенно' };
  const hasRouteApi = () => {
    if (location.protocol === 'file:') return false;
    if (location.hostname === 'erin1ss.github.io') return true;
    if (location.hostname.endsWith('github.io')) return false;
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return location.port === '4387';
    return location.port === '';
  };

  const safeText = (value, fallback = '') => typeof value === 'string' ? value : fallback;
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollToId = (id) => document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion() ? 'instant' : 'smooth' });

  function setPlace(id, { focus = true, manual = true } = {}) {
    const place = places[id];
    if (!place) return;
    selectedPlace = id;
    $('#place-image').src = place.image;
    $('#place-image').alt = place.alt;
    $('#place-tag').textContent = place.tag;
    $('#place-title').textContent = place.name;
    $('#place-description').textContent = place.description;
    $('#place-source').href = place.source;
    $('#map-selected').textContent = place.name;
    $$('#stop-list [data-stop-id]').forEach(stop => {
      const selected = stop.dataset.stopId === id;
      stop.classList.toggle('is-active', selected);
      stop.setAttribute('aria-pressed', String(selected));
    });
    if (focus) {
      const stop = { id, name: place.name, coordinates: [place.lon, place.lat] };
      primaryMap?.focusPlace(stop, { manual });
    } else primaryMap?.setSelectedPlace(id);
  }

  function selectPlanPlace(id, { focus = true } = {}) {
    if (id === 'plan-origin') {
      const origin = window.TNH_ROUTE_ORIGIN?.get();
      if (!origin) return;
      selectedPlanPlace = id;
      $$('#plan-timeline [data-stop-id]').forEach(button => {
        const selected = button.dataset.stopId === id;
        button.closest('.plan-stop').classList.toggle('is-active', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
      const stop = { id, name: origin.label, coordinates: [origin.lon, origin.lat] };
      if (focus) planMap?.focusPlace(stop);
      else planMap?.setSelectedPlace(id);
      return;
    }
    const place = places[id];
    if (!place) return;
    selectedPlanPlace = id;
    $$('#plan-timeline [data-stop-id]').forEach(button => {
      const selected = button.dataset.stopId === id;
      button.closest('.plan-stop').classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    if (focus) planMap?.focusPlace({ id, name: place.name, coordinates: [place.lon, place.lat] });
    else planMap?.setSelectedPlace(id);
  }

  function updateOriginTimeline(origin) {
    const timeline = $('#plan-timeline');
    timeline.querySelector('.plan-stop--origin')?.remove();
    if (!origin) return;
    const start = document.createElement('li');
    start.className = 'plan-stop plan-stop--origin';
    const time = document.createElement('time');
    time.textContent = 'Старт';
    const marker = document.createElement('span');
    marker.className = 'plan-stop__marker';
    marker.setAttribute('aria-hidden', 'true');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'plan-stop__button';
    button.dataset.stopId = 'plan-origin';
    button.setAttribute('aria-pressed', 'false');
    const title = document.createElement('strong');
    title.textContent = origin.label;
    const note = document.createElement('span');
    note.textContent = 'Начальная точка маршрута';
    button.append(title, note);
    button.addEventListener('click', () => {
      selectPlanPlace('plan-origin');
      if (planMap?.loaded && matchMedia('(max-width: 860px)').matches) scrollToId('plan-map-stage');
    });
    start.append(time, marker, button);
    timeline.querySelector('.plan-day-heading')?.after(start);
  }

  function routingIds(ids) {
    const points = [...new Set(ids.filter(id => places[id]))];
    if (!points.length) return ['kremlin', 'sloboda'];
    if (points.length === 1 && !outsideIds.has(points[0])) {
      points.push(points[0] === 'kremlin' ? 'sloboda' : 'kremlin');
    }
    const outside = points.some(id => outsideIds.has(id));
    if (outside && points[0] !== 'kremlin') points.unshift('kremlin');
    if (outside && points.at(-1) !== 'kremlin') points.push('kremlin');
    return points.slice(0, 8);
  }

  function planRoutingIds(ids, origin) {
    return origin ? [...new Set(ids.filter(id => places[id]))] : routingIds(ids);
  }

  function defaultPlanStart(ids) {
    const farthest = ids.includes('bolgar') ? 'Болгар' : ids.includes('raifa') ? 'Раифа' : ids.some(id => ['sviyazhsk', 'monastery'].includes(id)) ? 'Свияжск' : '';
    return farthest ? 'Казань' : places[ids[0]]?.shortName || 'Маршрут';
  }

  function stopsForMap(ids, selected = selectedPlace, origin = null) {
    const stops = ids.map(id => places[id]).filter(Boolean).map(place => ({
      id: place.id,
      name: place.shortName || place.name,
      coordinates: [place.lon, place.lat],
      selected: origin ? false : place.id === selected
    }));
    return origin
      ? [{ id: 'plan-origin', name: origin.label.slice(0, 44), coordinates: [origin.lon, origin.lat], selected: true }, ...stops]
      : stops;
  }

  function routeStaticKey(ids, mode) {
    const key = `${mode}|${ids.join(',')}`;
    const name = staticRouteNames[key];
    return name && window.TNH_ROUTE_GEOJSON?.[name] ? name : '';
  }

  function transitDirectionsUrl(ids, origin = null) {
    const routePoints = planRoutingIds(ids, origin).map(id => places[id]).filter(Boolean);
    if (origin) routePoints.unshift(origin);
    const page = new URL('https://yandex.ru/maps/');
    page.searchParams.set('mode', 'routes');
    page.searchParams.set('rtext', routePoints.map(place => `${place.lat},${place.lon}`).join('~'));
    page.searchParams.set('rtt', 'mt');
    return page.toString();
  }

  function directionsUrl(ids, mode = routeMode, origin = null) {
    if (mode === 'transit') return transitDirectionsUrl(ids, origin);
    const routePoints = planRoutingIds(ids, origin).map(id => places[id]).filter(Boolean);
    if (origin) routePoints.unshift(origin);
    const page = new URL('https://www.openstreetmap.org/directions');
    page.searchParams.set('engine', `fossgis_osrm_${mode === 'foot' ? 'foot' : 'car'}`);
    page.searchParams.set('route', routePoints.map(place => `${place.lat},${place.lon}`).join(';'));
    return page.toString();
  }

  function setDirectionsLink(link, ids, mode = routeMode, origin = null) {
    if (!link) return;
    link.href = directionsUrl(ids, mode, origin);
    link.textContent = mode === 'transit' ? 'Общественный транспорт ↗' : 'Открыть в OpenStreetMap ↗';
  }

  function formatDistance(meters) {
    return `${(meters / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} км`;
  }

  function formatDuration(seconds) {
    const minutes = Math.max(1, Math.round(seconds / 60));
    return minutes >= 60 ? `${Math.floor(minutes / 60)} ч ${minutes % 60} мин` : `${minutes} мин`;
  }

  async function waitForRouteSlot() {
    const previous = routeQueue;
    let release;
    routeQueue = new Promise(resolve => { release = resolve; });
    await previous;
    const wait = Math.max(0, routeRequestInterval - (Date.now() - lastRouteRequestAt));
    if (wait) await new Promise(resolve => window.setTimeout(resolve, wait));
    lastRouteRequestAt = Date.now();
    release();
  }

  async function requestRouteGeometry(ids, mode, origin = null) {
    await waitForRouteSlot();
    const routePoints = ids.map(id => places[id]).filter(Boolean);
    if (origin) routePoints.unshift(origin);
    const coordinates = routePoints.map(place => `${place.lon},${place.lat}`).join(';');
    const service = mode === 'foot' ? 'routed-foot' : 'routed-car';
    const url = new URL(`https://routing.openstreetmap.de/${service}/route/v1/driving/${coordinates}`);
    url.searchParams.set('alternatives', 'false');
    url.searchParams.set('steps', 'false');
    url.searchParams.set('overview', 'full');
    url.searchParams.set('geometries', 'geojson');
    url.searchParams.set('generate_hints', 'false');
    const response = await fetch(url, { signal: AbortSignal.timeout(14_000) });
    if (!response.ok) throw new Error(`Routing service returned HTTP ${response.status}`);
    const result = await response.json();
    const route = result.routes?.[0];
    const coordinatesList = route?.geometry?.coordinates;
    if (result.code !== 'Ok' || route?.geometry?.type !== 'LineString' || !Array.isArray(coordinatesList) || coordinatesList.length < 2 || coordinatesList.length > 20_000) throw new Error('No valid route geometry returned');
    if (coordinatesList.some(point => !Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) || Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90)) throw new Error('Route geometry contains invalid coordinates');
    const geometry = {
      type: 'FeatureCollection',
      metadata: {
        provider: 'OSRM · FOSSGIS',
        data: '© OpenStreetMap contributors',
        mode,
        distanceMeters: Math.round(route.distance),
        durationSeconds: Math.round(mode === 'foot' ? Math.max(route.duration, route.distance / 1.4) : route.duration),
        snappedWaypoints: result.waypoints || []
      },
      features: [{ type: 'Feature', properties: { mode }, geometry: route.geometry }]
    };
    return { geometry, metadata: geometry.metadata, isStatic: false };
  }

  async function getRouteGeometry(ids, mode, origin = null) {
    const routeIds = planRoutingIds(ids, origin);
    const staticName = origin ? '' : routeStaticKey(routeIds, mode);
    if (staticName) {
      const geometry = window.TNH_ROUTE_GEOJSON[staticName];
      return { geometry, metadata: geometry.metadata, isStatic: true };
    }
    const key = `${mode}|${origin ? `${origin.lon},${origin.lat};` : ''}${routeIds.map(id => `${places[id].lon},${places[id].lat}`).join(';')}`;
    if (!routeCache.has(key)) routeCache.set(key, requestRouteGeometry(routeIds, mode, origin));
    try {
      return await routeCache.get(key);
    } catch (error) {
      routeCache.delete(key);
      throw error;
    }
  }

  async function updateLiveRoute(ids, day, { fit = true, animate = false } = {}) {
    const revision = ++mainRouteRevision;
    currentRouteIds = routingIds(ids);
    const externalLink = $('#open-map-directions');
    setDirectionsLink(externalLink, currentRouteIds);
    if (!primaryMap) return;
    const stops = stopsForMap(currentRouteIds);
    if (routeMode === 'transit') {
      await primaryMap.setRoute(null, stops, { fit, schematic: true, directionsUrl: transitDirectionsUrl(currentRouteIds) });
      if (revision !== mainRouteRevision) return;
      $('#map-route-stats').textContent = 'Общественный транспорт';
      $('#map-status').textContent = 'Пунктир соединяет остановки схематично. Точные линии и пересадки смотрите в Яндекс Картах.';
      return;
    }
    $('#map-status').textContent = 'Строим маршрут…';
    try {
      const result = await getRouteGeometry(currentRouteIds, routeMode);
      if (revision !== mainRouteRevision) return;
      const shown = await primaryMap.setRoute(result.geometry, stops, { fit, animate });
      if (revision !== mainRouteRevision) return;
      if (!shown) throw new Error('Route could not be displayed');
      const metadata = result.metadata || {};
      $('#map-route-stats').textContent = `${formatDistance(metadata.distanceMeters)} · ${formatDuration(metadata.durationSeconds)}`;
      $('#map-status').textContent = 'Время в пути указано без остановок.';
      if (routeMode === 'foot' && metadata.distanceMeters > 15_000) {
        $('#map-status').textContent = 'Пеший путь построен по дорожной сети, но он длиннее 15 км. Для переезда в Свияжск выберите автомобиль или общественный транспорт.';
      }
    } catch {
      if (revision !== mainRouteRevision) return;
      await primaryMap.setRoute(null, stops, { fit });
      if (revision !== mainRouteRevision) return;
      $('#map-route-stats').textContent = 'Длина пути недоступна';
      $('#map-status').textContent = 'Остановки сохранены. Путь можно открыть по ссылке.';
    }
  }

  async function updatePlanMap(ids, forceFit = false, animate = false) {
    const revision = ++planRevision;
    const origin = window.TNH_ROUTE_ORIGIN?.get() || null;
    const mapIds = planRoutingIds(ids, origin);
    setDirectionsLink($('#plan-open-directions'), mapIds, planRouteMode, origin);
    const summary = `${ids.length} ${ids.length === 1 ? 'точка' : ids.length < 5 ? 'точки' : 'точек'} · ${lastPlanDays} ${lastPlanDays === 1 ? 'день' : 'дня'} · ${paceLabels[lastPace]}${origin ? ` · старт: ${origin.label.slice(0, 40)}` : ''}`;
    $('#plan-map-summary').textContent = summary;
    if (!planMap) return;
    const stops = stopsForMap(mapIds, selectedPlanPlace, origin);
    if (planRouteMode === 'transit') {
      await planMap.setRoute(null, stops, { fit: forceFit, schematic: true, directionsUrl: transitDirectionsUrl(mapIds, origin) });
      if (revision !== planRevision) return;
      $('#plan-distance').textContent = 'Общественный транспорт';
      $('#plan-map-status').textContent = 'Пунктир соединяет остановки схематично. Точные линии и пересадки смотрите в Яндекс Картах.';
      return;
    }
    $('#plan-map-status').textContent = 'Прокладываем маршрут по дорожной сети…';
    try {
      const result = await getRouteGeometry(mapIds, planRouteMode, origin);
      if (revision !== planRevision) return;
      const shown = await planMap.setRoute(result.geometry, stops, { fit: forceFit, animate });
      if (revision !== planRevision) return;
      if (!shown) throw new Error('Route could not be displayed');
      const metadata = result.metadata || {};
      $('#plan-distance').textContent = `${formatDistance(metadata.distanceMeters)} · ${planRouteMode === 'foot' ? 'пешком' : 'на машине'}`;
      $('#plan-map-status').textContent = `В пути около ${formatDuration(metadata.durationSeconds)}, без остановок.`;
      if (planRouteMode === 'foot' && metadata.distanceMeters > 15_000) {
        $('#plan-map-status').textContent = `Пеший маршрут длиннее 15 км (${formatDistance(metadata.distanceMeters)}) · для переезда за город выберите автомобиль или общественный транспорт.`;
      }
    } catch {
      if (revision !== planRevision) return;
      await planMap.setRoute(null, stops, { fit: forceFit });
      if (revision !== planRevision) return;
      $('#plan-map-status').textContent = 'Расчёт дороги временно недоступен. На карте отмечены остановки.';
    }
  }

  function renderDay(day) {
    activeDay = Number(day) === 2 ? 2 : 1;
    const route = data.itinerary[activeDay];
    routeMode = dayModes[activeDay];
    $('#route-mode').value = routeMode;
    $('#day-label').textContent = activeDay === 1 ? 'Прогулка по Казани' : 'Поездка в Свияжск';
    $('#itinerary').setAttribute('aria-labelledby', 'day-tab-' + activeDay);
    $('#day-duration').textContent = route.distance;
    $$('.day-switch__tab').forEach(tab => {
      const active = Number(tab.dataset.day) === activeDay;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    const list = $('#stop-list');
    list.replaceChildren();
    route.stops.forEach(stop => {
      const place = places[stop.placeId];
      const row = document.createElement('li');
      row.className = `stop ${stop.kind === 'transfer' ? 'stop--transfer' : ''} ${stop.kind === 'pause' ? 'stop--pause' : ''}`;
      const time = document.createElement('time');
      time.textContent = stop.time;
      row.append(time);
      const line = document.createElement('span');
      line.className = 'stop__line';
      line.setAttribute('aria-hidden', 'true');
      row.append(line);
      const body = document.createElement(place ? 'button' : 'div');
      body.className = 'stop__body';
      if (place) {
        body.type = 'button';
        body.dataset.stopId = place.id;
        body.setAttribute('aria-label', `${stop.time}. ${place.name}. Показать на карте`);
      }
      const heading = document.createElement('strong');
      heading.textContent = place ? place.shortName : stop.title || (stop.kind === 'pause' ? 'Обед и переезд' : 'Дорога');
      const text = document.createElement('span');
      text.textContent = stop.note;
      body.append(heading, text);
      if (place) body.addEventListener('click', () => {
        setPlace(place.id);
        if (window.matchMedia('(max-width: 760px)').matches) {
          const target = primaryMap?.loaded && !primaryMap.failed ? 'map' : 'place-detail';
          document.getElementById(target).focus({ preventScroll: true });
          scrollToId(target);
        }
      });
      row.append(body);
      const interval = document.createElement('span');
      interval.className = 'stop__interval';
      interval.textContent = `${stop.time} — ${stop.end}`;
      row.append(interval);
      list.append(row);
    });
    const firstPlace = route.stops.find(stop => places[stop.placeId]);
    if (firstPlace) setPlace(firstPlace.placeId, { focus: false });
    const visibleIds = dayRoutes[activeDay];
    updateLiveRoute(visibleIds, activeDay, { fit: true, animate: false });
    $('#map-desc').textContent = activeDay === 1 ? 'Первый день: прогулка по центру Казани, Старо-Татарской слободе и берегу Казанки.' : 'Второй день: дорога из Казани к Свияжску, прогулка по острову и посещение монастырского ансамбля.';
  }

  function pickLocalRoute(params) {
    const interests = params.interests.length ? params.interests : ['history', 'culture'];
    const days = Number(params.days) === 1 ? 1 : 2;
    const pace = paceLabels[params.pace] ? params.pace : 'balanced';
    const capacity = days === 1 ? (pace === 'relaxed' ? 2 : 3) : pace === 'relaxed' ? 3 : pace === 'full' ? 5 : 4;
    const mandatory = [...new Set((params.mustVisit || []).filter(id => places[id]))];
    const mandatoryRegions = [...new Set(mandatory.map(id => outsideRegion[id]).filter(Boolean))];
    const remoteRegion = mandatoryRegions[0] || (days === 2
      ? interests.includes('unesco') ? 'island' : interests.includes('nature') ? 'raifa' : interests.includes('history') ? 'island' : ''
      : '');
    const cityCandidates = [];
    if (interests.includes('history')) cityCandidates.push('kremlin', 'sloboda');
    if (interests.includes('culture')) cityCandidates.push('sloboda', 'kremlin');
    if (interests.includes('nature')) cityCandidates.push('embankment');
    if (interests.includes('unesco')) cityCandidates.push('kremlin');
    if (!cityCandidates.length) cityCandidates.push('kremlin', 'sloboda', 'embankment');
    const remoteCandidates = remoteRegion === 'island' ? ['sviyazhsk', 'monastery']
      : remoteRegion === 'bolgar' ? ['bolgar']
        : remoteRegion === 'raifa' ? ['raifa'] : [];
    const wantsCityWithRemote = days === 2 || pace === 'full';
    const suggestions = remoteRegion
      ? [...(wantsCityWithRemote ? cityCandidates : []), ...remoteCandidates]
      : cityCandidates;
    let ids = [...new Set([...mandatory, ...suggestions])].slice(0, Math.max(capacity, mandatory.length));
    ids.sort((a, b) => placeOrder.indexOf(a) - placeOrder.indexOf(b));
    if (!ids.length) ids = ['kremlin', 'sloboda'];
    if (ids.length === 1 && !outsideIds.has(ids[0]) && capacity > 1) {
      const second = cityCandidates.find(id => id !== ids[0]);
      if (second) ids.push(second);
    }
    const hasIsland = ids.some(id => ['sviyazhsk', 'monastery'].includes(id));
    const farthest = ids.includes('bolgar') ? 'Болгар' : ids.includes('raifa') ? 'Раифа' : hasIsland ? 'Свияжск' : '';
    const explanation = mandatory.length
      ? `Обязательные точки сохранены; остальные добавлены по интересам и выбранному темпу${farthest ? ` с выездом в ${farthest}` : ''}.`
      : hasIsland
        ? 'Казань и островной Свияжск распределены по дням, чтобы оставить время на прогулку и дорогу.'
        : farthest
          ? `Подбор объединяет городские места с поездкой в ${farthest}; время в пути уточните перед поездкой.`
          : interests.includes('nature')
            ? 'Маршрут оставляет больше времени для берега и природных ландшафтов рядом с городом.'
            : 'Собраны близкие городские объекты: меньше переездов, больше времени на прогулку.';
    return { stopIds: ids, explanation, mode: 'local', days, pace, transport: params.transport };
  }

  function renderPlan(plan, updateMap = false) {
    const ids = [...new Set((plan.stopIds || []).filter(id => places[id]))].slice(0, 5);
    if (!ids.length) return false;
    lastPlan = ids;
    lastPlanDays = Number(plan.days) === 1 ? 1 : 2;
    lastPace = paceLabels[plan.pace] ? plan.pace : 'balanced';
    $('#plan-title').textContent = ids.map(id => places[id].city).filter((city, i, all) => all.indexOf(city) === i).join(' · ');
    $('#plan-explanation').textContent = safeText(plan.explanation, 'Объекты выбраны из проверенной локальной базы.');
    const groqMode = plan.mode === 'groq';
    $('#mode-stamp').textContent = groqMode ? 'GROQ · ИИ-ПОДБОР' : 'ЛОКАЛЬНЫЙ ПОДБОР';
    $('#planner-status').textContent = groqMode
      ? 'Groq предложил порядок из локальной базы объектов.'
      : location.protocol === 'file:' ? 'Локальный подбор · карта откроется через npm start' : 'Локальный подбор · маршрут проверяется по дорожной сети';
    const transport = ['car', 'public', 'pedestrian'].includes(plan.transport) ? plan.transport : 'car';
    planRouteMode = transport === 'public' ? 'transit' : transport === 'pedestrian' ? 'foot' : 'car';
    const transportInput = $(`input[name="transport"][value="${transport}"]`);
    if (transportInput) transportInput.checked = true;
    const island = ids.some(id => ['sviyazhsk', 'monastery'].includes(id));
    const bolgar = ids.includes('bolgar');
    const farthest = bolgar ? 'Болгар' : ids.includes('raifa') ? 'Раифа' : island ? 'Свияжск' : '';
    $('#mini-from').textContent = window.TNH_ROUTE_ORIGIN?.get()?.label || defaultPlanStart(ids);
    $('#mini-to').textContent = farthest || places[ids.at(-1)]?.shortName || 'Точки пути';
    $('#plan-distance').textContent = island ? '≈ 63 км от Казани · в одну сторону' : bolgar ? 'Отдельное направление · проверьте дорогу' : farthest ? 'Выезд за город · проверьте маршрут' : 'Длина пути рассчитывается по дорогам';
    const timeline = $('#plan-timeline');
    timeline.replaceChildren();
    const cityIds = ids.filter(id => !outsideIds.has(id));
    const remoteIds = ids.filter(id => outsideIds.has(id));
    let dayGroups;
    if (lastPlanDays === 2 && remoteIds.length) {
      dayGroups = [
        { label: 'День 1 · Казань', ids: cityIds },
        { label: `День 2 · ${places[remoteIds[0]].city}`, ids: remoteIds }
      ].filter(group => group.ids.length);
      if (!cityIds.length) dayGroups[0].label = `День 1 · ${places[remoteIds[0]].city}`;
    } else if (lastPlanDays === 2 && cityIds.length > 1) {
      const midpoint = Math.ceil(cityIds.length / 2);
      dayGroups = [
        { label: 'День 1 · Казань', ids: cityIds.slice(0, midpoint) },
        { label: 'День 2 · Казань', ids: cityIds.slice(midpoint) }
      ].filter(group => group.ids.length);
    } else {
      dayGroups = [{ label: lastPlanDays === 2 ? 'План на два дня' : 'День 1 · маршрут', ids }];
    }
    dayGroups.forEach((group, dayIndex) => {
      const heading = document.createElement('li');
      heading.className = 'plan-day-heading';
      heading.textContent = group.label;
      timeline.append(heading);
      const dayTimes = [['09:30', '12:40', '16:00'], ['10:15', '12:00', '14:30']][Math.min(dayIndex, 1)];
      group.ids.forEach((id, index) => {
        const place = places[id];
        const li = document.createElement('li');
        li.className = 'plan-stop';
        const time = document.createElement('time');
        time.textContent = dayTimes[index] || '16:00';
        const marker = document.createElement('span');
        marker.className = 'plan-stop__marker';
        marker.setAttribute('aria-hidden', 'true');
        const text = document.createElement('button');
        text.type = 'button';
        text.className = 'plan-stop__button';
        text.dataset.stopId = id;
        const title = document.createElement('strong');
        title.textContent = place.name;
        const note = document.createElement('span');
        note.textContent = index === 0 ? 'Первая точка дня' : place.category;
        const image = document.createElement('img');
        image.src = place.image;
        image.alt = '';
        image.width = 64;
        image.height = 48;
        image.loading = 'lazy';
        text.append(title, note, image);
        text.addEventListener('click', () => {
          selectPlanPlace(id);
          if (planMap?.loaded && matchMedia('(max-width: 860px)').matches) scrollToId('plan-map-stage');
        });
        li.append(time, marker, text);
        timeline.append(li);
      });
    });
    updateOriginTimeline(origin);
    selectPlanPlace(origin ? 'plan-origin' : ids[0], { focus: false });
    updatePlanMap(ids, true, updateMap);
    return true;
  }

  async function routeRequest(params) {
    if (!hasRouteApi() || !liveAI) return null;
    try {
      const response = await fetch(routeApiUrl('/api/route'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: params.days, interests: params.interests, mustVisit: params.mustVisit, pace: params.pace, transport: params.transport, notes: params.notes }),
        signal: AbortSignal.timeout(18000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (!Array.isArray(result.stopIds) || result.stopIds.length > 5 || result.stopIds.some(id => !places[id]) || params.mustVisit.some(id => !result.stopIds.includes(id))) throw new Error('Invalid route');
      return result;
    } catch (error) {
      return null;
    }
  }

  function selectedRequiredStops() {
    return $$('input[name="mustVisit"]:checked').map(input => input.value);
  }

  function validateRequiredStops(ids = selectedRequiredStops()) {
    const directions = [...new Set(ids.map(id => outsideRegion[id]).filter(Boolean))];
    if (directions.length > 1) {
      $('#planner-status').textContent = 'Для одного маршрута выберите одно направление за городом: Свияжск, Раифа или Болгар.';
      return false;
    }
    return true;
  }

  async function initializeMaps() {
    try {
      routeModule = await import('./map.js?v=21');
      const createRouteMap = routeModule.createRouteMap;
      const sharedOptions = {
        onPlaceSelect: id => setPlace(id),
        onFlyoverStop: id => setPlace(id, { focus: false, manual: false }),
        onSatelliteFailure: () => $('#map-status').textContent = 'Спутниковые снимки недоступны · переключитесь на векторную карту.',
        onTerrainFailure: () => $('#map-status').textContent = 'Модель рельефа недоступна · карта продолжит работать в плоском режиме.'
      };
      primaryMap = createRouteMap({
        ...sharedOptions,
        container: $('#main-map'),
        fallback: $('#main-map-fallback'),
        statusNode: $('#map-status'),
        fullscreenTarget: $('#map')
      });
      planMap = createRouteMap({
        ...sharedOptions,
        onPlaceSelect: id => selectPlanPlace(id),
        onFlyoverStop: id => selectPlanPlace(id, { focus: false }),
        onSatelliteFailure: () => $('#plan-map-status').textContent = 'Снимки недоступны. Остановки показаны на обычной карте.',
        onTerrainFailure: () => $('#plan-map-status').textContent = 'Рельеф недоступен. Маршрут показан на плоской карте.',
        container: $('#plan-map'),
        fallback: $('#plan-map-fallback'),
        statusNode: $('#plan-map-status'),
        fullscreenTarget: $('#plan-map-stage')
      });
      await Promise.all([
        primaryMap.ready.then(async ready => {
          if (!ready) return;
          primaryMap.applyQuality($('#map-quality').value);
          primaryMap.setLayerVisible(satelliteVisible);
          await updateLiveRoute(dayRoutes[activeDay], activeDay, { fit: true, animate: false });
          $('#route-fit').disabled = false;
          primaryMap.setSelectedPlace(selectedPlace);
        }),
        planMap.ready.then(async ready => {
          if (!ready) return;
          planMap.applyQuality($('#map-quality').value);
          planMap.setLayerVisible(satelliteVisible);
          await updatePlanMap(lastPlan, true, false);
          planMap.setSelectedPlace(selectedPlanPlace);
        })
      ]);
    } catch {
      const message = location.protocol === 'file:'
        ? 'Для живой карты откройте проект через npm start. Локальный подбор и список остановок работают без сервера.'
        : 'Не удалось запустить интерактивную карту. Остановки и маршрут по ссылке остаются доступны.';
      for (const fallback of [$('#main-map-fallback'), $('#plan-map-fallback')]) {
        fallback.parentElement.removeAttribute('data-loading-map');
        fallback.hidden = false;
        fallback.querySelector('span').textContent = message;
      }
      $('#map-status').textContent = message;
      $('#plan-map-status').textContent = message;
    }
  }

  $$('input[name="mustVisit"]').forEach(input => input.addEventListener('change', event => {
    const changed = event.currentTarget;
    const selected = selectedRequiredStops();
    if (changed.checked && outsideRegion[changed.value]) {
      const conflicting = selected.find(id => id !== changed.value && outsideRegion[id] && outsideRegion[id] !== outsideRegion[changed.value]);
      if (conflicting) {
        changed.checked = false;
        $('#planner-status').textContent = `В одном маршруте выберите одно загородное направление. «${places[conflicting].shortName || places[conflicting].name}» уже выбрано; «${places[changed.value].shortName || places[changed.value].name}» не добавлен.`;
        return;
      }
    }
    if (selected.length > 3) {
      changed.checked = false;
      $('#planner-status').textContent = 'Можно закрепить не больше трёх обязательных точек.';
      return;
    }
    validateRequiredStops(selected);
  }));

  $('#planner-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const params = {
      days: Number(form.get('days')) === 1 ? 1 : 2,
      interests: form.getAll('interest').filter(value => ['history', 'culture', 'nature', 'unesco'].includes(value)),
      mustVisit: form.getAll('mustVisit').filter(value => Object.hasOwn(places, value)),
      pace: ['relaxed', 'balanced', 'full'].includes(form.get('pace')) ? form.get('pace') : 'balanced',
      transport: ['public', 'pedestrian'].includes(form.get('transport')) ? form.get('transport') : 'car',
      notes: String(form.get('extra') || '').trim().slice(0, 140)
    };
    if (!validateRequiredStops(params.mustVisit)) return;
    const button = $('.planner-submit');
    button.disabled = true;
    button.querySelector('span').textContent = 'Подбираем…';
    $('#planner-status').textContent = 'Сверяем предпочтения с объектами из базы.';
    const remote = await routeRequest(params);
    const plan = { ...(remote || pickLocalRoute(params)), days: params.days, pace: params.pace, transport: params.transport };
    if (!remote && liveAI) $('#planner-status').textContent = 'Groq недоступен · показан локальный подбор';
    renderPlan(plan, true);
    if (matchMedia('(max-width: 860px)').matches) {
      $('#plan-title').focus({ preventScroll: true });
      scrollToId('plan-result');
    }
    button.disabled = false;
    button.querySelector('span').textContent = 'Собрать маршрут';
  });

  let copyFeedbackTimer;
  $('#copy-plan').addEventListener('click', async event => {
    const button = event.currentTarget;
    const status = $('#plan-copy-status');
    const origin = window.TNH_ROUTE_ORIGIN?.get();
    const start = origin ? `Начало: ${origin.label}\n` : '';
    const text = `Маршрут: ${$('#plan-title').textContent}\n${start}${lastPlan.map((id, i) => `${i + 1}. ${places[id].name}`).join('\n')}\nТемп: ${paceLabels[lastPace]} · ${lastPlanDays} ${lastPlanDays === 1 ? 'день' : 'дня'}\n\n${$('#plan-explanation').textContent}`;
    clearTimeout(copyFeedbackTimer);
    button.disabled = true;
    button.classList.remove('is-copied');
    button.classList.add('is-copying');
    button.setAttribute('aria-label', 'Копируем маршрут');
    button.title = 'Копируем маршрут';
    status.textContent = 'Копируем маршрут…';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const field = document.createElement('textarea');
      field.value = text;
      document.body.append(field);
      field.select();
      const copied = document.execCommand('copy');
      field.remove();
      button.focus({ preventScroll: true });
      if (!copied) {
        button.disabled = false;
        button.classList.remove('is-copying');
        button.classList.remove('is-copied');
        button.setAttribute('aria-label', 'Не удалось скопировать маршрут');
        button.title = 'Не удалось скопировать маршрут';
        status.textContent = 'Браузер запретил копирование.';
        clearTimeout(copyFeedbackTimer);
        copyFeedbackTimer = setTimeout(() => {
          button.setAttribute('aria-label', 'Скопировать маршрут');
          button.title = 'Скопировать маршрут';
          status.textContent = '';
        }, 4_000);
        return;
      }
    }
    button.disabled = false;
    button.classList.remove('is-copying');
    button.classList.add('is-copied');
    button.setAttribute('aria-label', 'Маршрут скопирован');
    button.title = 'Маршрут скопирован';
    status.textContent = 'Маршрут скопирован';
    clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = setTimeout(() => {
      button.classList.remove('is-copied');
      button.setAttribute('aria-label', 'Скопировать маршрут');
      button.title = 'Скопировать маршрут';
      status.textContent = '';
    }, 4_000);
  });

  const dayTabs = $$('.day-switch__tab');
  dayTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => renderDay(tab.dataset.day));
    tab.addEventListener('keydown', event => {
      const targets = { ArrowLeft: (index + dayTabs.length - 1) % dayTabs.length, ArrowRight: (index + 1) % dayTabs.length, Home: 0, End: dayTabs.length - 1 };
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      const next = dayTabs[targets[event.key]];
      next.focus();
      next.click();
    });
  });
  $('#route-fit').addEventListener('click', () => {
    if (primaryMap?.controller?.isPlaying) primaryMap.skip();
    else primaryMap?.fit();
  });
  $('#route-mode').addEventListener('change', event => {
    routeMode = event.currentTarget.value;
    dayModes[activeDay] = routeMode;
    updateLiveRoute(currentRouteIds, activeDay, { fit: true });
  });
  $('#planner-form').addEventListener('input', event => {
    if (event.target.closest('.origin-picker')) return;
    $('#planner-status').textContent = 'Чтобы применить изменения, нажмите «Собрать маршрут».';
  });
  window.addEventListener('tnh:originchange', event => {
    const origin = event.detail?.origin || null;
    $('#mini-from').textContent = origin?.label || defaultPlanStart(lastPlan);
    updateOriginTimeline(origin);
    selectPlanPlace(origin ? 'plan-origin' : lastPlan[0], { focus: false });
    updatePlanMap(lastPlan, true, false);
  });
  $('#map-quality').addEventListener('change', event => {
    primaryMap?.applyQuality(event.currentTarget.value);
    planMap?.applyQuality(event.currentTarget.value);
  });
  let satelliteVisible = true;
  $('#map-layer-toggle').addEventListener('click', event => {
    satelliteVisible = !satelliteVisible;
    primaryMap?.setLayerVisible(satelliteVisible);
    planMap?.setLayerVisible(satelliteVisible);
    event.currentTarget.setAttribute('aria-pressed', String(satelliteVisible));
  });
  $('#plan-fit').addEventListener('click', () => {
    if (planMap) planMap.fit({ duration: reduceMotion() ? 0 : 900 });
    else updatePlanMap(lastPlan, true, false);
  });
  $('#back-top').addEventListener('click', () => scrollToId('top'));

  const header = $('.masthead');
  const menuButton = $('.mobile-menu');
  const narrowHeader = matchMedia('(max-width: 860px)');
  function setMenu(open) {
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.firstChild.textContent = open ? 'Закрыть ' : 'Меню ';
    menuButton.lastElementChild.textContent = open ? '×' : '☰';
  }
  header.dataset.menuReady = 'true';
  menuButton.addEventListener('click', () => setMenu(menuButton.getAttribute('aria-expanded') === 'false'));
  header.addEventListener('click', event => {
    if (event.target.closest('a, #presentation-open')) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') {
      setMenu(false);
      menuButton.focus();
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!header.contains(event.target)) setMenu(false);
  });
  header.addEventListener('focusout', event => {
    if (event.relatedTarget && !header.contains(event.relatedTarget)) setMenu(false);
  });
  narrowHeader.addEventListener('change', () => setMenu(false));
  const navLinks = $$('.primary-nav a');
  function markCurrentSection() {
    const top = $('.masthead').getBoundingClientRect().bottom + 100;
    let current = '';
    for (const id of ['route', 'planner', 'notes']) {
      const bounds = document.getElementById(id).getBoundingClientRect();
      if (bounds.top <= top && bounds.bottom > top) current = id;
    }
    if (current === 'route' && location.hash === '#map') current = 'map';
    for (const link of navLinks) {
      if (link.hash === '#' + current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  let pendingNavFrame = false;
  function scheduleNavUpdate() {
    if (pendingNavFrame) return;
    pendingNavFrame = true;
    requestAnimationFrame(() => { pendingNavFrame = false; markCurrentSection(); });
  }
  window.addEventListener('scroll', scheduleNavUpdate, { passive: true });
  window.addEventListener('hashchange', scheduleNavUpdate);
  window.addEventListener('resize', scheduleNavUpdate);
  scheduleNavUpdate();

  const presentation = $('#presentation');
  const scenes = [
    { kicker: 'Сцена 1 · замысел', title: 'Две стороны одной Волги', copy: 'Двухдневный путь между историческим центром Казани и островом-градом Свияжском.', link: '#top' },
    { kicker: 'Сцена 2 · маршрут', title: 'От города к острову', copy: 'Первый день — кремль, татарская слобода и Казанка. Второй — дорога к острову и монастырский ансамбль.', link: '#route' },
    { kicker: 'Сцена 3 · география', title: 'Реки задают путь', copy: 'Свияжск расположен у слияния Волги, Свияги и Щуки. Положение острова объясняет его историческую роль.', link: '#map' },
    { kicker: 'Сцена 4 · искусственный интеллект', title: 'Подбор с проверкой', copy: 'Алгоритм использует локальный каталог. Groq может предложить порядок посещения только из известных точек — без выдуманных объектов.', link: '#planner' },
    { kicker: 'Сцена 5 · итог', title: 'Один берег — разные эпохи', copy: 'Маршрут показывает не только памятники, но и то, как речные пути связывали город, остров и культуры региона.', link: '#notes' }
  ];
  let sceneIndex = 0;
  function showScene(index) {
    sceneIndex = (index + scenes.length) % scenes.length;
    const scene = scenes[sceneIndex];
    presentation.dataset.scene = String(sceneIndex);
    $('#presentation-kicker').textContent = scene.kicker;
    $('#presentation-title').textContent = scene.title;
    $('#presentation-copy').textContent = scene.copy;
    $('#presentation-link').href = scene.link;
    $('#presentation-progress').style.width = `${((sceneIndex + 1) / scenes.length) * 100}%`;
    $('#presentation-link').textContent = sceneIndex === scenes.length - 1 ? 'Перейти к источникам ↘' : 'Перейти к разделу ↘';
    if (sceneIndex === scenes.length - 1) $('#presentation-link').href = '#sources';
  }
  let presentationRequestedFullscreen = false;
  function openPresentation() {
    presentation.hidden = false;
    presentation.showModal();
    document.body.classList.add('presentation-open');
    showScene(0);
    presentationRequestedFullscreen = !document.fullscreenElement && document.fullscreenEnabled;
    if (presentationRequestedFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    $('#presentation-close').focus();
  }
  function closePresentation() {
    presentation.close();
    if (presentationRequestedFullscreen && document.fullscreenElement === document.documentElement) {
      document.exitFullscreen().catch(() => {});
    }
    presentationRequestedFullscreen = false;
    presentation.hidden = true;
    document.body.classList.remove('presentation-open');
    (narrowHeader.matches ? menuButton : $('#presentation-open')).focus();
  }
  presentation.addEventListener('cancel', event => {
    event.preventDefault();
    closePresentation();
  });
  $('#presentation-open').addEventListener('click', openPresentation);
  $('#presentation-close').addEventListener('click', closePresentation);
  $('#presentation-prev').addEventListener('click', () => showScene(sceneIndex - 1));
  $('#presentation-next').addEventListener('click', () => showScene(sceneIndex + 1));
  $('#presentation-link').addEventListener('click', closePresentation);
  document.addEventListener('keydown', event => {
    if (presentation.hidden) return;
    if (event.key === 'Escape') closePresentation();
    if (event.key === 'ArrowRight' || event.key === 'PageDown') showScene(sceneIndex + 1);
    if (event.key === 'ArrowLeft' || event.key === 'PageUp') showScene(sceneIndex - 1);
  });

  renderDay(1);
  renderPlan({ ...pickLocalRoute({ days: 2, interests: ['history', 'culture', 'unesco'], transport: 'car', pace: 'balanced', mustVisit: [], notes: '' }), days: 2 });
  initializeMaps();
  if (hasRouteApi()) {
    fetch(routeApiUrl('/api/status')).then(response => response.ok ? response.json() : null).then(status => {
      liveAI = Boolean(status?.groqConfigured);
      if (liveAI) $('#planner-status').textContent = 'Groq настроен · при сбое сработает локальный подбор';
    }).catch(() => {});
  }
})();
