(function () {
  'use strict';
  const data = window.TNH_DATA;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const places = data.places;
  let activeDay = 1;
  let selectedPlace = 'kremlin';
  let lastPlan = data.route.routeIds;
  let liveAI = false;
  let routeMode = 'pedestrian';
  let currentRouteIds = [];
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

  function routingIds(ids, day) {
    if (day === 1) return ['kremlin', 'sloboda', 'embankment'];
    if (day === 2) return ['kremlin', 'sviyazhsk', 'monastery', 'kremlin'];
    const points = [...new Set(ids.filter(id => places[id]))];
    if (points.length < 2) {
      const other = points[0] === 'kremlin' ? 'sloboda' : 'kremlin';
      points.push(other);
    }
    const outside = points.some(id => ['sviyazhsk', 'monastery', 'bolgar', 'raifa'].includes(id));
    if (outside && points[0] !== 'kremlin') points.unshift('kremlin');
    if (outside && points.at(-1) !== 'kremlin') points.push('kremlin');
    return points.slice(0, 8);
  }

  function updateRouteLink() {
    const points = currentRouteIds.map(id => places[id]).filter(Boolean);
    const routeText = points.map(place => `${place.lat},${place.lon}`).join('~');
    const link = $('#open-yandex-route');
    const url = new URL('https://yandex.ru/maps/');
    url.searchParams.set('mode', 'routes');
    url.searchParams.set('rtext', routeText);
    url.searchParams.set('rtt', routeMode === 'masstransit' ? 'mt' : routeMode === 'pedestrian' ? 'pd' : 'auto');
    link.href = url.toString();
  }

  function updateLiveRoute(ids, day) {
    currentRouteIds = routingIds(ids, day);
    updateRouteLink();
    if (location.protocol === 'file:') {
      $('#map-status').textContent = 'Офлайн доступна схема маршрута; Яндекс Карты откроются по ссылке при подключении к интернету.';
      return;
    }
    const placesOnRoute = currentRouteIds.map(id => places[id]).filter(Boolean);
    const center = placesOnRoute.reduce((sum, place) => [sum[0] + place.lat, sum[1] + place.lon], [0, 0]).map(value => value / placesOnRoute.length);
    const zoom = placesOnRoute.some(place => ['Свияжск', 'Болгар', 'Зеленодольский район'].includes(place.city)) ? '7' : '12';
    const widget = new URL('https://yandex.ru/map-widget/v1/');
    widget.searchParams.set('ll', `${center[1].toFixed(6)},${center[0].toFixed(6)}`);
    widget.searchParams.set('mode', 'routes');
    widget.searchParams.set('rtext', placesOnRoute.map(place => `${place.lat},${place.lon}`).join('~'));
    widget.searchParams.set('rtt', routeMode === 'masstransit' ? 'mt' : routeMode === 'pedestrian' ? 'pd' : 'auto');
    widget.searchParams.set('via', placesOnRoute.length > 2 ? '1' : '0');
    widget.searchParams.set('z', zoom);
    widget.searchParams.set('utm_source', 'maps');
    widget.searchParams.set('utm_medium', 'mapframe');
    const frame = $('#yandex-map');
    const src = widget.toString();
    if (frame.getAttribute('src') !== src) {
      frame.src = src;
      $('#map-status').textContent = 'Прокладываем маршрут на Яндекс Картах…';
    }
    frame.hidden = false;
    $('#map').classList.add('has-yandex');
    $('#map-provider').textContent = 'ЯНДЕКС КАРТЫ · МАРШРУТ';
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
    let ids;
    if (Number(params.days) === 1) {
      const focus = interests.includes('nature') ? ['embankment', 'raifa'] : ['kremlin', 'sloboda'];
      ids = focus.filter(id => places[id]);
      if (interests.includes('unesco')) ids = ['kremlin'];
    } else if (interests.includes('unesco')) {
      ids = ['kremlin', 'sviyazhsk', 'monastery'];
      if (interests.includes('culture')) ids.splice(1, 0, 'sloboda');
    } else if (interests.includes('nature')) {
      ids = ['kremlin', 'embankment', 'raifa'];
      if (interests.includes('culture')) ids.splice(1, 0, 'sloboda');
    } else {
      ids = ['kremlin', 'sloboda', 'sviyazhsk'];
    }
    ids = [...new Set(ids)].slice(0, 5);
    const hasIsland = ids.some(id => ['sviyazhsk', 'monastery'].includes(id));
    const hasKazan = ids.some(id => ['kremlin', 'sloboda', 'embankment'].includes(id));
    const farthest = ids.includes('bolgar') ? 'Болгар' : ids.includes('raifa') ? 'Раифа' : hasIsland ? 'Свияжск' : '';
    $('#mini-from').textContent = hasKazan || farthest ? 'Казань' : places[ids[0]]?.city || 'Маршрут';
    $('#mini-to').textContent = farthest || places[ids[ids.length - 1]]?.city || 'Точки пути';
    const title = hasIsland && hasKazan ? 'Казань · Свияжск' : ids.map(id => places[id].city).filter((city, i, all) => all.indexOf(city) === i).join(' · ');
    const explanation = hasIsland
      ? 'Подбор соединяет речную географию с двумя разными историческими пространствами. Порядок и время лучше уточнить перед поездкой.'
      : interests.includes('nature')
        ? 'Маршрут оставляет больше времени для берега и природных ландшафтов рядом с городом.'
        : 'Собраны близкие городские объекты: меньше переездов, больше времени на прогулку.';
    return { stopIds: ids, explanation, mode: 'local' };
  }

  function renderPlan(plan, updateMap = false) {
    const ids = [...new Set((plan.stopIds || []).filter(id => places[id]))].slice(0, 5);
    if (!ids.length) return false;
    lastPlan = ids;
    $('#plan-title').textContent = ids.map(id => places[id].city).filter((city, i, all) => all.indexOf(city) === i).join(' · ');
    $('#plan-explanation').textContent = safeText(plan.explanation, 'Объекты выбраны из проверенной локальной базы.');
    const groqMode = plan.mode === 'groq';
    $('#mode-stamp').textContent = groqMode ? 'GROQ · ИИ-ПОДБОР' : 'ЛОКАЛЬНЫЙ ПОДБОР';
    $('#planner-status').textContent = groqMode ? 'Groq предложил порядок из локальной базы объектов.' : 'Локальный подбор · без интернета';
    const island = ids.some(id => ['sviyazhsk', 'monastery'].includes(id));
    const bolgar = ids.includes('bolgar');
    $('#plan-distance').textContent = island ? '≈ 65 км · дорога в одну сторону' : bolgar ? 'Отдельная поездка · проверьте дорогу' : ids.includes('raifa') ? 'Дорога за город · проверьте маршрут' : 'Переезды зависят от выбранных мест';
    const timeline = $('#plan-timeline');
    timeline.replaceChildren();
    const outsideIds = new Set(['sviyazhsk', 'monastery', 'bolgar', 'raifa']);
    const dayGroups = Number(plan.days) === 2 && ids.some(id => outsideIds.has(id))
      ? [
          { label: 'День 1 · Казань', ids: ids.filter(id => !outsideIds.has(id)) },
          { label: 'День 2 · за городом', ids: ids.filter(id => outsideIds.has(id)) }
        ].filter(group => group.ids.length)
      : [{ label: Number(plan.days) === 2 ? 'План на два дня' : 'День 1', ids }];
    dayGroups.forEach((group, dayIndex) => {
      const heading = document.createElement('li');
      heading.className = 'plan-day-heading';
      heading.textContent = group.label;
      timeline.append(heading);
      const dayTimes = dayIndex === 0 ? ['09:30', '12:40', '16:00'] : ['10:15', '12:00', '14:30'];
      group.ids.forEach((id, index) => {
      const stop = { id, time: dayTimes[index] || '16:00' };
      const place = places[stop.id];
      const li = document.createElement('li');
      li.className = 'plan-stop';
      const time = document.createElement('time');
      time.textContent = stop.time;
      const marker = document.createElement('span');
      marker.className = 'plan-stop__marker';
      marker.setAttribute('aria-hidden', 'true');
      const text = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = place.name;
      const note = document.createElement('span');
      note.textContent = index === 0 ? 'Начало маршрута' : place.category;
      text.append(title, note);
      li.append(time, marker, text);
      timeline.append(li);
      });
    });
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
        body: JSON.stringify({ days: params.days, interests: params.interests, transport: params.transport, notes: params.notes }),
        signal: AbortSignal.timeout(18000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (!Array.isArray(result.stopIds) || result.stopIds.length > 5 || result.stopIds.some(id => !places[id])) throw new Error('Invalid route');
      return result;
    } catch (error) {
      return null;
    }
  }

  $('#planner-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const params = {
      days: Number(form.get('days')) === 1 ? 1 : 2,
      interests: form.getAll('interest').filter(value => ['history', 'culture', 'nature', 'unesco'].includes(value)),
      transport: form.get('transport') === 'public' ? 'public' : 'car',
      notes: String(form.get('extra') || '').trim().slice(0, 140)
    };
    const button = $('.planner-submit');
    button.disabled = true;
    button.querySelector('span').textContent = 'Подбираем…';
    $('#planner-status').textContent = 'Сверяем предпочтения с объектами из базы.';
    const remote = await routeRequest(params);
    const plan = { ...(remote || pickLocalRoute(params)), days: params.days };
    if (!remote && liveAI) $('#planner-status').textContent = 'Groq временно недоступен · показан локальный подбор';
    renderPlan(plan, true);
    button.disabled = false;
    button.querySelector('span').textContent = 'Собрать маршрут';
  });

  $('#copy-plan').addEventListener('click', async () => {
    const text = `Маршрут: ${$('#plan-title').textContent}\n${lastPlan.map((id, i) => `${i + 1}. ${places[id].name}`).join('\n')}\n\n${$('#plan-explanation').textContent}`;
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
  renderPlan({ ...pickLocalRoute({ days: 2, interests: ['history', 'culture', 'unesco'], transport: 'car', notes: '' }), days: 2 });
  if (hasRouteApi()) {
    fetch('/api/status').then(response => response.ok ? response.json() : null).then(status => {
      liveAI = Boolean(status?.groqReady);
      if (liveAI) $('#planner-status').textContent = 'Groq подключён · локальный резервный подбор сохранён';
    }).catch(() => {});
  }
})();
