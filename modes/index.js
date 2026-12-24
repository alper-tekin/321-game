// Oyun modları. Her mod aynı arayüzü uygular, oda (game.js) hangisinin oynandığını bilmek zorunda kalmaz:
//   targets / defaultTarget : seçilebilir bitiş puanları
//   start(room)             : yeni turu kurar
//   actions                 : istemciden gelen mesajlar { mesajAdı(room, player, msg) }
//   view(room, me)          : oyuncuya özel ek görünüm (gizli bilgi buradan sızmamalı)
//   playerView(room, p, me) : oyuncu satırına eklenecek alanlar
//   result(room)            : tur bitince gösterilecekler
//   summary(room)           : maç sonundaki tur listesinin satırı { title, sub, answers?, found? }
//   bot(room, bot, brain)   : bilgisayar rakibin bu fazda ne yapacağı
// Tur durumu room.play, maç boyunca süren durum room.match içinde tutulur.

import { classic, country } from './duel.js';
import { career } from './career.js';
import { common } from './common.js';
import { chain } from './chain.js';
import { grid } from './grid.js';
import { wordleClub, wordlePlayer } from './wordle.js';

import { lineup } from './lineup.js';

export const MODES = { lineup, classic, country, career, common, chain, grid, wordleClub, wordlePlayer };
