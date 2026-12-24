// Elo puanı. Herkes 1000'den başlar; yalnız iki hesaplı oyuncunun maçında, sunucuda hesaplanır.
// Kazananın aldığı puanı kaybeden verir (toplam değişmez). Aynı iki hesap 24 saat içinde tekrar tekrar
// oynarsa her yeni maçta değişim yarıya iner: puan kasmak için birbirine maç verdirmek işe yaramaz.

export const START_RATING = 1000;
export const K_FACTOR = 32;
export const PAIR_WINDOW_HOURS = 24;

// a'nın b'ye karşı beklenen skoru (0-1)
export const expectedScore = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));

// previous: aynı iki hesabın son 24 saatte oynadığı önceki dereceli maç sayısı
export const pairFactor = (previous) => 0.5 ** Math.max(0, previous);

// Kazananın puan artışı (kaybedenin düşüşü aynı)
export const winnerGain = (winner, loser, factor = 1) => Math.round(K_FACTOR * factor * (1 - expectedScore(winner, loser)));
