// Oyun modlarının lobide görünen adı, kısa etiketi, kuralı ve simgesi. Kimlikler sunucudaki modes/index.js ile aynıdır.

const icon = (body) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const MODES = [
  {
    id: 'classic', name: 'Klasik', line: 'İki takımda da oynamış birini rakibinden önce yaz.',
    how: 'İkiniz de gizlice bir takım seçersiniz. İki takımda da oynamış bir futbolcuyu ilk yazan puanı alır.',
    icon: icon('<circle cx="9" cy="12" r="6.5"/><circle cx="15" cy="12" r="6.5"/>'),
  },
  {
    id: 'country', name: 'Ülke', line: 'O takımda oynamış, o ülkeden birini rakibinden önce yaz.',
    how: 'Biriniz takım, öbürünüz ülke seçer; roller her tur değişir. O takımda oynamış o ülkeden bir futbolcuyu ilk yazan puanı alır.',
    icon: icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.5 3.5 3.5 14.5 0 18M12 3c-3.5 3.5-3.5 14.5 0 18"/>'),
  },
  {
    id: 'grid', name: 'XOX', line: 'Satıra da sütuna da uyan futbolcuyu yaz, üçle.',
    how: 'Sıran gelince bir kutu seç, satırına ve sütununa birden uyan futbolcuyu yaz. Yanlış cevapta sıra rakibe geçer. Üçleyen turu alır; tahta dolarsa daha az hata yapan kazanır.',
    icon: icon('<path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>'),
  },
  {
    id: 'career', name: 'Kariyer', line: 'Kulüpleri teker teker açılan futbolcuyu ilk sen bil.',
    how: 'Gizli futbolcunun kulüpleri az bilinenden çok bilinene doğru teker teker açılır. Adını ilk yazan puanı alır, yanlış yazan kısa süre bekler.',
    icon: icon('<path d="M3 20h5v-5h5v-5h5V5h3"/>'),
  },
  {
    id: 'chain', name: 'Zincir', line: 'Bir öncekiyle aynı takımda oynamış birini söyle, takılan kaybeder.',
    how: 'Önceki futbolcuyla ortak kulübü olan birini söyle. Kullanılan kulüp yanar ve süre giderek kısalır. Takılan turu kaybeder.',
    icon: icon('<rect x="2" y="8" width="11" height="8" rx="4"/><rect x="11" y="8" width="11" height="8" rx="4"/>'),
  },
  {
    id: 'common', name: 'Ortak takım', line: 'İkisinin de oynadığı takımı rakibinden önce yaz.',
    how: 'İki futbolcu gösterilir. İkisinin de oynadığı takımı ilk yazan puanı alır, yanlış yazan kısa süre bekler.',
    icon: icon('<path d="M12 3l8 3v5c0 5-3.5 8.500-8 10-4.500-1.500-8-5-8-10V6z"/>'),
  },
  {
    id: 'wordleClub', name: 'Takım bilmecesi', line: 'Gizli takımı altı denemede, rakibinden önce bul.',
    how: 'İkiniz de aynı gizli takımı ararsınız, 6 hakkınız var. Yeşil harf yerinde, sarı harf kelimede ama başka yerde. İlk bulan puanı alır.',
    icon: icon('<rect x="2" y="8" width="6" height="8" rx="1.5"/><rect x="9" y="8" width="6" height="8" rx="1.5" fill="currentColor"/><rect x="16" y="8" width="6" height="8" rx="1.5"/>'),
  },
  {
    id: 'wordlePlayer', name: 'Futbolcu bilmecesi', line: 'Gizli futbolcunun soyadını altı denemede bul.',
    how: 'İkiniz de aynı gizli futbolcunun soyadını ararsınız, 6 hakkınız var. Yeşil harf yerinde, sarı harf kelimede ama başka yerde. İlk bulan puanı alır.',
    icon: icon('<circle cx="12" cy="7" r="4"/><path d="M4.500 21c0-4.200 3.300-7 7.500-7s7.500 2.800 7.500 7"/>'),
  },
  { id: 'lineup', name: 'İlk 11', line: 'Gerçek bir maçın ilk 11’ini rakibinden önce tamamla.' },
];

export const modeOf = (id) => MODES.find((m) => m.id === id) ?? MODES[0];

export const LEVELS = [['easy', 'Kolay'], ['medium', 'Orta'], ['hard', 'Zor']];
