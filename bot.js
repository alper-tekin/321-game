// Bilgisayar rakip. Hileye kaçmadan insan gibi davranması için cevabı "bilip bilmediği" oyuncunun
// ünlülüğüne bağlı bir olasılıktır; düşünme süresi ve hata payı zorluğa göre değişir.
// Hamleleri odaya insanın gönderdiği mesajlarla aynı yoldan yapar (bkz. modes/*.js içindeki bot).

export const LEVELS = {
  // known: yarı yarıya bildiği ünlülük | pace: süre çarpanı | slip: hata payı
  // stuck: zincirde halka başına takılma | words: bilmece kelimelerinden hatırladığı pay
  easy: { known: 64, pace: 1.4, slip: 0.3, stuck: 0.045, words: 0.45 },
  medium: { known: 51, pace: 1, slip: 0.16, stuck: 0.022, words: 0.65 },
  hard: { known: 32, pace: 0.65, slip: 0.05, stuck: 0.009, words: 0.88 },
};
export const DEFAULT_LEVEL = 'medium';

export function createBrain(level, rng = Math.random) {
  const { known, pace, slip, stuck, words } = LEVELS[level] ?? LEVELS[DEFAULT_LEVEL];
  return {
    chance: (p) => rng() < p,
    knows: (player) => rng() < 1 / (1 + Math.exp((known - (player.pop ?? 0)) / 7)),
    slips: () => rng() < slip,
    careless: () => rng() < slip, // stratejiyi boş verip rastgele oynar
    stuck: (links) => rng() < stuck * links,
    remembers: () => rng() < words,
    wait: (min, max) => Math.round((min + rng() * (max - min)) * pace),
    pick: (list) => list[Math.floor(rng() * list.length)],
    shuffle(list) {
      const a = [...list];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
  };
}
