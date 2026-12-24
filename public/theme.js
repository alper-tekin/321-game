// İki görünüm: gri (varsayılan) ve açık. Seçim localStorage'da saklanır, <html data-renk="..."> olarak uygulanır.
// index.html'deki satır içi betik ilk çizimden önce aynı seçimi uygular; eski "light" teması açık sayılır.

export function toggleTheme() {
  const next = document.documentElement.dataset.renk === 'acik' ? 'gri' : 'acik';
  document.documentElement.dataset.renk = next;
  try { localStorage.setItem('renk', next); } catch {}
}
