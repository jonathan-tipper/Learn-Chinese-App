import { pinyin } from "pinyin-pro";
import type { Line } from "@/lib/lesson";

/**
 * Everyday readings the dictionary gets wrong: mostly neutral tones, plus characters whose
 * reading depends on the phrase. Longest match wins.
 */
const READINGS: Record<string, string> = {
  谢谢: "xiè xie", 麻烦: "má fan", 东西: "dōng xi", 地方: "dì fang", 舒服: "shū fu", 时候: "shí hou",
  朋友: "péng you", 晚上: "wǎn shang", 早上: "zǎo shang", 手机上: "shǒu jī shang", 网上: "wǎng shang",
  前面: "qián mian", 后面: "hòu mian", 下面: "xià mian", 上面: "shàng mian", 外面: "wài mian", 里面: "lǐ mian",
  哪里: "nǎ li", 这里: "zhè li", 那里: "nà li", 家里: "jiā li", 哪个: "nǎ ge", 那个: "nà ge", 这个: "zhè ge",
  一个: "yí ge", 换个: "huàn ge", 有个: "yǒu ge", 加个: "jiā ge",
  告诉: "gào su", 先生: "xiān sheng", 太太: "tài tai", 学生: "xué sheng", 衣服: "yī fu", 便宜: "pián yi",
  漂亮: "piào liang", 明白: "míng bai", 清楚: "qīng chu", 客气: "kè qi", 打扰: "dǎ rǎo", 护士: "hù shi",
  认识: "rèn shi", 知道: "zhī dao", 喜欢: "xǐ huan", 觉得: "jué de", 记得: "jì de", 意思: "yì si",
  有空: "yǒu kòng", 没空: "méi kòng", 抽空: "chōu kòng", 空位: "kòng wèi",
  请假: "qǐng jià", 天假: "tiān jià", 放假: "fàng jià", 假期: "jià qī",
  现在不在: "xiàn zài bú zài", 进不去: "jìn bu qù", 进不来: "jìn bu lái", 听不懂: "tīng bu dǒng", 看不懂: "kàn bu dǒng",
  袋子: "dài zi", 鞋子: "xié zi", 裤子: "kù zi", 帽子: "mào zi", 杯子: "bēi zi", 盘子: "pán zi", 筷子: "kuài zi", 勺子: "sháo zi", 房子: "fáng zi",
  孩子: "hái zi", 儿子: "ér zi", 妻子: "qī zi", 桌子: "zhuō zi", 椅子: "yǐ zi", 被子: "bèi zi", 瓶子: "píng zi", 箱子: "xiāng zi", 肚子: "dù zi",
  嗓子: "sǎng zi", 样子: "yàng zi", 日子: "rì zi", 屋子: "wū zi", 句子: "jù zi", 包子: "bāo zi", 饺子: "jiǎo zi", 橘子: "jú zi", 裙子: "qún zi",
  袜子: "wà zi", 镜子: "jìng zi", 本子: "běn zi", 票子: "piào zi", 嫂子: "sǎo zi", 胖子: "pàng zi", 狮子: "shī zi", 兔子: "tù zi", 叶子: "yè zi",
  盒子: "hé zi", 毯子: "tǎn zi", 梯子: "tī zi", 院子: "yuàn zi", 鼻子: "bí zi", 脖子: "bó zi",
  看看: "kàn kan", 落在: "là zài", 染发: "rǎn fà", 理发: "lǐ fà", 剪发: "jiǎn fà", 赶不上: "gǎn bu shàng", 谁: "shéi", 喂: "wéi",
  快进来: "kuài jìn lai", 写下来: "xiě xia lai", 去过: "qù guo", 吃过: "chī guo", 喝过: "hē guo", 看过: "kàn guo", 听过: "tīng guo",
  用过: "yòng guo", 见过: "jiàn guo", 穿过: "chuān guo", 学过: "xué guo", 做过: "zuò guo", 坐过: "zuò guo",
  嗨: "hāi", 来不及: "lái bu jí", 对不起: "duì bu qǐ"
};
const LONGEST_READING = Math.max(...Object.keys(READINGS).map((word) => word.length));

const NEEDS_TO = new Set(Array.from("我你您他她它们咱也都还就先总可"));

function applyReadings(characters: string[], readings: string[]) {
  const result = [...readings];
  for (let index = 0; index < characters.length;) {
    let matched = 1;
    for (let length = Math.min(LONGEST_READING, characters.length - index); length > 0; length--) {
      const reading = READINGS[characters.slice(index, index + length).join("")];
      if (!reading) continue;
      reading.split(" ").forEach((syllable, offset) => { result[index + offset] = syllable; });
      matched = length;
      break;
    }
    index += matched;
  }

  characters.forEach((char, index) => {
    const previous = characters[index - 1];
    // 说得不错 is "de"; 我得走了 is "děi".
    if (char === "得" && result[index] === "dé" && result[index - 1] && !"获取值".includes(previous)) {
      result[index] = NEEDS_TO.has(previous) ? "děi" : "de";
    }
    // The measure word is unstressed: 三个人 is "sān ge rén", 改个时间 is "gǎi ge shí jiān". 个人 and 个性 are not.
    if (char === "个" && previous && /\p{Script=Han}/u.test(previous) && previous !== "各") {
      const next = characters[index + 1] ?? "";
      const counted = "一两二三四五六七八九十几半多这那哪".includes(previous);
      if (!"性子体别".includes(next) && (next !== "人" || counted)) result[index] = "ge";
    }
    // 哪儿 is one syllable, nǎr.
    if (char === "儿" && previous && "哪这那会点事玩".includes(previous)) result[index] = "r";
  });
  return result;
}

/** Pinyin comes from a dictionary rather than the model, so it always lines up with the characters. */
export function toLine(hanzi: string, english: string): Line {
  const text = hanzi.normalize("NFC").trim();
  const characters = Array.from(text);
  const found = pinyin(text, { type: "all" });
  const readings = found.length === characters.length
    ? found.map((reading) => reading.isZh ? reading.pinyin : "")
    : characters.map((char) => /\p{Script=Han}/u.test(char) ? pinyin(char) : "");
  return { hanzi: text, pinyin: applyReadings(characters, readings), english: english.trim() };
}
