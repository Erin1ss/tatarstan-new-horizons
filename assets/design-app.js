if (document.documentElement.dataset.design === 'classic') await import('./classic-app.js?v=20');
else await import('./app.js?v=20');
