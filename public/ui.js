// Ekranların ortak parçaları: kısa yardımcılar, düğme dağıtımı ve isim önerili metin kutusu.

export const $ = (sel) => document.querySelector(sel);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const isWide = () => matchMedia('(min-width:900px) and (min-aspect-ratio:11/10)').matches; // üç sütunlu düzen (site.css ile aynı koşul)

// Değişmeyen parça yeniden çizilmez: yazılan metin, animasyon ve odak korunur
export function fill(sel, html) {
  const el = typeof sel === 'string' ? $(sel) : sel;
  if (!el || el.lastHtml === html) return;
  const from = el.contains(document.activeElement) ? document.activeElement.dataset : null;
  el.lastHtml = html;
  el.innerHTML = html;
  if (from?.do) el.querySelector(`[data-do="${CSS.escape(from.do)}"]${from.v === undefined ? '' : `[data-v="${CSS.escape(from.v)}"]`}`)?.focus({ preventScroll: true });
}

// Ortadaki kart her ekranda bir kez kurulur; aynı anahtarla gelen sonraki çizimler yalnız içindeki parçaları tazeler
let frameKey = null;
export function frame(key, html) {
  if (key === frameKey) return false;
  frameKey = key;
  fill('.kart', '');
  fill('.kart', html);
  return true;
}

export const setClass = (cls) => {
  const next = cls.replace(/\s+/g, ' ').trim();
  if (document.body.className !== next) document.body.className = next;
};

// Düğmeler ne yapacağını data-do ile, değerini data-v ile söyler
const actions = {};
export const onAction = (map) => Object.assign(actions, map);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (b && !b.disabled) actions[b.dataset.do]?.(b.dataset.v, b);
});

export function openDialog(html) {
  const d = $('dialog');
  d.innerHTML = html;
  if (!d.open) d.showModal();
}
export const closeDialog = () => { if ($('dialog').open) $('dialog').close(); };
onAction({ close: closeDialog });
$('dialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeDialog(); });

export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2600);
}

// Oyuncu adı; uzun ad telefonda daha küçük yazılır
export const nameTag = (name) => `<span class="ad ${[...name].length > 11 ? 'uzun' : ''}">${esc(name)}</span>`;

// Yanlış cevapta kutu sallanır
export function shakeForm() {
  const form = $('.cevap');
  if (!form) return;
  form.classList.remove('salla');
  void form.offsetWidth;
  form.classList.add('salla');
}

// Öneri listeli form. Liste tüm havuzdan aranır, geçerli cevapları ele vermez.
export const answerForm = (hint) => `<form class="cevap" autocomplete="off"><input id="guess" placeholder="${esc(hint)}" aria-label="${esc(hint)}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="send"><button class="gonder" id="guess-send">Gönder</button><div class="oneri" id="suggest"></div></form>`;

export function setHint(text) {
  const input = $('#guess');
  if (input.placeholder === text) return;
  input.placeholder = text;
  input.setAttribute('aria-label', text);
}

// search(metin) -> isim listesi; submit(metin) false dönerse yazılan silinmez
export function bindAnswerForm({ search, submit }) {
  const input = $('#guess');
  const box = $('#suggest');
  let list = [], active = -1, timer = null, leaving = null;

  const hide = () => {
    clearTimeout(timer);
    active = -1;
    list = [];
    box.innerHTML = '';
  };
  const mark = () => [...box.children].forEach((el, i) => el.classList.toggle('on', i === active));
  const choose = (name) => {
    input.value = name;
    hide();
    input.form.requestSubmit();
  };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      list = search(input.value).slice(0, innerWidth < 700 ? 3 : 6);
      active = -1;
      box.innerHTML = list.map((name, i) => `<button type="button" data-i="${i}">${esc(name)}</button>`).join('');
    }, 70);
  });
  input.addEventListener('keydown', (e) => {
    if (!list.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % list.length; mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = active <= 0 ? list.length - 1 : active - 1; mark(); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(list[active]); }
    else if (e.key === 'Escape') hide();
  });
  // Öneriye tıklarken odak kutudan kaymasın (telefonda klavye kapanmasın)
  box.addEventListener('mousedown', (e) => e.preventDefault());
  box.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-i]');
    if (btn) choose(list[Number(btn.dataset.i)]);
  });
  input.addEventListener('blur', () => { leaving = setTimeout(hide, 150); });
  input.addEventListener('focus', () => clearTimeout(leaving)); // hemen geri dönüldüyse yeni arama iptal olmasın
  input.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || input.disabled) return;
    hide();
    if (submit(text) === false) return;
    input.value = '';
    input.focus({ preventScroll: true });
  });
}
