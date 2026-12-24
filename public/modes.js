// Oyunların görünen adı, bir cümlelik tanımı (brief) ve tam kuralı (rule). Kimlikler sunucudaki modes/index.js ile aynıdır.
// Kurallar modes/*.js'teki gerçek kurallarla aynı kalmalı.

export const HEADLINE = 'İki kişilik futbol bilgi yarışması';

export const MODES = [
  {
    id: 'classic', name: 'Klasik',
    brief: 'İki kulüpte de forma giymiş futbolcuyu rakibinden önce bulan puanı kazanır.',
    rule: 'Her oyuncu gizlice bir kulüp seçer ve seçimler aynı anda açılır. İki kulüpte de forma giymiş bir futbolcuyu ilk yazan, puanı kazanır.',
  },
  {
    id: 'country', name: 'Ülke',
    brief: 'Verilen kulüpte forma giymiş, verilen ülkeden bir futbolcuyu ilk bulan puanı kazanır.',
    rule: 'Bir oyuncu kulübü, diğeri ülkeyi belirler; görevler her tur değişir. O kulüpte forma giymiş, o ülkeden bir futbolcuyu ilk yazan, puanı kazanır.',
  },
  {
    id: 'grid', name: 'XOX',
    brief: 'Kulüp ve ülkelerin kesiştiği kutuları doğru futbolcularla doldurup üçlü yapan turu kazanır.',
    rule: 'Oyuncular sırayla bir kutu seçer ve satırla sütunun ikisine de uyan bir futbolcu yazar. Yanlış cevapta sıra rakibe geçer. Üçlüyü tamamlayan turu kazanır; üçlü çıkmazsa daha az hata yapan üstün sayılır.',
  },
  {
    id: 'career', name: 'Kariyer',
    brief: 'Forma giydiği kulüpler sırayla açılan gizli futbolcuyu ilk tanıyan puanı kazanır.',
    rule: 'Gizli futbolcunun kulüpleri, en az bilinenden en tanınmışına doğru sırayla açılır. Adını ilk yazan puanı kazanır; yanlış cevap veren kısa bir süre bekler.',
  },
  {
    id: 'chain', name: 'Zincir',
    brief: 'Her yeni isim bir öncekiyle aynı kulüpte oynamış olmalıdır; isim bulamayan turu kaybeder.',
    rule: 'Oyuncular sırayla, bir önceki futbolcuyla ortak kulübü olan bir isim söyler. Bağı kuran kulüp bir daha kullanılamaz; son söylenen futbolcunun kulübü kalmazsa kulüpleri yeniden açılır. Süre giderek kısalır. Süresinde isim bulamayan turu kaybeder.',
  },
  {
    id: 'common', name: 'Ortak takım',
    brief: 'İki futbolcunun da formasını giydiği kulübü ilk bulan puanı kazanır.',
    rule: 'Ekrana iki futbolcu gelir. İkisinin de formasını giydiği kulübü ilk yazan puanı kazanır; yanlış cevap veren kısa bir süre bekler.',
  },
  {
    id: 'wordleClub', name: 'Takım bilmecesi',
    brief: 'Gizli kulübün adını en fazla altı denemede, rakibinden önce çözen puanı kazanır.',
    rule: 'İki oyuncu aynı gizli kulübü arar ve altışar deneme hakkı vardır. Yeşil harf doğru yerdedir; sarı harf kelimede vardır ama yeri farklıdır. İlk çözen puanı kazanır.',
  },
  {
    id: 'wordlePlayer', name: 'Futbolcu bilmecesi',
    brief: 'Gizli futbolcunun soyadını en fazla altı denemede, rakibinden önce çözen puanı kazanır.',
    rule: 'İki oyuncu aynı gizli futbolcunun soyadını arar ve altışar deneme hakkı vardır. Yeşil harf doğru yerdedir; sarı harf kelimede vardır ama yeri farklıdır. İlk çözen puanı kazanır.',
  },
  {
    id: 'lineup', name: 'İlk 11',
    brief: 'Gerçek bir maçın ilk 11’inden en çok futbolcuyu bulan turu kazanır.',
    rule: 'Futbol tarihinden gerçek bir maçın ilk 11’i aranır. Formaya dokunulunca o futbolcunun soyadı harf harf, en fazla altı denemede bulunur. Üç dakikada daha çok futbolcu bulan turu kazanır.',
  },
];

export const modeOf = (id) => MODES.find((m) => m.id === id) ?? MODES[0];

export const LEVELS = [['easy', 'Kolay'], ['medium', 'Orta'], ['hard', 'Zor']];
