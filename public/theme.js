(() => {
  let preference = 'system';
  try { preference = localStorage.getItem('tradelens-theme') || 'system'; } catch {}
  document.documentElement.dataset.theme = preference === 'system'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : preference;
})();
