// Hesap servisini açar. İlk bağlantı kurulamazsa oyun hesapsız sürer, arka planda yeniden denenir;
// veritabanı gelince hesaplar sunucu yeniden başlatılmadan açılır.

const RETRY_MS = [5_000, 15_000, 60_000, 300_000]; // sonuncusu bağlanana kadar yinelenir

// open: servisi veren işlev. Dönen işlev o anki servisi (ilk deneme sürüyorsa sözünü, kapalıysa null) verir.
export function keepConnecting(open, { log = console } = {}) {
  let current;
  const attempt = async (failures) => {
    try {
      current = await open();
      if (failures) log.log(`Veritabanı ${failures + 1}. denemede bağlandı, hesaplar açık`);
    } catch (err) {
      const wait = RETRY_MS[Math.min(failures, RETRY_MS.length - 1)];
      log.error(`Veritabanına bağlanılamadı, ${wait / 1000} saniye sonra yeniden denenecek:`, err.message);
      current = null;
      setTimeout(() => attempt(failures + 1), wait).unref?.();
    }
    return current;
  };
  current = attempt(0);
  return () => current;
}
