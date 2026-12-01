(() => {
  const key = 'tnh:design';
  const requested = new URLSearchParams(location.search).get('design');
  let design = requested;
  try {
    if (requested === 'classic' || requested === 'modern') localStorage.setItem(key, requested);
    else design = localStorage.getItem(key);
  } catch { /* The URL still selects the layout when storage is unavailable. */ }
  document.documentElement.dataset.design = design === 'classic' ? 'classic' : 'modern';
})();
