if (document.documentElement.dataset.design === 'classic') await import('./classic-app.js?v=34');
else await import('./app.js?v=34');
