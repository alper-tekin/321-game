// Profildeki rozetler. Maç kaydedilirken hesabın o anki istatistiklerine bakılır; kazanılan rozet bir daha verilmez.

export const BADGES = [
  { id: 'ilk-mac', name: 'İlk düdük', desc: 'Hesabınla ilk maçını bitirdin.', test: (c) => c.played >= 1 },
  { id: 'ilk-galibiyet', name: 'İlk galibiyet', desc: 'İlk maçını kazandın.', test: (c) => c.wins >= 1 },
  { id: 'dereceli', name: 'Dereceli', desc: 'Hesabı olan bir rakibi Elo maçında yendin.', test: (c) => c.rated && c.won },
  { id: 'seri-3', name: 'Üç üst üste', desc: 'Üç maçı arka arkaya kazandın.', test: (c) => c.streak >= 3 },
  { id: 'seri-5', name: 'Beş üst üste', desc: 'Beş maçı arka arkaya kazandın.', test: (c) => c.streak >= 5 },
  { id: 'galibiyet-10', name: '10 galibiyet', desc: 'Toplam 10 maç kazandın.', test: (c) => c.wins >= 10 },
  { id: 'galibiyet-50', name: '50 galibiyet', desc: 'Toplam 50 maç kazandın.', test: (c) => c.wins >= 50 },
  { id: 'cok-yonlu', name: 'Çok yönlü', desc: 'Bütün oyunlarda en az bir maç kazandın.', test: (c) => c.modesWon >= c.modeCount },
  { id: 'makine', name: 'Makineyi yendin', desc: 'Bilgisayarı zor seviyede yendin.', test: (c) => c.won && c.opponent === 'bot' && c.level === 'hard' },
  { id: 'gol-yemeden', name: 'Gol yemeden', desc: 'Rakibine hiç puan vermeden en az 3 puanlık bir maç kazandın.', test: (c) => c.won && c.reason === 'normal' && c.target >= 3 && c.theirScore === 0 },
  { id: 'tam-kadro', name: 'Tam kadro', desc: 'İlk 11’de on bir ismin hepsini buldun.', test: (c) => c.feats.includes('lineup11') },
  { id: 'elo-1100', name: '1100', desc: 'Genel Elo puanın 1100’e ulaştı.', test: (c) => c.rating >= 1100 },
  { id: 'elo-1200', name: '1200', desc: 'Genel Elo puanın 1200’e ulaştı.', test: (c) => c.rating >= 1200 },
];

export const badgeInfo = (id) => {
  const b = BADGES.find((x) => x.id === id);
  return b ? { id: b.id, name: b.name, desc: b.desc } : null;
};

// Bu maçla kazanılan yeni rozetlerin kimlikleri
export function newBadges(context, have) {
  return BADGES.filter((b) => !have.has(b.id) && b.test(context)).map((b) => b.id);
}
