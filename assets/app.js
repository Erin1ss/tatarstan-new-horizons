(function () {
  'use strict';
  const data = window.TNH_DATA;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const places = data.places;
  let activeDay = 1;
  let selectedPlace = 'kremlin';
  let lastPlan = data.route.routeIds;
  let lastPlanDays = 2;
  let lastPace = 'balanced';
  let liveAI = false;
  let routeMode = 'pedestrian';
  let currentRouteIds = [];
  const outsideIds = new Set(['sviyazhsk', 'monastery', 'bolgar', 'raifa']);
  const outsideRegion = { sviyazhsk: 'island', monastery: 'island', bolgar: 'bolgar', raifa: 'raifa' };
  const placeOrder = ['kremlin', 'sloboda', 'embankment', 'sviyazhsk', 'monastery', 'raifa', 'bolgar'];
  const paceLabels = { relaxed: 'спокойно', balanced: 'в меру', full: 'насыщенно' };
  const hasRouteApi = () => {
    if (location.protocol === 'file:' || location.hostname.endsWith('github.io')) return false;
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return location.port === '4387';
    return location.port === '';
  };

  const safeText = (value, fallback = '') => typeof value === 'string' ? value : fallback;
  const scrollToId = (id) => document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth' });
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function setPlace(id) {
    const place = places[id];
    if (!place) return;
    selectedPlace = id;
    $('#place-image').src = place.image;
    $('#place-image').alt = place.alt;
    $('#place-number').textContent = place.number;
    $('#place-tag').textContent = place.tag;
    $('#place-title').textContent = place.name;
    $('#place-description').textContent = place.description;
    $('#place-source').href = place.source;
    $('#map-selected').textContent = place.name;
    $$('.map-marker').forEach(marker => marker.classList.toggle('is-selected', marker.dataset.place === id));
  }

  function pathFrom(ids) {
    const points = ids.map(id => places[id]?.map).filter(Boolean);
    if (points.length < 2) return '';
    return points.reduce((d, point, index) => {
      if (index === 0) return `M${point[0]} ${point[1]}`;
      const prior = points[index - 1];
      const midX = (prior[0] + point[0]) / 2;
      return `${d} Q${midX} ${prior[1]} ${midX} ${(prior[1] + point[1]) / 2} T${point[0]} ${point[1]}`;
    }, '');
  }

  function drawMap(ids, day = activeDay) {
    const line = $('#route-line');
    const visible = ids.filter(id => places[id]);
    if (visible.length >= 2) line.setAttribute('d', pathFrom(visible));
    else line.setAttribute('d', day === 1 ? pathFrom(['kremlin', 'sloboda', 'embankment']) : pathFrom(['kremlin', 'sviyazhsk', 'monastery']));
    const set = new Set(visible.length ? visible : day === 1 ? ['kremlin', 'sloboda', 'embankment'] : ['sviyazhsk', 'monastery']);
    $$('.map-marker').forEach(marker => marker.classList.toggle('is-muted', !set.has(marker.dataset.place)));
    const bolgar = $('.map-bolgar');
    if (bolgar) bolgar.classList.toggle('is-muted', !set.has('bolgar'));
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

  function yandexRouteUrl(ids, mode = routeMode, widget = false, forceFit = false) {
    const routePoints = routingIds(ids).map(id => places[id]).filter(Boolean);
    const routeText = routePoints.map(place => `${place.lat},${place.lon}`).join('~');
    const page = new URL(widget ? 'https://yandex.ru/map-widget/v1/' : 'https://yandex.ru/maps/');
    page.searchParams.set('mode', 'routes');
    page.searchParams.set('rtext', routeText);
    page.searchParams.set('rtt', mode === 'masstransit' || mode === 'public' ? 'mt' : mode === 'pedestrian' ? 'pd' : 'auto');
    if (widget) {
      const center = routePoints.reduce((sum, place) => [sum[0] + place.lat, sum[1] + place.lon], [0, 0]).map(value => value / routePoints.length);
      const span = Math.max(...routePoints.map(place => Math.abs(place.lat - center[0])), ...routePoints.map(place => Math.abs(place.lon - center[1])));
      const zoom = routePoints.some(place => outsideIds.has(place.id)) ? 7 : span >= .03 ? 11 : 12;
      page.searchParams.set('ll', `${center[1].toFixed(6)},${center[0].toFixed(6)}`);
      page.searchParams.set('via', routePoints.length > 2 ? '1' : '0');
      page.searchParams.set('z', String(zoom));
      page.searchParams.set('utm_source', 'maps');
      page.searchParams.set('utm_medium', 'mapframe');
      if (forceFit) page.searchParams.set('utm_campaign', `fit-${Date.now()}`);
    }
    return page.toString();
  }

  function updateRouteLink() {
    const link = $('#open-yandex-route');
    link.href = yandexRouteUrl(currentRouteIds);
  }

  function updateLiveRoute(ids, day) {
    currentRouteIds = routingIds(ids);
    updateRouteLink();
    if (location.protocol === 'file:') {
      $('#map-status').textContent = 'Офлайн доступна схема маршрута; Яндекс Карты откроются по ссылке при подключении к интернету.';
      return;
    }
    const frame = $('#yandex-map');
    const src = yandexRouteUrl(currentRouteIds, routeMode, true);
    if (frame.getAttribute('src') !== src) {
      frame.src = src;
      $('#map-status').textContent = 'Прокладываем маршрут на Яндекс Картах…';
    }
    frame.hidden = false;
    $('#map').classList.add('has-yandex');
    $('#map-provider').textContent = 'ЯНДЕКС КАРТЫ · МАРШРУТ';
  }

  function updatePlanMap(ids, forceFit = false) {
    const frame = $('#plan-yandex-map');
    const fallback = $('#plan-map-fallback');
    const url = yandexRouteUrl(ids, routeMode, false);
    $('#plan-open-yandex').href = url;
    const summary = `${ids.length} ${ids.length === 1 ? 'точка' : ids.length < 5 ? 'точки' : 'точек'} · ${lastPlanDays} ${lastPlanDays === 1 ? 'день' : 'дня'} · ${paceLabels[lastPace]}`;
    $('#plan-map-summary').textContent = summary;
    if (location.protocol === 'file:') {
      frame.hidden = true;
      fallback.hidden = false;
      $('#plan-map-status').textContent = 'Интерактивная карта доступна на опубликованной странице.';
      return;
    }
    fallback.hidden = true;
    frame.hidden = false;
    const src = yandexRouteUrl(ids, routeMode, true, forceFit);
    if (forceFit) {
      $('#plan-map-status').textContent = 'Умещаем все остановки в поле карты…';
      frame.src = 'about:blank';
      window.setTimeout(() => { frame.src = src; }, 30);
    } else if (frame.getAttribute('src') !== src) {
      frame.src = src;
      $('#plan-map-status').textContent = 'Строим маршрут на Яндекс Картах…';
    }
  }

  function renderDay(day) {
    activeDay = Number(day) === 2 ? 2 : 1;
    const route = data.itinerary[activeDay];
    $('#day-label').textContent = route.label;
    $('#day-duration').textContent = route.distance;
    $$('.day-switch__tab').forEach(tab => {
      const active = Number(tab.dataset.day) === activeDay;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    const list = $('#stop-list');
    list.replaceChildren();
    route.stops.forEach((stop, index) => {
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
      const body = document.createElement('button');
      body.type = 'button';
      body.className = 'stop__body';
      body.setAttribute('aria-label', place ? `${stop.time}. ${place.name}. Показать на карте` : `${stop.time}. ${stop.note}`);
      const heading = document.createElement('strong');
      heading.textContent = place ? place.shortName : stop.kind === 'pause' ? 'Обед и переезд' : 'Дорога';
      const text = document.createElement('span');
      text.textContent = stop.note;
      body.append(heading, text);
      if (place) body.addEventListener('click', () => setPlace(place.id));
      row.append(body);
      const interval = document.createElement('span');
      interval.className = 'stop__interval';
      interval.textContent = `${stop.time} — ${stop.end}`;
      row.append(interval);
      list.append(row);
      if (index === 0 && place) setPlace(place.id);
    });
    const visibleIds = activeDay === 1 ? ['kremlin', 'sloboda', 'embankment'] : ['kremlin', 'sviyazhsk', 'monastery'];
    drawMap(visibleIds, activeDay);
    updateLiveRoute(visibleIds, activeDay);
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
      : location.protocol === 'file:' ? 'Локальный подбор · схема офлайн, Яндекс Карты онлайн' : 'Локальный подбор · интерактивная карта онлайн';
    const transport = ['car', 'public', 'pedestrian'].includes(plan.transport) ? plan.transport : 'car';
    routeMode = transport === 'public' ? 'masstransit' : transport;
    const transportInput = $(`input[name="transport"][value="${transport}"]`);
    if (transportInput) transportInput.checked = true;
    const mainMode = $('#route-mode');
    if (mainMode) mainMode.value = routeMode;
    const island = ids.some(id => ['sviyazhsk', 'monastery'].includes(id));
    const bolgar = ids.includes('bolgar');
    const farthest = bolgar ? 'Болгар' : ids.includes('raifa') ? 'Раифа' : island ? 'Свияжск' : '';
    $('#mini-from').textContent = farthest ? 'Казань' : places[ids[0]]?.shortName || 'Маршрут';
    $('#mini-to').textContent = farthest || places[ids.at(-1)]?.shortName || 'Точки пути';
    $('#plan-distance').textContent = island ? '≈ 65 км от Казани · в одну сторону' : bolgar ? 'Отдельное направление · проверьте дорогу' : farthest ? 'Выезд за город · проверьте маршрут' : 'Переезды зависят от выбранных мест';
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
        const text = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = place.name;
        const note = document.createElement('span');
        note.textContent = index === 0 ? 'Первая точка дня' : place.category;
        text.append(title, note);
        li.append(time, marker, text);
        timeline.append(li);
      });
    });
    updatePlanMap(ids);
    if (updateMap) {
      drawMap(ids);
      updateLiveRoute(ids);
    }
    if (ids[0]) setPlace(ids[0]);
    return true;
  }

  async function routeRequest(params) {
    if (!hasRouteApi() || !liveAI) return null;
    try {
      const response = await fetch('/api/route', {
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

  $$('input[name="mustVisit"]').forEach(input => input.addEventListener('change', event => {
    const selected = selectedRequiredStops();
    if (selected.length > 3) {
      event.currentTarget.checked = false;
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
    if (!remote && liveAI) $('#planner-status').textContent = 'Groq временно недоступен · показан локальный подбор';
    renderPlan(plan, true);
    if (window.matchMedia('(max-width: 860px)').matches) window.setTimeout(() => scrollToId('plan-result'), 50);
    button.disabled = false;
    button.querySelector('span').textContent = 'Собрать маршрут';
  });

  $('#copy-plan').addEventListener('click', async () => {
    const text = `Маршрут: ${$('#plan-title').textContent}\n${lastPlan.map((id, i) => `${i + 1}. ${places[id].name}`).join('\n')}\nТемп: ${paceLabels[lastPace]} · ${lastPlanDays} ${lastPlanDays === 1 ? 'день' : 'дня'}\n\n${$('#plan-explanation').textContent}`;
    try {
      await navigator.clipboard.writeText(text);
      $('#planner-status').textContent = 'Маршрут скопирован';
    } catch {
      const field = document.createElement('textarea');
      field.value = text; document.body.append(field); field.select(); document.execCommand('copy'); field.remove();
      $('#planner-status').textContent = 'Маршрут скопирован';
    }
  });

  $$('.day-switch__tab').forEach(tab => tab.addEventListener('click', () => renderDay(tab.dataset.day)));
  $('#route-mode').addEventListener('change', event => {
    routeMode = event.currentTarget.value;
    updateLiveRoute(currentRouteIds);
  });
  $('#plan-fit').addEventListener('click', () => updatePlanMap(lastPlan, true));
  $('#plan-yandex-map').addEventListener('load', () => {
    if ($('#plan-yandex-map').getAttribute('src')?.startsWith('https://yandex.ru/map-widget/')) {
      $('#plan-map-status').textContent = 'Карта готова · масштабируйте и перемещайте её';
    }
  });
  $('#yandex-map').addEventListener('load', () => {
    $('#map-status').textContent = 'Карта Яндекса загружена. Чтобы изменить остановки, откройте маршрут в Картах.';
  });
  $$('.map-marker').forEach(marker => {
    const activate = () => setPlace(marker.dataset.place);
    marker.addEventListener('click', activate);
    marker.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); } });
  });
  $('.map-bolgar')?.addEventListener('click', () => setPlace('bolgar'));
  $('#back-top').addEventListener('click', () => scrollToId('top'));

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
    $('#presentation-kicker').textContent = scene.kicker;
    $('#presentation-title').textContent = scene.title;
    $('#presentation-copy').textContent = scene.copy;
    $('#presentation-link').href = scene.link;
    $('#presentation-progress').style.width = `${((sceneIndex + 1) / scenes.length) * 100}%`;
    $('#presentation-link').textContent = sceneIndex === scenes.length - 1 ? 'Перейти к источникам ↘' : 'Перейти к разделу ↘';
    if (sceneIndex === scenes.length - 1) $('#presentation-link').href = '#sources';
  }
  function openPresentation() {
    presentation.hidden = false; document.body.classList.add('presentation-open'); showScene(0); $('#presentation-close').focus();
    if (presentation.requestFullscreen && !document.fullscreenElement) presentation.requestFullscreen().catch(() => {});
  }
  function closePresentation() {
    presentation.hidden = true; document.body.classList.remove('presentation-open');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    $('#presentation-open').focus();
  }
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
  if (hasRouteApi()) {
    fetch('/api/status').then(response => response.ok ? response.json() : null).then(status => {
      liveAI = Boolean(status?.groqReady);
      if (liveAI) $('#planner-status').textContent = 'Groq подключён · локальный резервный подбор сохранён';
    }).catch(() => {});
  }
})();
