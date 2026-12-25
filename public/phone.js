// Telefona kurulu sürümün farkları: Android uygulaması (android/) ve tarayıcıdan ana ekrana eklenen sürüm.
// Sıradan tarayıcı sekmesinde bunların hiçbiri devreye girmez.

import { $, closeDialog, onAction, openDialog } from './ui.js';

// Android uygulaması kendini tarayıcı kimliğinin sonundaki adla tanıtır (MainActivity.java)
export const inApp = /\bUcIkiBir\//.test(navigator.userAgent);
export const installed = inApp || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// ---------- Paylaşma ----------

// Android'in web görünümünde navigator.share yok; uygulama aynı işi Telefon köprüsüyle yapar
export const canShare = () => !!navigator.share || !!window.Telefon;
export function shareLink({ title, text, url }) {
  if (navigator.share) return navigator.share({ title, text, url });
  window.Telefon.paylas(title, `${text}\n${url}`);
}

// ---------- Geri tuşu ----------

let room = null; // app.js'ten gelir: { inRoom(), live(), leave() }
let guarded = false;

onAction({ backLeave: () => { closeDialog(); room.leave(); } });

// Geri: açık soruyu kapatır, odadaysa çıkmadan önce sorar, hesap ekranından girişe döner. Girişteyse false: uygulama kapanır.
function back() {
  if ($('dialog').open) closeDialog();
  else if (room.inRoom()) {
    openDialog(room.live()
      ? '<h2>Maçtan çık?</h2><p>Şimdi çıkarsan maçı kaybetmiş sayılırsın.</p><div><button type="button" class="don" data-do="close">Maça dön</button><button type="button" data-do="backLeave">Maçtan çık</button></div>'
      : '<h2>Odadan çık?</h2><p>Oda kapanır, girişe dönersin.</p><div><button type="button" class="don" data-do="close">Odada kal</button><button type="button" data-do="backLeave">Odadan çık</button></div>');
  } else if (location.hash) location.hash = '';
  else return false;
  return true;
}

// İlk ekran çizildi: uygulamanın açılış ekranı kalkar
export const firstDraw = () => window.Telefon?.hazir();

export function initPhone(hooks) {
  room = hooks;
  if (inApp) window.geriTusu = back;
  if (!installed || inApp) return;
  // Ana ekrana eklenen sürüm: odadayken geçmişe bir basamak konur, geri tuşu uygulamadan çıkarmak yerine onu harcar
  window.addEventListener('popstate', () => {
    if (!guarded) return;
    history.pushState(null, '');
    back();
  });
  // Çevrimdışı açılış kaydını yalnız kurulu sürüm açar
  navigator.serviceWorker?.register('/sw.js').catch(() => {});
}

// Her çizimde çağrılır: odaya girince basamağı koyar, çıkınca geri alır
export function guardBack() {
  if (!installed || inApp || guarded === room.inRoom()) return;
  guarded = !guarded;
  if (guarded) history.pushState(null, '');
  else history.back();
}
