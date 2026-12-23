import type { ToneNumber } from "@/lib/tone-practice";

export interface ToneWord { hanzi: string; pinyin: string; english: string; tone: ToneNumber }

const WORDS: Record<ToneNumber, Omit<ToneWord, "tone">[]> = {
  1: [
    { hanzi: "妈", pinyin: "mā", english: "mum" }, { hanzi: "喝", pinyin: "hē", english: "to drink" },
    { hanzi: "多", pinyin: "duō", english: "many" }, { hanzi: "三", pinyin: "sān", english: "three" },
    { hanzi: "听", pinyin: "tīng", english: "to listen" }, { hanzi: "开", pinyin: "kāi", english: "to open" }
  ],
  2: [
    { hanzi: "来", pinyin: "lái", english: "to come" }, { hanzi: "钱", pinyin: "qián", english: "money" },
    { hanzi: "忙", pinyin: "máng", english: "busy" }, { hanzi: "茶", pinyin: "chá", english: "tea" },
    { hanzi: "谁", pinyin: "shéi", english: "who" }, { hanzi: "拿", pinyin: "ná", english: "to take" }
  ],
  3: [
    { hanzi: "买", pinyin: "mǎi", english: "to buy" }, { hanzi: "我", pinyin: "wǒ", english: "I, me" },
    { hanzi: "好", pinyin: "hǎo", english: "good" }, { hanzi: "请", pinyin: "qǐng", english: "please" },
    { hanzi: "水", pinyin: "shuǐ", english: "water" }, { hanzi: "走", pinyin: "zǒu", english: "to go, to walk" }
  ],
  4: [
    { hanzi: "卖", pinyin: "mài", english: "to sell" }, { hanzi: "要", pinyin: "yào", english: "to want" },
    { hanzi: "去", pinyin: "qù", english: "to go to" }, { hanzi: "饭", pinyin: "fàn", english: "a meal" },
    { hanzi: "贵", pinyin: "guì", english: "expensive" }, { hanzi: "对", pinyin: "duì", english: "right" }
  ]
};

export const TONE_ADVICE: Record<ToneNumber, { name: string; how: string }> = {
  1: { name: "high and level", how: "Start high and hold it there, as if singing one note." },
  2: { name: "rising", how: "Start in the middle and climb all the way up, like asking “What?”" },
  3: { name: "low", how: "Drop to the bottom of your voice and stay low." },
  4: { name: "falling", how: "Start high and drop fast, like a firm “No!”" }
};

/** Eight words. The first four cover every tone, which also shows how high and low this voice goes. */
export function spokenToneRound(random: () => number = Math.random): ToneWord[] {
  const shuffle = <T,>(items: T[]) => items.map((item) => ({ item, order: random() })).sort((a, b) => a.order - b.order).map(({ item }) => item);
  const tones = [1, 2, 3, 4] as const;
  const picks = new Map(tones.map((tone) => [tone, shuffle(WORDS[tone])]));
  return [0, 1].flatMap((half) => shuffle([...tones]).map((tone) => ({ ...picks.get(tone)![half], tone })));
}
