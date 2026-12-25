// build-lineups.mjs'in taradığı sayfaların dışında kalan efsane maçların ilk 11'leri (1993 öncesi finaller, 2026).
// Kaynak: İngilizce Vikipedi'deki maç sayfaları, elle aktarıldı. Futbolcular data/football.json'da ada göre aranır ve
// o ülkede / o kulüpte oynamış olmaları şart koşulur; bulunamayan ya da karışan olursa derleme durur.
// Biçim: takım | rakip | maç | tarih | skor | football.json'daki ülke ya da kulüp adı ("," ile birden çok)
//        MEVKİ no Ad; … (kayıttaki ad farklıysa Ad=Kayıttaki ad)

const TEXT = `
Real Madrid | Eintracht Frankfurt | Şampiyon Kulüpler Kupası finali | 1960-05-18 | 7–3 | Real Madrid CF
GK 1 Rogelio Domínguez; RB 2 Marquitos; LB 3 Pachín; CB 5 José Santamaría; CM 4 José María Vidal; CM 6 José María Zárraga; RW 7 Canário; AM 8 Luis del Sol; CF 9 Alfredo Di Stéfano; AM 10 Ferenc Puskás; LW 11 Paco Gento

İngiltere | Batı Almanya | Dünya Kupası finali | 1966-07-30 | 4–2 | Birleşik Krallık
GK 1 Gordon Banks; RB 2 George Cohen; CB 5 Jack Charlton; CB 6 Bobby Moore; LB 3 Ray Wilson; DM 4 Nobby Stiles; CM 7 Alan Ball=Q310058; CM 9 Bobby Charlton; CM 16 Martin Peters; CF 21 Roger Hunt; CF 10 Geoff Hurst

Batı Almanya | İngiltere | Dünya Kupası finali | 1966-07-30 | 2–4 | Almanya
GK 1 Hans Tilkowski; SW 5 Willi Schulz; RB 2 Horst-Dieter Höttges; CB 6 Wolfgang Weber; LB 3 Karl-Heinz Schnellinger; CM 8 Helmut Haller; CM 4 Franz Beckenbauer; CM 12 Wolfgang Overath; LW 11 Lothar Emmerich; CF 9 Uwe Seeler; CF 10 Sigfried Held

Brezilya | İtalya | Dünya Kupası finali | 1970-06-21 | 4–1 | Brezilya
GK 1 Félix; RB 4 Carlos Alberto; CB 2 Brito; CB 3 Piazza=Q535520; LB 16 Everaldo; CM 5 Clodoaldo; CM 8 Gérson=Q280306; RW 7 Jairzinho; LW 11 Rivelino=Q220283; SS 10 Pelé; CF 9 Tostão

İtalya | Brezilya | Dünya Kupası finali | 1970-06-21 | 1–4 | İtalya
GK 1 Enrico Albertosi; RB 2 Tarcisio Burgnich; CB 8 Roberto Rosato; CB 5 Pierluigi Cera; LWB 3 Giacinto Facchetti; DM 10 Mario Bertini; CM 16 Giancarlo De Sisti; RW 13 Angelo Domenghini; AM 15 Sandro Mazzola; CF 20 Roberto Boninsegna; CF 11 Gigi Riva

Bayern Münih | Atlético Madrid | Şampiyon Kulüpler Kupası finali | 1974-05-15 | 1–1 | FC Bayern Münih
GK 1 Sepp Maier; RB 2 Johnny Hansen; CB 4 Hans-Georg Schwarzenbeck; CB 5 Franz Beckenbauer; LB 3 Paul Breitner; CM 8 Rainer Zobel; CM 11 Jupp Kapellmann; CM 6 Franz Roth; RW 7 Conny Torstensson; LW 10 Uli Hoeneß; CF 9 Gerd Müller

Hollanda | Batı Almanya | Dünya Kupası finali | 1974-07-07 | 1–2 | Hollanda
GK 8 Jan Jongbloed; RB 20 Wim Suurbier; CB 17 Wim Rijsbergen; CB 2 Arie Haan; LB 12 Ruud Krol; DM 6 Wim Jansen; CM 13 Johan Neeskens; CM 3 Willem van Hanegem; RW 16 Johnny Rep; LW 15 Rob Rensenbrink; CF 14 Johan Cruyff

Batı Almanya | Hollanda | Dünya Kupası finali | 1974-07-07 | 2–1 | Almanya
GK 1 Sepp Maier; SW 5 Franz Beckenbauer; RB 2 Berti Vogts; CB 4 Hans-Georg Schwarzenbeck; LB 3 Paul Breitner; CM 16 Rainer Bonhof; CM 12 Wolfgang Overath; AM 14 Uli Hoeneß; RW 9 Jürgen Grabowski; LW 17 Bernd Hölzenbein; CF 13 Gerd Müller

Arjantin | Hollanda | Dünya Kupası finali | 1978-06-25 | 3–1 | Arjantin
GK 5 Ubaldo Fillol; RB 15 Jorge Olguín; CB 7 Luis Galván; CB 19 Daniel Passarella; LB 20 Alberto Tarantini; DM 6 Américo Gallego; CM 2 Osvaldo Ardiles; AM 10 Mario Kempes; RW 4 Daniel Bertoni; LW 16 Oscar Ortiz; CF 14 Leopoldo Luque

Hollanda | Arjantin | Dünya Kupası finali | 1978-06-25 | 1–3 | Hollanda
GK 8 Jan Jongbloed; SW 5 Ruud Krol; RB 6 Wim Jansen; CB 22 Ernie Brandts; LB 2 Jan Poortvliet; RM 13 Johan Neeskens; CM 9 Arie Haan; LM 11 Willy van de Kerkhof; RF 10 René van de Kerkhof; CF 16 Johnny Rep; LF 12 Rob Rensenbrink

İtalya | Batı Almanya | Dünya Kupası finali | 1982-07-11 | 3–1 | İtalya
GK 1 Dino Zoff; SW 7 Gaetano Scirea; RB 3 Giuseppe Bergomi; CB 6 Claudio Gentile; CB 5 Fulvio Collovati; LB 4 Antonio Cabrini; DM 13 Gabriele Oriali; CM 14 Marco Tardelli; RW 16 Bruno Conti; LW 19 Francesco Graziani; CF 20 Paolo Rossi

Batı Almanya | İtalya | Dünya Kupası finali | 1982-07-11 | 1–3 | Almanya
GK 1 Harald Schumacher; SW 15 Uli Stielike; RB 20 Manfred Kaltz; CB 4 Karlheinz Förster; CB 5 Bernd Förster; LB 2 Hans-Peter Briegel; CM 6 Wolfgang Dremmler; CM 3 Paul Breitner; RW 11 Karl-Heinz Rummenigge; LW 7 Pierre Littbarski; CF 8 Klaus Fischer

Arjantin | Batı Almanya | Dünya Kupası finali | 1986-06-29 | 3–2 | Arjantin
GK 18 Nery Pumpido; SW 5 José Luis Brown; CB 9 José Luis Cuciuffo; CB 19 Oscar Ruggeri; RWB 14 Ricardo Giusti; LWB 16 Julio Olarticoechea; DM 2 Sergio Batista; CM 7 Jorge Burruchaga; CM 12 Héctor Enrique; SS 10 Diego Maradona; CF 11 Jorge Valdano

Batı Almanya | Arjantin | Dünya Kupası finali | 1986-06-29 | 2–3 | Almanya
GK 1 Harald Schumacher; SW 17 Ditmar Jakobs; CB 3 Andreas Brehme; CB 4 Karlheinz Förster; RWB 14 Thomas Berthold; LWB 2 Hans-Peter Briegel; CM 6 Norbert Eder; CM 8 Lothar Matthäus; AM 10 Felix Magath; CF 11 Karl-Heinz Rummenigge; CF 19 Klaus Allofs

Bayern Münih | Porto | Şampiyon Kulüpler Kupası finali | 1987-05-27 | 1–2 | FC Bayern Münih
GK 1 Jean-Marie Pfaff; SW 5 Norbert Nachtweih; RB 2 Helmut Winklhofer; CB 4 Norbert Eder; LB 3 Hans Pflügler; RM 7 Hansi Flick; CM 8 Lothar Matthäus; LM 6 Andreas Brehme; RF 10 Michael Rummenigge; CF 9 Dieter Hoeneß; LF 11 Ludwig Kögl

Hollanda | Sovyetler Birliği | Avrupa Şampiyonası finali | 1988-06-25 | 2–0 | Hollanda
GK 1 Hans van Breukelen; RB 6 Berry van Aerle; CB 17 Frank Rijkaard; CB 4 Ronald Koeman; LB 2 Adri van Tiggelen; RM 7 Gerald Vanenburg; CM 20 Jan Wouters; CM 8 Arnold Mühren; LM 13 Erwin Koeman; CF 10 Ruud Gullit; CF 12 Marco van Basten

Sovyetler Birliği | Hollanda | Avrupa Şampiyonası finali | 1988-06-25 | 0–2 | Sovyet Sosyalist Cumhuriyetler Birliği
GK 1 Rinat Dasayev; RB 5 Anatoliy Demyanenko; CB 7 Sergei Aleinikov; CB 3 Vagiz Khidiyatullin; LB 6 Vasyl Rats; RM 8 Hennadiy Lytovchenko; CM 9 Oleksandr Zavarov; CM 15 Oleksiy Mykhaylychenko; LM 18 Sergey Gotsmanov; CF 10 Oleh Protasov; CF 11 Igor Belanov

Milan | Steaua Bükreş | Şampiyon Kulüpler Kupası finali | 1989-05-24 | 4–0 | A.C. Milan
GK 1 Giovanni Galli; RB 2 Mauro Tassotti; LB 3 Paolo Maldini; RM 4 Angelo Colombo; CB 5 Alessandro Costacurta; CB 6 Franco Baresi; LM 7 Roberto Donadoni; CM 8 Frank Rijkaard; CF 9 Marco van Basten; AM 10 Ruud Gullit; CM 11 Carlo Ancelotti

Milan | Benfica | Şampiyon Kulüpler Kupası finali | 1990-05-23 | 1–0 | A.C. Milan
GK 1 Giovanni Galli; RB 2 Mauro Tassotti; CB 5 Alessandro Costacurta; CB 6 Franco Baresi; LB 3 Paolo Maldini; RM 4 Angelo Colombo; CM 7 Carlo Ancelotti; CM 8 Frank Rijkaard; LM 11 Alberico Evani; CF 9 Marco van Basten; CF 10 Ruud Gullit

Batı Almanya | Arjantin | Dünya Kupası finali | 1990-07-08 | 1–0 | Almanya
GK 1 Bodo Illgner; SW 5 Klaus Augenthaler; CB 6 Guido Buchwald; CB 4 Jürgen Kohler; RWB 14 Thomas Berthold; LWB 3 Andreas Brehme; CM 8 Thomas Häßler; CM 10 Lothar Matthäus; CM 7 Pierre Littbarski; CF 9 Rudi Völler; CF 18 Jürgen Klinsmann

Arjantin | Batı Almanya | Dünya Kupası finali | 1990-07-08 | 0–1 | Arjantin
GK 12 Sergio Goycochea; SW 20 Juan Simón; CB 18 José Serrizuela; CB 19 Oscar Ruggeri; RWB 4 José Basualdo; LWB 17 Roberto Sensini; DM 13 Néstor Lorenzo; CM 7 Jorge Burruchaga; CM 21 Pedro Troglio; SS 10 Diego Maradona; CF 9 Gustavo Dezotti

Kızılyıldız | Marsilya | Şampiyon Kulüpler Kupası finali | 1991-05-29 | 0–0 | FK Crvena zvezda
GK 1 Stevan Stojanović; RB 4 Refik Šabanadžović; CB 6 Ilija Najdoski; CB 8 Siniša Mihajlović; LB 3 Slobodan Marović; DM 5 Miodrag Belodedici; RM 11 Dragiša Binić; CM 7 Robert Prosinečki; CM 10 Dejan Savićević; LM 2 Vladimir Jugović; CF 9 Darko Pančev

Marsilya | Kızılyıldız | Şampiyon Kulüpler Kupası finali | 1991-05-29 | 0–0 | Olympique de Marseille
GK 1 Pascal Olmeta; CB 4 Basile Boli; CB 5 Carlos Mozer; CB 7 Bernard Casoni; RM 2 Manuel Amoros; CM 11 Laurent Fournier; CM 6 Bruno Germain; LM 3 Éric Di Meco; RF 8 Chris Waddle; CF 9 Jean-Pierre Papin; LF 10 Abedi Pele

Barcelona | Sampdoria | Şampiyon Kulüpler Kupası finali | 1992-05-20 | 1–0 | FC Barcelona
GK 1 Andoni Zubizarreta; SW 4 Ronald Koeman; CB 3 Albert Ferrer; CB 2 Nando=Q644033; DM 10 Pep Guardiola; RWB 11 Eusebio Sacristán; LWB 5 Juan Carlos=Q2276748; AM 6 José Mari Bakero; AM 9 Michael Laudrup; SS 8 Hristo Stoichkov; CF 7 Julio Salinas

Sampdoria | Barcelona | Şampiyon Kulüpler Kupası finali | 1992-05-20 | 0–1 | UC Sampdoria
GK 1 Gianluca Pagliuca; RB 2 Moreno Mannini; CB 5 Pietro Vierchowod; CB 6 Marco Lanna; LB 3 Srečko Katanec; RM 7 Attilio Lombardo; CM 4 Fausto Pari; CM 8 Toninho Cerezo; LM 11 Ivano Bonetti; CF 10 Roberto Mancini; CF 9 Gianluca Vialli

Danimarka | Almanya | Avrupa Şampiyonası finali | 1992-06-26 | 2–0 | Danimarka
GK 1 Peter Schmeichel; CB 4 Lars Olsen; CB 12 Torben Piechnik; CB 3 Kent Nielsen; RWB 2 John Sivebæk; LWB 6 Kim Christofte; CM 7 John Jensen; CM 18 Kim Vilfort; AM 13 Henrik Larsen; SS 11 Brian Laudrup; CF 9 Flemming Povlsen

Almanya | Danimarka | Avrupa Şampiyonası finali | 1992-06-26 | 0–2 | Almanya,Doğu Almanya
GK 1 Bodo Illgner; SW 6 Guido Buchwald; CB 4 Jürgen Kohler; CB 14 Thomas Helmer; RWB 2 Stefan Reuter; LWB 3 Andreas Brehme; CM 16 Matthias Sammer; CM 17 Stefan Effenberg; AM 8 Thomas Häßler; CF 11 Karl-Heinz Riedle; CF 18 Jürgen Klinsmann

Brezilya | İtalya | Dünya Kupası finali | 1994-07-17 | 0–0 | Brezilya
GK 1 Cláudio Taffarel; RB 2 Jorginho; CB 13 Aldair; CB 15 Márcio Santos; LB 6 Branco=Q351827; RM 17 Mazinho=Q350761; CM 5 Mauro Silva; CM 8 Dunga; LM 9 Zinho; CF 7 Bebeto; CF 11 Romário

İtalya | Brezilya | Dünya Kupası finali | 1994-07-17 | 0–0 | İtalya
GK 1 Gianluca Pagliuca; RB 8 Roberto Mussi; CB 6 Franco Baresi; CB 5 Paolo Maldini; LB 3 Antonio Benarrivo; RM 14 Nicola Berti; CM 13 Dino Baggio; CM 11 Demetrio Albertini; LM 16 Roberto Donadoni; CF 10 Roberto Baggio; CF 19 Daniele Massaro

Çekya | Almanya | Avrupa Şampiyonası finali | 1996-06-30 | 1–2 | Çekya,Çekoslovakya
GK 1 Petr Kouba; SW 5 Miroslav Kadlec; CB 15 Michal Horňák; CB 3 Jan Suchopárek; CM 4 Pavel Nedvěd; CM 13 Radek Bejbl; CM 19 Karel Rada; RW 8 Karel Poborský; AM 14 Patrik Berger; LW 7 Jiří Němec; CF 9 Pavel Kuka

Almanya | Çekya | Avrupa Şampiyonası finali | 1996-06-30 | 2–1 | Almanya
GK 1 Andreas Köpke; SW 6 Matthias Sammer; CB 14 Markus Babbel; CB 5 Thomas Helmer; RWB 19 Thomas Strunz; LWB 17 Christian Ziege; DM 21 Dieter Eilts; AM 8 Mehmet Scholl; AM 10 Thomas Häßler; CF 18 Jürgen Klinsmann; CF 11 Stefan Kuntz

Aston Villa | Freiburg | Avrupa Ligi finali | 2026-05-20 | 3–0 | Aston Villa FC
GK 23 Emiliano Martínez; RB 2 Matty Cash; CB 4 Ezri Konsa; CB 14 Pau Torres; LB 12 Lucas Digne; CM 3 Victor Lindelöf; CM 8 Youri Tielemans; RW 7 John McGinn; AM 27 Morgan Rogers; LW 10 Emiliano Buendía; CF 11 Ollie Watkins

PSG | Arsenal | Şampiyonlar Ligi finali | 2026-05-30 | 1–1 | Paris Saint-Germain
GK 39 Matvey Safonov; RB 2 Achraf Hakimi; CB 5 Marquinhos; CB 51 Willian Pacho; LB 25 Nuno Mendes; RM 87 João Neves; CM 17 Vitinha; LM 8 Fabián Ruiz; RF 14 Désiré Doué; CF 10 Ousmane Dembélé; LF 7 Khvicha Kvaratskhelia

Arsenal | PSG | Şampiyonlar Ligi finali | 2026-05-30 | 1–1 | Arsenal FC
GK 1 David Raya; RB 3 Cristhian Mosquera; CB 2 William Saliba; CB 6 Gabriel Magalhães; LB 5 Piero Hincapié; CM 41 Declan Rice; CM 49 Myles Lewis-Skelly; RW 7 Bukayo Saka; AM 8 Martin Ødegaard; LW 19 Leandro Trossard; CF 29 Kai Havertz

Türkiye | ABD | Dünya Kupası D Grubu | 2026-06-25 | 3–2 | Türkiye
GK 23 Uğurcan Çakır; CB 2 Zeki Çelik; CB 15 Ozan Kabak; CB 14 Abdülkerim Bardakcı; RM 24 Oğuz Aydın; CM 6 Orkun Kökçü; CM 5 Salih Özcan; LM 13 Eren Elmalı; RF 8 Arda Güler; CF 21 Barış Alper Yılmaz; LF 11 Kenan Yıldız

İspanya | Arjantin | Dünya Kupası finali | 2026-07-19 | 1–0 | İspanya
GK 23 Unai Simón; RB 12 Pedro Porro; CB 22 Pau Cubarsí; CB 14 Aymeric Laporte; LB 24 Marc Cucurella; DM 16 Rodri; CM 10 Dani Olmo; CM 8 Fabián Ruiz; RF 19 Lamine Yamal; CF 21 Mikel Oyarzabal; LF 15 Álex Baena

Arjantin | İspanya | Dünya Kupası finali | 2026-07-19 | 0–1 | Arjantin
GK 23 Emiliano Martínez; RB 4 Gonzalo Montiel; CB 13 Cristian Romero; CB 6 Lisandro Martínez; LB 3 Nicolás Tagliafico; RM 7 Rodrigo De Paul; CM 24 Enzo Fernández; CM 20 Alexis Mac Allister; LM 15 Nicolás González; CF 10 Lionel Messi; CF 9 Julián Alvarez
`;

