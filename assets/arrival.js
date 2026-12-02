// A short guided tour of the live page. Direct links keep their destination.
(() => {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches || location.hash || document.hidden ||
      performance.getEntriesByType('navigation')[0]?.type === 'back_forward') return;
  const key = 'tnh:arrival-seen';
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch { /* The tour can still play without storage. */ }

  const scenes = [
    ['#top', 'Татарстан', 'Две стороны одной Волги'],
    ['#route', 'Маршрут по дням', 'Из Казани в Свияжск'],
    ['#map-stage', 'На карте', 'По улицам и берегам'],
    ['.interlude', 'По Волге', 'От Казанки до Свияги'],
    ['#planner', 'Свой маршрут', 'Выберите свой путь'],
    ['#notes', 'Перед поездкой', 'Спланируйте остановки'],
    ['#sources', 'Источники', 'Узнайте больше о местах']
  ];
  const dialog = document.createElement('dialog');
  dialog.className = 'arrival-tour';
  dialog.setAttribute('aria-label', 'Знакомство с путеводителем');
  dialog.innerHTML = '<div class="arrival-curtain"></div><button type="button" autofocus>Пропустить <span aria-hidden="true">→</span></button><div class="arrival-caption"><small></small><strong></strong><div class="arrival-track"><i></i></div></div>';
  document.body.append(dialog);
  const curtain = dialog.querySelector('.arrival-curtain');
  const caption = dialog.querySelector('.arrival-caption');
  const label = caption.querySelector('small');
  const title = caption.querySelector('strong');
  const bar = caption.querySelector('i');
  const cycle = 1950;
  let frame;
  let shown = -1;
  function finish() {
    cancelAnimationFrame(frame);
    motion.removeEventListener('change', finish);
    document.removeEventListener('visibilitychange', finish);
    window.removeEventListener('pagehide', finish);
    document.documentElement.classList.remove('arrival-active');
    dialog.close();
    dialog.remove();
    window.scrollTo({top: 0, behavior: 'instant'});
  }
  function position(selector) {
    const target = document.querySelector(selector);
    const inset = document.querySelector('.masthead').getBoundingClientRect().height + 12;
    window.scrollTo({top: selector === '#top' ? 0 : target.getBoundingClientRect().top + scrollY - inset, behavior: 'instant'});
  }
  if (!dialog.showModal) { dialog.remove(); return; }
  dialog.showModal();
  document.documentElement.classList.add('arrival-active');
  dialog.querySelector('button').onclick = finish;
  dialog.oncancel = event => { event.preventDefault(); finish(); };
  motion.addEventListener('change', finish);
  document.addEventListener('visibilitychange', finish);
  window.addEventListener('pagehide', finish);
  const start = performance.now();
  function play(now) {
    const elapsed = now - start;
    const index = Math.floor(elapsed / cycle);
    const phase = elapsed % cycle;
    if (index > scenes.length || (index === scenes.length && phase >= 750)) { finish(); return; }
    if (index !== shown) {
      shown = index;
      const [selector, chapter, heading] = scenes[index] || scenes[0];
      position(selector);
      label.textContent = chapter;
      title.textContent = heading;
      if (index === scenes.length) dialog.classList.add('arrival-ending');
    }
    const fade = index === scenes.length ? 1 - phase / 750 :
      Math.max(index === 0 ? 0 : 1 - phase / 380, 1 - (cycle - phase) / 380, 0);
    curtain.style.opacity = String(fade);
    caption.style.opacity = index === scenes.length ? '0' : String(1 - fade);
    bar.style.transform = 'scaleX(' + Math.min(1, elapsed / (cycle * scenes.length)) + ')';
    frame = requestAnimationFrame(play);
  }
  frame = requestAnimationFrame(play);
})();
