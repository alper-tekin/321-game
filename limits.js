// Bellekte tutulan basit sınırlar: giriş denemesi sayacı ve aynı anda çalışan şifre hesabı sayısı.
// Sunucu tek kopya çalıştığı için bellek yeterli; yeniden başlayınca sayaçlar sıfırlanır.

// windowMs içinde limit kadar başarısız denemeden sonra anahtar pencere bitene kadar kilitli kalır
export function createLimiter({ limit, windowMs, maxKeys = 20_000, clock = Date.now }) {
  const hits = new Map(); // anahtar -> { count, reset }
  const prune = (now) => {
    for (const [k, h] of hits) if (h.reset <= now) hits.delete(k);
    while (hits.size >= maxKeys) hits.delete(hits.keys().next().value); // saldırı altında bellek şişmesin
  };
  return {
    // Kilitliyse kalan süre (ms), değilse 0
    blocked(key) {
      const h = hits.get(key);
      const now = clock();
      return h && h.reset > now && h.count >= limit ? h.reset - now : 0;
    },
    hit(key) {
      const now = clock();
      let h = hits.get(key);
      if (!h || h.reset <= now) {
        if (hits.size >= maxKeys) prune(now);
        h = { count: 0, reset: now + windowMs };
        hits.set(key, h);
      }
      h.count++;
    },
    clear(key) { hits.delete(key); },
  };
}

// Şifre hash'i bellek ve işlemci ister; aynı anda en çok size tanesi çalışır, fazlası sıra bekler
export function createSemaphore(size, maxQueue = 40) {
  let active = 0;
  const queue = [];
  return {
    async run(fn) {
      if (active >= size) {
        if (queue.length >= maxQueue) throw Object.assign(new Error('Sunucu şu an meşgul, biraz sonra tekrar dene.'), { status: 503 });
        await new Promise((resolve) => queue.push(resolve));
      }
      active++;
      try {
        return await fn();
      } finally {
        active--;
        queue.shift()?.();
      }
    },
  };
}
