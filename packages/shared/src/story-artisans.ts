import type { DialogLine, SpeakerId, StoryChapter, StoryTask } from './story.ts';

export const ARTISANS = {
  ai: { name: '藍さん', role: '染物屋の染め手', color: '#435a91' },
  ren: { name: 'レン', role: '金物屋の修理職人', color: '#916329' },
  sue: { name: 'スエさん', role: '器を焼く陶芸家', color: '#a45d49' },
  take: { name: 'タケさん', role: '竹細工の編み手', color: '#507953' },
};

export const ARTISAN_SHOPS = [
  { ch: 21, key: 'dye', owner: 'ai', side: 'L', ox: 76, oldWall: 'flower' },
  { ch: 22, key: 'hardware', owner: 'ren', side: 'R', ox: 76, oldWall: 'book' },
  { ch: 23, key: 'pottery', owner: 'sue', side: 'L', ox: 84, oldWall: 'clock' },
  { ch: 24, key: 'bamboo', owner: 'take', side: 'R', ox: 84, oldWall: 'wagashi' },
] as const;

type Step = [title: string, line: string, styles?: [string, string, string]];
type Episode = {
  name: string; subtitle: string; opening: string; answer: string; ending: string;
  steps: [Step, Step, Step, Step, Step];
};
const episodes: Episode[] = [
  {
    name: '職人通りの染物屋', subtitle: '夏祭りの翌朝、色あせたのれんの先に染め場が見つかった。',
    opening: 'その藍色の切れ端、やぐらの幕に使ってくれたのね。昔はここで一反ずつ染めたのよ。',
    answer: 'じゃあ次の一反は、ここに掛けよ。モモ、のれんをくぐる一番乗りね！',
    steps: [
      ['染め場への道をあける', '下に石畳が残ってる。これなら重い反物を台車で運べるわ。'],
      ['染め場の壁と床を直す', '床を洗えるようになったわ。藍のしずくが落ちても大丈夫。'],
      ['藍を仕込む染め桶を据える', '液の中では緑色でしょう？　布を引き上げてごらん。空気に触れると青くなるの。', ['縄巻きの大桶', '並んだ二つの甕', '銅張りの染め槽']],
      ['染め上がった反物を並べる', '同じ藍でも表情が違うわ。市のお客さんには手で触れて選んでもらいましょう。', ['波模様の反物掛け', '空色のたたみ棚', '絞り染めの布掛け']],
      ['店先にのれんを掛ける', '風が通った！　向かいのレンにも、店を開けたのが見えるわね。', ['紺の波のれん', '青緑の葉のれん', '梅色の花のれん']],
    ], ending: '向かいに届けてくれる？　直してもらったやかんのお礼に、この手ぬぐいを。',
  },
  {
    name: '職人通りの金物屋', subtitle: '手ぬぐいを届けた金物屋には、修理を待つ品がいっぱい。',
    opening: '藍さんから？　ありがたいな。手を拭いたら、まずこのガタつく取っ手を直そう。',
    answer: '修理待ちが通りまではみ出してる！　道具を広げられる場所から作ろっか。',
    steps: [
      ['店前の古材を片付ける', 'この木はまだ使える。切りそろえて道具箱の仕切りにしよう。'],
      ['作業場に床板を張る', 'もう足元がぐらつかない。重い鍋を持っても安心だ。'],
      ['修理台を据え付ける', '取っ手を挟んで、鋲を軽く締めて……ほら、ぴたりと収まった。', ['樫の万力台', '金床付きの作業台', '朱色の引き出し台']],
      ['磨いた金物を陳列する', '直した品と売り物は棚を分けよう。持ち主が探しやすいからね。', ['真鍮やかんの棚', '鉄鍋の棚', '金具の小引き出し']],
      ['店先に金物の看板を立てる', '遠くからでも何屋かわかる。字が読めない子にも伝わる看板だ。', ['やかんの看板', '鉄鍋の看板', '鍵の看板']],
    ], ending: 'スエさんの窯の蝶番も直ったよ。陶器屋に持っていくから、一緒に来てくれる？',
  },
  {
    name: '職人通りの陶器屋', subtitle: '戻ってきた蝶番を手に、眠っていた窯にもう一度火を入れる。',
    opening: 'その蝶番を待ってたんだよ。最初の窯には、通りのみんなで使う湯のみを入れたいねえ。',
    answer: 'それ、うちの子にも一客お願い！　両手で持てる、ちっちゃいやつ。',
    steps: [
      ['窯場への道を掃く', 'かけらは袋に集めよう。きれいな色のは、あとで見本にもなるよ。'],
      ['土間と土壁を直す', '乾いた土のにおいがするねえ。ここがいちばん落ち着くんだよ。'],
      ['ろくろを据える', '手をぬらして、そっと添える。モモちゃんの指の跡も模様にしよう。', ['木台のろくろ', '足蹴りろくろ', '石の手回し台']],
      ['器を焼く窯を組む', '窯の戸がすっと閉まったよ。レンの仕事だねえ。', ['丸い土窯', '赤レンガの窯', '煙突付きの鉄窯']],
      ['焼けた器を店先に並べる', 'あの小さな湯のみも焼けたよ。底にモモちゃんの指の跡があるだろう？', ['染付の皿棚', '青磁の湯のみ台', '土色の水差し台']],
    ], ending: '市まで器を運ぶには籠が要るね。竹を編ませたら、向かいのタケさんの右に出る人はいないよ。',
  },
  {
    name: '職人通りの竹細工屋', subtitle: '器を無事に運べるよう、軽くて丈夫な籠を編もう。',
    opening: '器には丸い底の籠がいい。寸法を取りたいから、その湯のみを貸してくれるかい。',
    answer: 'モモのたからものだよ。かごには、ふかふかのおふとんもいれてね！',
    steps: [
      ['竹置き場への道を片付ける', '長い竹が通るように角を広くあけよう。これで担いだまま入れる。'],
      ['工房の竹床を直す', '鉋をかけて、裸足でも引っかからない床にしたよ。'],
      ['竹ひごを作る台を据える', '一本の竹からこんなに細いひごが取れる。太さをそろえるのがこつだ。', ['竹割り台', '曲げ竹の蒸し台', 'ひご取りの馬台']],
      ['籠を編む作業台を整える', '縦、横、斜め。少し押しても戻るだろう？　これなら器を守れる。', ['六つ目籠の編み台', '丸ざるの編み台', '魚籠の編み台']],
      ['竹細工を店先に飾る', '藍さんの布を底に敷いたよ。ほら、湯のみがちっとも動かない。', ['竹編みの灯り', '手提げ籠の飾り台', '網代の衝立']],
    ], ending: '器も籠も揃った。道の先の広場で、久しぶりに職人市を立てようじゃないか。',
  },
  {
    name: '職人通りの職人市広場', subtitle: '四つの工房から届いた品を持ち寄り、通りの先で初市を開く。',
    opening: '布も籠も、やかんも器も届いたよ！　あとは並べる場所だね。',
    answer: 'ひとりじゃおみせできないけど、みんなでやったら、ひろばがおみせになるね！',
    steps: [
      ['市の広場を片付ける', '空箱は端に積もう。真ん中をあければ、お客さんがすれ違えるよ。'],
      ['広場の石畳を敷き直す', '籠を積んだ台車がすいすい通るよ。湯のみもちゃんと無事！'],
      ['染物と竹籠の屋台を開く', '藍の布を籠に結んだら、お弁当を包んで出かけたくなるね。', ['藍の天幕', '浅葱の縞天幕', '花模様の天幕']],
      ['器と金物の屋台を開く', '隣のやかんでお茶をいれて、焼きたての湯のみでどうぞ！', ['柿色の天幕', '山吹の縞天幕', '生成りの天幕']],
      ['初市の門を飾る', 'モモ、いらっしゃいませって言えたよ！　おきゃくさん、わらってくれた！', ['藍の旗門', '竹灯りの門', '花を編んだ門']],
    ], ending: '次の市には何を並べようか。四軒の軒先で、もう次の相談が始まってるよ。',
  },
];

