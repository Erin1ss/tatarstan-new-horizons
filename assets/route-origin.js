(() => {
  'use strict';

  const queryInput = document.getElementById('origin-query');
  const searchButton = document.getElementById('origin-search');
  const locationButton = document.getElementById('origin-location');
  const clearButton = document.getElementById('origin-clear');
  const resultsNode = document.getElementById('origin-results');
  const statusNode = document.getElementById('origin-status');
  const form = document.getElementById('planner-form');
  if (!queryInput || !searchButton || !locationButton || !clearButton || !resultsNode || !statusNode || !form) return;

  let origin = null;
  let lastSearchAt = 0;
  let searchCache = new Map();

  function notifyOriginChange() {
    window.dispatchEvent(new CustomEvent('tnh:originchange', { detail: { origin: origin ? { ...origin } : null } }));
  }

  function setOrigin(next, message = '') {
    const lat = Number(next?.lat);
    const lon = Number(next?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return false;
    origin = { label: String(next.label || 'Начальная точка').trim().slice(0, 180), lat, lon, source: next.source || 'search' };
    queryInput.value = origin.label;
    resultsNode.replaceChildren();
    resultsNode.hidden = true;
    clearButton.hidden = false;
    statusNode.textContent = message || `Начало маршрута: ${origin.label}. Сначала построим путь до первой остановки.`;
    notifyOriginChange();
    return true;
  }

  function clearOrigin({ clearQuery = true } = {}) {
    origin = null;
    if (clearQuery) queryInput.value = '';
    resultsNode.replaceChildren();
    resultsNode.hidden = true;
    clearButton.hidden = true;
    statusNode.textContent = 'Маршрут начнётся с первой остановки.';
    notifyOriginChange();
  }

  function showSearchResults(items) {
    const buttons = items.map((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'origin-picker__result';
      button.textContent = item.label;
      button.addEventListener('click', () => setOrigin(item, `Начало маршрута: ${item.label}. Сначала построим путь до первой остановки.`));
      return button;
    });
    resultsNode.replaceChildren(...buttons);
    resultsNode.hidden = buttons.length === 0;
  }

  async function searchAddress() {
    const query = queryInput.value.trim();
    if (query.length < 3) {
      statusNode.textContent = 'Введите адрес или название места — не меньше трёх символов.';
      queryInput.focus();
      return;
    }
    const cacheKey = query.toLocaleLowerCase('ru-RU');
    let items = searchCache.get(cacheKey);
    searchButton.disabled = true;
    resultsNode.replaceChildren();
    resultsNode.hidden = true;
    statusNode.textContent = items ? 'Выберите начальную точку.' : 'Ищем адрес…';
    try {
      if (!items) {
        const delay = Math.max(0, 1_100 - (Date.now() - lastSearchAt));
        if (delay) await new Promise(resolve => window.setTimeout(resolve, delay));
        lastSearchAt = Date.now();
        const url = new URL('https://nominatim.openstreetmap.org/search');
        url.search = new URLSearchParams({
          q: query,
          format: 'jsonv2',
          addressdetails: '0',
          limit: '5',
          countrycodes: 'ru',
          viewbox: '46.5,56.8,53.0,53.5',
          bounded: '0',
          'accept-language': 'ru'
        }).toString();
        const response = await fetch(url, {
          headers: { Accept: 'application/json' },
          referrerPolicy: 'unsafe-url',
          cache: 'force-cache',
          signal: AbortSignal.timeout(12_000)
        });
        if (!response.ok) throw new Error(`Geocoder returned HTTP ${response.status}`);
        const data = await response.json();
        items = Array.isArray(data) ? data.map(item => ({
          label: String(item.display_name || item.name || '').split(',').slice(0, 4).join(',').trim(),
          lat: Number(item.lat),
          lon: Number(item.lon),
          source: 'search'
        })).filter(item => item.label && Number.isFinite(item.lat) && Number.isFinite(item.lon)) : [];
        searchCache.set(cacheKey, items);
        if (searchCache.size > 20) searchCache = new Map([...searchCache].slice(-20));
      }
      if (!items.length) {
        statusNode.textContent = 'Не нашли это место. Уточните адрес и попробуйте ещё раз.';
        return;
      }
      showSearchResults(items);
      statusNode.textContent = `Результатов: ${items.length}. Выберите нужный адрес.`;
    } catch {
      statusNode.textContent = 'Поиск адреса сейчас недоступен. Попробуйте позже или укажите местоположение.';
    } finally {
      searchButton.disabled = false;
    }
  }

  function useCurrentLocation() {
    if (!window.isSecureContext || !navigator.geolocation) {
      statusNode.textContent = 'Определить местоположение не удалось. Введите адрес начала маршрута.';
      return;
    }
    locationButton.disabled = true;
    statusNode.textContent = 'Определяем местоположение…';
    navigator.geolocation.getCurrentPosition(position => {
      locationButton.disabled = false;
      const ok = setOrigin({
        label: 'Моё местоположение',
        lat: position.coords.latitude,
        lon: position.coords.longitude,
        source: 'geolocation'
      }, 'Текущая позиция выбрана. Сначала построим путь до первой остановки.');
      if (!ok) statusNode.textContent = 'Браузер вернул некорректные координаты. Найдите адрес вручную.';
    }, error => {
      locationButton.disabled = false;
      statusNode.textContent = error.code === 1
        ? 'Разрешите геолокацию в браузере или найдите адрес вручную.'
        : 'Не удалось определить местоположение. Попробуйте ещё раз или найдите адрес.';
    }, { enableHighAccuracy: false, timeout: 12_000, maximumAge: 60_000 });
  }

  queryInput.addEventListener('input', () => {
    if (origin && queryInput.value.trim() !== origin.label) clearOrigin({ clearQuery: false });
  });
  queryInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      searchAddress();
    }
  });
  searchButton.addEventListener('click', searchAddress);
  locationButton.addEventListener('click', useCurrentLocation);
  clearButton.addEventListener('click', () => clearOrigin());
  form.addEventListener('submit', event => {
    if (queryInput.value.trim() && !origin) {
      event.preventDefault();
      event.stopImmediatePropagation();
      statusNode.textContent = 'Выберите найденный адрес или очистите поле перед сборкой маршрута.';
      queryInput.focus();
    }
  });

  window.TNH_ROUTE_ORIGIN = Object.freeze({ get: () => origin ? { ...origin } : null, set: setOrigin, clear: clearOrigin });
})();
