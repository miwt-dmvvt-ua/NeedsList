/* Progressive enhancement for HTTP/HTTPS hosting (GitHub Pages). Does not replace Supabase connectivity. */
(() => {
  const isHttp = location.protocol === 'http:' || location.protocol === 'https:';
  // Маніфест підключаємо лише на http(s): з file:// браузер блокує його (CORS) і засмічує консоль помилками.
  if (isHttp && !document.querySelector('link[rel="manifest"]')) {
    const l = document.createElement('link'); l.rel = 'manifest'; l.href = new URL('./manifest.webmanifest', document.baseURI).href;
    document.head.appendChild(l);
  }
  if (!isHttp || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('./service-worker.js', document.baseURI), { scope: './' })
      .catch(error => console.warn('NeedsList: service worker registration failed:', error));
  }, { once: true });
})();