function say(speaker: SpeakerId, text: string, partner: SpeakerId): DialogLine {
  return { speaker, expr: 'smile', side: speaker === 'reina' || partner === 'momo' ? 'left' : 'right', other: { speaker: partner, expr: 'smile' }, text };
}
const taskKeys = ['clean', 'repair', 'work', 'display', 'front'] as const;
export const CHAPTERS_21: StoryChapter[] = episodes.map((ep, i) => {
  const id = 21 + i;
  const shop = ARTISAN_SHOPS[i];
  const key = shop?.key ?? 'market';
  const lead = shop?.owner ?? 'reina';
  const partner = id >= 24 ? 'momo' : 'reina';
  const tasks: StoryTask[] = ep.steps.map(([title, line, styles], j) => {
    const slot = taskKeys[j]!;
    const choices = styles?.map((label, index) => {
      const image = `assets/story/iso/${key}_${slot}_${index}.png`;
      return { id: index, label, desc: label, thumb: image, stageImg: image };
    });
    const voice = id === 25 && j === 4 ? 'momo' : lead;
    return { id: `ch${id}_${slot}`, title, desc: title + '。', cost: 1250 + i * 85 + j * 35,
      pin: { x: 50, y: 50, zoom: 1.3 }, choices, after: [say(voice, line, voice === 'momo' ? 'reina' : partner)] };
  });
  return { id, title: `ストーリー${id}`, areaName: ep.name, subtitle: ep.subtitle,
    baseImg: `assets/story/iso/${key}_work_0.png`, clouds: [], tasks,
    intro: [say(lead, ep.opening, partner), say(partner, ep.answer, lead)], outro: [say(lead, ep.ending, partner)],
    reward: { xp: 1510 + i * 90, energy: 310 + i * 10, gems: 310 + i * 10 } };
});
