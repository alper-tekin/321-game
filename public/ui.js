// Ekranların ortak parçaları: kısa yardımcılar ve isim önerili metin kutusu.

export const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

// Telefonda odak ekran klavyesini açar; uzun soruların üstünü kapatmamak için yalnızca fareli cihazda verilir
export const hasMouse = matchMedia('(pointer: fine)').matches;

export const $ = (sel) => app.querySelector(sel);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const logoImg = (logo, cls) => logo ? `<img class="${cls}" src="${esc(logo)}" alt="" loading="lazy" decoding="async">` : '';
// Yüklenemeyen arma kaldırılır. Satır içi onerror güvenlik politikasına takılır; tek dinleyici hepsine yeter.
document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement) e.target.remove(); }, true);

// Değişmeyen parça yeniden çizilmez: odak ve animasyon korunur
export function fill(sel, html) {
  const el = $(sel);
  if (el && el.lastHtml !== html) { el.lastHtml = html; el.innerHTML = html; }
}

// Yanlış cevapta tahmin kutusu sallanır
export function shakeForm() {
  const form = $('#guess-form');
  form.classList.remove('shake');
  void form.offsetWidth;
  form.classList.add('shake');
}

export function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// Öneri listeli form. Liste tüm havuzdan aranır, geçerli cevapları ele vermez.
export const answerForm = (placeholder, button = 'Gönder') => `
  <div class="guess-area">
    <form class="guess-form" id="guess-form" autocomplete="off">
      <input id="guess" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="send">
      <button class="primary" id="guess-send">${button}</button>
    </form>
    <div class="suggest" id="suggest" hidden></div>
  </div>`;

// search(metin) -> isim listesi; submit(metin) false dönerse yazılan silinmez
export function bindAnswerForm({ search, submit }) {
  const input = $('#guess');
  const box = $('#suggest');
  let list = [], active = -1, timer = null, leaving = null;

  const hide = () => {
    clearTimeout(timer);
    box.hidden = true;
    active = -1;
    list = [];
    box.innerHTML = '';
  };
  const mark = () => {
    [...box.children].forEach((el, i) => el.classList.toggle('active', i === active));
    box.children[active]?.scrollIntoView({ block: 'nearest' });
  };
  const choose = (name) => {
    input.value = name;
    hide();
    $('#guess-form').requestSubmit();
  };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      list = search(input.value);
      active = -1;
      if (!list.length) { box.hidden = true; return; }
      box.innerHTML = list.map((name, i) => `<button type="button" data-i="${i}">${esc(name)}</button>`).join('');
      box.hidden = false;
    }, 70);
  });
  input.addEventListener('keydown', (e) => {
    if (box.hidden || !list.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % list.length; mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + list.length) % list.length; mark(); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(list[active]); }
    else if (e.key === 'Escape') hide();
  });
  // Öneriye tıklarken input odağı kaymasın (mobilde klavye kapanmasın)
  box.addEventListener('mousedown', (e) => e.preventDefault());
  box.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-i]');
    if (btn) choose(list[Number(btn.dataset.i)]);
  });
  input.addEventListener('blur', () => { leaving = setTimeout(hide, 150); });
  input.addEventListener('focus', () => clearTimeout(leaving)); // hemen geri dönüldüyse yeni arama iptal olmasın
  $('#guess-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    hide();
    if (submit(text) === false) return;
    input.value = '';
    input.focus();
  });
}
