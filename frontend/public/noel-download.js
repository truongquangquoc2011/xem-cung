(() => {
  const end = Date.parse('2026-12-26T00:00:00+07:00');
  const key = 'xemcung.noel.enabled';
  let timer;
  function refresh() {
    clearTimeout(timer);
    let enabled = true;
    try { enabled = localStorage.getItem(key) !== '0'; } catch {}
    const remaining = end - Date.now();
    document.documentElement.classList.toggle('noel-download', remaining > 0 && enabled);
    if (remaining > 0) timer = setTimeout(refresh, Math.min(remaining, 2147483647));
  }
  refresh();
  window.addEventListener('storage', refresh);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
})();
