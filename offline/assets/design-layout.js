(() => {
  const template = document.getElementById('classic-layout');
  if (document.documentElement.dataset.design === 'classic') {
    for (const style of document.querySelectorAll('link[data-modern-style]')) style.disabled = true;
    document.body.replaceChildren(template.content);
  } else {
    template.remove();
  }
  const link = document.querySelector('.design-switch');
  function updateDestination() {
    const url = new URL(location.href);
    url.searchParams.set('design', document.documentElement.dataset.design === 'classic' ? 'modern' : 'classic');
    link.href = url.href;
  }
  updateDestination();
  window.addEventListener('hashchange', updateDestination);
})();