const fold = (s) => s.toLocaleLowerCase('en').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();

export const classics = TEXT.trim().split(/\n\s*\n/).map((block) => {
  const [head, row] = block.split('\n');
  const [team, opponent, game, date, score, pool] = head.split('|').map((s) => s.trim());
  const players = row.split(';').map((s) => {
    const [, pos, no, short, , record] = /^\s*([A-Z]{2,3}) (\d+) ([^=]+?)(=(.+))?\s*$/.exec(s);
    return { pos, no: Number(no), short, record: record ?? short };
  });
  return { team, opponent, game, date, score, pool: pool.split(','), players };
});

// Futbolcu kayıtlarını bağlar. record "Q123" biçimindeyse doğrudan o kayıt alınır.
export function resolveClassics(football) {
  const byName = new Map();
  for (const p of football.players) {
    for (const n of new Set([p.name, ...p.aliases].map(fold))) byName.has(n) ? byName.get(n).push(p) : byName.set(n, [p]);
  }
  const byId = new Map(football.players.map((p) => [p.id, p]));
  const problems = [];
  const out = classics.map((m) => {
    const ids = football.countries.filter((c) => m.pool.includes(c.name)).map((c) => c.id);
    const clubs = football.clubs.flatMap((c, i) => (m.pool.includes(c.name) ? [i] : []));
    if (!ids.length && !clubs.length) problems.push(`${m.team}: havuz yok (${m.pool})`);
    const players = m.players.map(({ record, ...p }) => {
      if (/^Q\d+$/.test(record)) return { ...p, rec: byId.get(record) };
      const fits = (byName.get(fold(record)) ?? []).filter((r) => r.countries.some((c) => ids.includes(c)) || r.clubs.some((c) => clubs.includes(c)));
      fits.sort((a, b) => b.pop - a.pop);
      if (!fits.length || (fits[1] && fits[1].pop > fits[0].pop * 0.5)) problems.push(`${m.team} ${m.date} ${p.short}: ${fits.map((r) => `${r.id} ${r.name} ${r.pop}`).join(' / ') || 'yok'}`);
      return { ...p, rec: fits[0] };
    });
    return { ...m, players };
  });
  return { out, problems };
}
