if (document.documentElement.dataset.design === 'classic') await import('./classic-app.js?v=27');
else await import('./app.js?v=27');
