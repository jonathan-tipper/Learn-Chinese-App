import type { LessonContent, LibraryTopic } from "@/lib/lesson";
import { toLine } from "@/server/lessons/line";

/**
 * Ready-made situations, written by hand. They need no model call, so there is always a lesson
 * to do. Keep the Chinese to what people say now in mainland China: short, spoken, and with the
 * words the other person will really use.
 */

type Pair = readonly [hanzi: string, english: string];

interface Draft extends LibraryTopic {
  scene: string;
  partner: string;
  goals: string[];
  tips: string[];
  phrases: ReadonlyArray<readonly [hanzi: string, english: string, note: string]>;
  exchanges: ReadonlyArray<{ heard: Pair; cue: string; reply: Pair }>;
  reading: { title: string; lines: readonly Pair[]; question: string; options: string[]; answer: number; explain: string };
  writing: { prompt: string; sample: Pair; characters: string[] };
}

const DRAFTS: Draft[] = [
  {
    id: "milk-tea",
    title: "Order a milk tea",
    category: "Food and drink",
    blurb: "Get your drink the way you like it, with a queue behind you.",
    scene: "You are at the counter of a busy milk tea shop. People are waiting behind you, so keep it short.",
    partner: "Shop assistant",
    goals: ["Order a drink", "Say how much sugar and ice you want", "Say it is to take away and pay"],
    tips: [
      "Naming the drink straight away is normal at a busy counter. It is not rude.",
      "Sugar is counted in tenths: 三分糖 is 30% and 五分糖 is half.",
      "Many shops want you to order on your phone. If you hear 扫码, look for a code to scan."
    ],
    phrases: [
      ["来一杯珍珠奶茶。", "A bubble tea, please.", "来 is how people order out loud. 我想要 works too, but sounds more careful."],
      ["三分糖，去冰。", "30% sugar, no ice.", "少冰 is less ice. 正常冰 is the usual amount."],
      ["带走，谢谢。", "To take away, thanks.", "打包 means the same thing, and is common for food."],
      ["有没有不含咖啡因的？", "Do you have anything without caffeine?", "有没有…的？ asks for any kind of thing: 有没有热的？ is “anything hot?”"],
      ["可以刷卡吗？", "Can I pay by card?", "Ask before you order. Small shops may only take phone payment."]
    ],
    exchanges: [
      { heard: ["您好，喝点什么？", "Hi, what would you like to drink?"], cue: "Order one bubble tea.", reply: ["来一杯珍珠奶茶。", "A bubble tea, please."] },
      { heard: ["大杯还是中杯？", "Large or medium?"], cue: "Medium is fine.", reply: ["中杯就行。", "Medium’s fine."] },
      { heard: ["甜度和冰块有要求吗？", "Any preference for sugar and ice?"], cue: "30% sugar, no ice.", reply: ["三分糖，去冰。", "30% sugar, no ice."] },
      { heard: ["在这儿喝还是带走？", "Drinking here or taking it away?"], cue: "You are taking it away.", reply: ["带走，谢谢。", "To take away, thanks."] },
      { heard: ["一共十五块，扫这儿就行。", "That’s 15 yuan. Just scan here."], cue: "Say you have paid.", reply: ["好，付过去了。", "OK, I’ve paid."] }
    ],
    reading: {
      title: "Menu board",
      lines: [
        ["珍珠奶茶：中杯15元，大杯18元", "Bubble tea: medium 15 yuan, large 18 yuan"],
        ["水果茶：大杯20元", "Fruit tea: large 20 yuan"],
        ["加珍珠：2元", "Extra pearls: 2 yuan"],
        ["今日活动：第二杯半价", "Today’s offer: second cup half price"]
      ],
      question: "What is today’s offer?",
      options: ["Free extra pearls", "The second drink is half price", "A free upgrade to large"],
      answer: 1,
      explain: "第二杯 is “second cup” and 半价 is “half price”."
    },
    writing: {
      prompt: "A friend is already at the shop. Text them to get you a milk tea with less sugar and no ice.",
      sample: ["帮我带一杯奶茶，少糖去冰，谢谢！", "Get me a milk tea, less sugar and no ice, thanks!"],
      characters: ["茶", "冰"]
    }
  },
  {
    id: "restaurant",
    title: "Eat out with an allergy",
    category: "Food and drink",
    blurb: "Get a table, stay safe with what you can’t eat, and ask for the bill.",
    scene: "You are at a small restaurant with two friends. You cannot eat peanuts, so you need to make sure the kitchen knows.",
    partner: "Waiter",
    goals: ["Ask for a table for three", "Explain your allergy and order", "Ask for the bill"],
    tips: [
      "Calling out 服务员 or 你好 across the room is normal. Nobody expects you to wait quietly.",
      "忌口 means anything you don’t eat, for any reason. It is the word to listen for.",
      "If an allergy is serious, also show it written down. Do not rely on being heard."
    ],
    phrases: [
      ["我们三个人。", "There are three of us.", "Staff will say 三位. You can just hold up fingers and say 三个人."],
      ["有什么推荐的吗？", "Is there anything you recommend?", "A good way to find out what the place is known for."],
      ["我对花生过敏。", "I’m allergic to peanuts.", "Swap in 海鲜 (seafood), 牛奶 (milk) or 鸡蛋 (egg)."],
      ["别放香菜。", "No coriander, please.", "别放… tells the kitchen to leave anything out."],
      ["你好，买单。", "Hi, the bill please.", "结账 means the same. Both are fine anywhere."]
    ],
    exchanges: [
      { heard: ["您好，几位？", "Hello, how many of you?"], cue: "Three people.", reply: ["我们三个人。", "There are three of us."] },
      { heard: ["有什么忌口吗？", "Is there anything you don’t eat?"], cue: "You are allergic to peanuts, so none in the food.", reply: ["我对花生过敏，别放花生。", "I’m allergic to peanuts. Please don’t put any in."] },
      { heard: ["这个菜有点辣，可以吗？", "This dish is a bit spicy. Is that OK?"], cue: "Fine, but only mildly spicy.", reply: ["可以，微辣就行。", "That’s fine, just mildly spicy."] },
      { heard: ["喝点什么？", "Anything to drink?"], cue: "Ask for a pot of tea.", reply: ["来壶茶吧。", "Let’s have a pot of tea."] },
      { heard: ["菜齐了，请慢用。", "That’s all your dishes. Enjoy your meal."], cue: "Thank them, and ask for more napkins.", reply: ["谢谢，再拿点纸巾。", "Thanks. Some more napkins, please."] }
    ],
    reading: {
      title: "Menu",
      lines: [
        ["宫保鸡丁（含花生）38元", "Kung Pao chicken (contains peanuts), 38 yuan"],
        ["番茄炒蛋 22元", "Stir-fried tomato and egg, 22 yuan"],
        ["麻婆豆腐（辣）26元", "Mapo tofu (spicy), 26 yuan"],
        ["米饭 2元一碗", "Rice, 2 yuan a bowl"]
      ],
      question: "Which dish must you avoid with a peanut allergy?",
      options: ["The tofu", "The tomato and egg", "The chicken"],
      answer: 2,
      explain: "含花生 means “contains peanuts”. 含 often appears on labels and menus."
    },
    writing: {
      prompt: "Message your friends to suggest that Sichuan place at seven tonight.",
      sample: ["今晚七点吃那家川菜，怎么样？", "How about that Sichuan place at seven tonight?"],
      characters: ["吃", "辣"]
    }
  },
  {
    id: "taxi",
    title: "Get a ride across town",
    category: "Getting around",
    blurb: "Answer the driver’s call, get in the right car and stop where you want.",
    scene: "You have booked a car on your phone. The driver rings because they cannot see you.",
    partner: "Driver",
    goals: ["Tell the driver where you are", "Confirm the ride", "Ask to stop in the right place"],
    tips: [
      "Call the driver 师傅. It is friendly and respectful.",
      "Drivers check it is you by asking for 尾号, the last four digits of your phone number.",
      "If you can’t explain where you are, a landmark helps: 在…门口 is “at the entrance of …”."
    ],
    phrases: [
      ["师傅，去这个地方。", "Driver, I’m going to this place.", "Show the address on your phone as you say it."],
      ["前面路口左转。", "Turn left at the junction ahead.", "右转 is turn right. 直走 is straight on."],
      ["在这儿停就行。", "Just here is fine.", "Say it a little early. The driver needs time to pull in."],
      ["大概要多久？", "Roughly how long will it take?", "大概 makes any question softer: you only want a rough idea."],
      ["麻烦开一下后备箱。", "Could you open the boot, please?", "麻烦… is a natural “could you” for small favours."]
    ],
    exchanges: [
      { heard: ["喂，我到了，你在哪儿？", "Hello, I’m here. Where are you?"], cue: "You are at the entrance and coming now.", reply: ["我在门口，马上过来。", "I’m at the entrance. I’m coming now."] },
      { heard: ["手机尾号多少？", "What are the last digits of your phone number?"], cue: "They are 3508.", reply: ["三五零八。", "3508."] },
      { heard: ["走高架还是走下面？", "Shall I take the elevated road or stay below?"], cue: "Whichever is faster.", reply: ["哪个快走哪个。", "Whichever is faster."] },
      { heard: ["前面堵车了，要等一会儿。", "There’s a jam ahead. It’ll take a while."], cue: "No problem, you are not in a hurry.", reply: ["没事，不着急。", "That’s OK, I’m not in a hurry."] },
      { heard: ["快到了，停哪儿？", "We’re nearly there. Where shall I stop?"], cue: "Just ahead is fine.", reply: ["停前面就行，谢谢师傅。", "Just ahead is fine, thank you."] }
    ],
    reading: {
      title: "Message from the ride app",
      lines: [
        ["司机已到达上车地点", "Your driver has arrived at the pick-up point"],
        ["白色轿车，尾号526", "White saloon car, plate ending 526"],
        ["请在3分钟内上车", "Please get in within 3 minutes"],
        ["超时将收取等候费", "A waiting fee is charged after that"]
      ],
      question: "What happens if you take longer than three minutes?",
      options: ["You pay a waiting fee", "The ride is cancelled", "A different car is sent"],
      answer: 0,
      explain: "超时 is “over time” and 等候费 is “waiting fee”."
    },
    writing: {
      prompt: "The driver can’t find you. Text that you are at the north gate, wearing a black coat.",
      sample: ["我在北门，穿黑色外套。", "I’m at the north gate, wearing a black coat."],
      characters: ["门", "停"]
    }
  },
  {
    id: "meet-parents",
    title: "Meet your partner’s parents",
    category: "Friends and family",
    blurb: "Arrive well, handle the questions, and turn down a third helping kindly.",
    scene: "You are visiting your partner’s parents for the first time. Dinner is ready and you have brought some fruit.",
    partner: "Your partner’s mother",
    goals: ["Greet them and hand over your gift", "Say what you do", "Praise the food and politely stop eating"],
    tips: [
      "Say 叔叔 and 阿姨, not their names.",
      "Hand gifts over with both hands. Being told you shouldn’t have brought anything is thanks, not a complaint.",
      "Being pushed to eat more is affection. Praise the food first, then say you are full."
    ],
    phrases: [
      ["叔叔阿姨好！", "Hello! (to your partner’s parents)", "Greet both of them as soon as the door opens."],
      ["一点小心意，您收下吧。", "It’s just a small gift. Please take it.", "Say it as you hand it over. Playing the gift down is polite."],
      ["您做的菜太好吃了！", "Your cooking is delicious!", "太…了 is warmer than 很好吃, which can sound like a textbook."],
      ["我真的吃饱了。", "I’m really full.", "Expect to say this more than once."],
      ["我来帮您吧。", "Let me help you.", "Offer when they start clearing up. They will probably refuse, but they will notice."]
    ],
    exchanges: [
      { heard: ["来来来，快进来坐！", "Come in, come in, have a seat!"], cue: "Thank her, and say sorry for the trouble.", reply: ["谢谢阿姨，打扰了。", "Thank you. Sorry to trouble you."] },
      { heard: ["来就来，还带什么东西呀！", "You came, that’s enough. Why bring anything!"], cue: "It is only something small. Ask her to accept it.", reply: ["一点小心意，您收下吧。", "It’s just a small gift. Please take it."] },
      { heard: ["你是做什么工作的？", "What do you do for work?"], cue: "You work in design (or use your own job).", reply: ["我是做设计的。", "I work in design."] },
      { heard: ["怎么吃这么少？多吃点！", "Why are you eating so little? Have some more!"], cue: "It is delicious, and you have already had a lot.", reply: ["太好吃了，我已经吃了很多了。", "It’s delicious. I’ve already had a lot."] },
      { heard: ["以后有空常来啊！", "Come over often when you’re free!"], cue: "Say you will come and see them again.", reply: ["好的，下次再来看您。", "I will. I’ll come and see you again."] }
    ],
    reading: {
      title: "Messages from your partner",
      lines: [
        ["我妈说六点吃饭，早点到", "Mum says dinner is at six. Get here a bit early"],
        ["不用买东西，人来就行", "No need to buy anything, just come"],
        ["我爸喜欢喝茶", "My dad likes tea"],
        ["别紧张，他们人很好", "Don’t be nervous, they’re really nice"]
      ],
      question: "You want to bring something anyway. What would go down well?",
      options: ["Wine", "Flowers", "Tea"],
      answer: 2,
      explain: "我爸喜欢喝茶 is the hint. 不用买东西 is politeness, so a small gift is still a good idea."
    },
    writing: {
      prompt: "You are home. Message your partner’s mother to thank her and praise the food.",
      sample: ["阿姨，今天谢谢您，菜特别好吃！", "Thank you for today. The food was wonderful!"],
      characters: ["来", "谢"]
    }
  },
  {
    id: "make-plans",
    title: "Make plans with a friend",
    category: "Friends and family",
    blurb: "Text back and forth, change the time and turn up in the right place.",
    scene: "A friend messages you about Saturday. You want to go, but the time they suggest is a little early.",
    partner: "Your friend",
    goals: ["Say you are free", "Suggest a different time", "Agree where to meet"],
    tips: [
      "A bare 好 can look cold in a message. 好的, 好呀 or 好啊 feel friendlier.",
      "哈哈 is a real laugh. 呵呵 often reads as sarcastic.",
      "Friends drop words all the time: 去不去？ is a complete invitation."
    ],
    phrases: [
      ["周六有空吗？", "Are you free on Saturday?", "Shorter and more natural than 你星期六有时间吗？"],
      ["一起去吃火锅吧！", "Let’s go for hotpot!", "吧 turns it into a suggestion, so it is easy to say no to."],
      ["六点半行吗？", "Would half past six work?", "行吗？ and 可以吗？ both check a plan. 行 is more casual."],
      ["我可能晚到十分钟。", "I might be ten minutes late.", "Send it before you are late, not after."],
      ["到时候见！", "See you then!", "不见不散 is a playful “be there or else”."]
    ],
    exchanges: [
      { heard: ["周六干嘛呢？", "What are you up to on Saturday?"], cue: "Nothing much. Ask why.", reply: ["没什么事，怎么了？", "Nothing much, why?"] },
      { heard: ["去不去吃火锅？", "Want to go for hotpot?"], cue: "Yes! Ask which place.", reply: ["好啊，去哪家？", "Sure, which place?"] },
      { heard: ["地铁站旁边那家，六点？", "The one by the metro station, at six?"], cue: "Six is a bit early. Suggest half past.", reply: ["六点有点早，六点半行吗？", "Six is a bit early. Would half past work?"] },
      { heard: ["行，要不要叫上小王？", "OK. Shall we ask Xiao Wang along?"], cue: "Good idea, the more the merrier.", reply: ["好啊，人多热闹。", "Sure, the more the merrier."] },
      { heard: ["那就这么定了！", "That’s settled, then!"], cue: "See you then.", reply: ["好，到时候见！", "Great, see you then!"] }
    ],
    reading: {
      title: "Chat on Saturday evening",
      lines: [
        ["我到了，在门口等你", "I’m here, waiting for you at the door"],
        ["人好多，前面还有二十桌", "It’s packed. There are 20 tables ahead of us"],
        ["要不我们换一家？", "Shall we go somewhere else?"],
        ["旁边那家烤鱼也不错", "The grilled fish place next door is good too"]
      ],
      question: "What does your friend suggest?",
      options: ["Trying a different restaurant", "Waiting for a table", "Coming back another day"],
      answer: 0,
      explain: "要不… floats an idea, and 换一家 is “switch to another place”."
    },
    writing: {
      prompt: "You are stuck in traffic. Tell your friend you will be ten minutes late.",
      sample: ["不好意思，路上堵车，晚十分钟到！", "Sorry, there’s traffic. I’ll be ten minutes late!"],
      characters: ["到", "等"]
    }
  },
  {
    id: "small-talk",
    title: "Small talk with a colleague",
    category: "Work and study",
    blurb: "Keep a kitchen chat going, ask something back, and leave without awkwardness.",
    scene: "It is Monday morning. You meet a colleague while you are both getting coffee.",
    partner: "Your colleague",
    goals: ["Talk about your weekend", "Ask something back", "Say yes to lunch"],
    tips: [
      "吃了吗？ is a greeting, not an invitation. 吃了，你呢？ is all you need.",
      "Short reactions keep a chat alive: 真的啊？ and 不错啊.",
      "Questions about pay or family are often friendly curiosity. 还行吧 lets you answer without answering."
    ],
    phrases: [
      ["周末过得怎么样？", "How was your weekend?", "Works every Monday. 周末干嘛了？ is more casual."],
      ["还行，在家休息了两天。", "Not bad. I had two days’ rest at home.", "还行 is the natural “not bad”. 很好 can sound like the end of the chat."],
      ["最近忙不忙？", "Have you been busy lately?", "A safe question with anyone you work with."],
      ["真的啊？后来呢？", "Really? What happened next?", "The easiest way to let the other person do the talking."],
      ["那我先去忙了。", "I’d better get back to it.", "The natural way to end a chat at work. It is not abrupt."]
    ],
    exchanges: [
      { heard: ["早啊，吃了吗？", "Morning! Have you eaten?"], cue: "You have. Ask them back.", reply: ["吃了，你呢？", "I have. You?"] },
      { heard: ["周末干嘛去了？", "What did you get up to at the weekend?"], cue: "You went hiking with friends.", reply: ["跟朋友去爬山了。", "I went hiking with friends."] },
      { heard: ["真的啊？远不远？", "Really? Is it far?"], cue: "Not really, about an hour by car.", reply: ["不太远，开车一个小时。", "Not too far, an hour by car."] },
      { heard: ["最近忙不忙？", "Have you been busy lately?"], cue: "It is all right, not too busy.", reply: ["还行，不算太忙。", "It’s OK, not too busy."] },
      { heard: ["中午一起吃饭吧？", "Shall we have lunch together?"], cue: "Yes. Ask what time.", reply: ["好啊，几点？", "Sure, what time?"] }
    ],
    reading: {
      title: "Message in the team chat",
      lines: [
        ["明天下午三点开会", "Meeting tomorrow at 3 pm"],
        ["地点改到五楼会议室", "It has moved to the fifth-floor meeting room"],
        ["请大家提前十分钟到", "Please arrive ten minutes early"],
        ["收到请回复", "Please reply to confirm"]
      ],
      question: "When should you be there?",
      options: ["At 3:00", "At 2:50", "At 3:10"],
      answer: 1,
      explain: "提前十分钟 is “ten minutes early”. To confirm, people just reply 收到."
    },
    writing: {
      prompt: "You can’t do lunch today after all. Tell your colleague and suggest tomorrow.",
      sample: ["今天中午有事，明天一起吃怎么样？", "Something’s come up today. How about lunch tomorrow?"],
      characters: ["明", "忙"]
    }
  },
  {
    id: "introduce-yourself",
    title: "Introduce yourself at work",
    category: "Work and study",
    blurb: "Say who you are and what you do, and take a compliment naturally.",
    scene: "It is your first team meeting. The manager asks you to say a few words about yourself.",
    partner: "Manager Wang",
    goals: ["Say your name and team", "Say what you are responsible for", "Respond to a compliment"],
    tips: [
      "Use surname and title: 王经理, not 王先生 and not a first name.",
      "Brush compliments off lightly with 没有没有. You will find 哪里哪里 in textbooks, but you will rarely hear it.",
      "Swapping WeChat has mostly replaced business cards. 加个微信吧 is how it starts."
    ],
    phrases: [
      ["大家好，我叫安娜。", "Hello everyone, I’m Anna.", "Put in your own name. A Chinese name is useful, but not required."],
      ["我刚加入市场部。", "I’ve just joined the marketing team.", "刚 before the verb means “just now” or “recently”."],
      ["我主要负责设计。", "I’m mainly responsible for design.", "负责 sounds more natural at work than 我的工作是…"],
      ["以后请多多关照。", "I look forward to working with you.", "A set phrase for first meetings. Say it once, at the end."],
      ["不好意思，能再说一遍吗？", "Sorry, could you say that again?", "Better than nodding. Nobody minds."]
    ],
    exchanges: [
      { heard: ["欢迎欢迎，给大家介绍一下自己吧。", "Welcome! Tell everyone a bit about yourself."], cue: "Give your name, and say you just joined the marketing team.", reply: ["大家好，我叫安娜，刚加入市场部。", "Hello everyone, I’m Anna. I’ve just joined the marketing team."] },
      { heard: ["你主要负责哪一块？", "Which area are you responsible for?"], cue: "Mainly design.", reply: ["我主要负责设计。", "I’m mainly responsible for design."] },
      { heard: ["你来中国多久了？", "How long have you been in China?"], cue: "Half a year.", reply: ["来了半年了。", "I’ve been here half a year."] },
      { heard: ["中文说得不错啊！", "Your Chinese is pretty good!"], cue: "Brush it off lightly. You are still learning.", reply: ["没有没有，还在学呢。", "Oh no, I’m still learning."] },
      { heard: ["有问题随时找我。", "Come and find me any time you have a question."], cue: "Thank Manager Wang.", reply: ["好的，谢谢王经理。", "I will. Thank you, Manager Wang."] }
    ],
    reading: {
      title: "Meeting email",
      lines: [
        ["主题：周五部门会议", "Subject: Friday’s department meeting"],
        ["时间：周五上午十点", "Time: Friday at 10 am"],
        ["请准备五分钟的项目介绍", "Please prepare a five-minute introduction to your project"],
        ["有问题请联系小张", "Contact Xiao Zhang with any questions"]
      ],
      question: "What do you need to prepare?",
      options: ["A written report", "A short talk about your project", "A list of questions"],
      answer: 1,
      explain: "准备 is “prepare” and 项目介绍 is “project introduction”."
    },
    writing: {
      prompt: "Reply to the email. Say you have got it and will be ready by Thursday.",
      sample: ["收到，我周四之前准备好。", "Got it. I’ll have it ready by Thursday."],
      characters: ["会", "问"]
    }
  },
  {
    id: "parcel",
    title: "Take a delivery call",
    category: "Daily life",
    blurb: "Understand a courier in a hurry and get your parcel left in the right place.",
    scene: "Your phone rings. It is a courier with a parcel, talking fast, and you are not at home.",
    partner: "Courier",
    goals: ["Say you are not at home", "Say where to leave the parcel", "Give your building and flat number"],
    tips: [
      "Couriers skip the greeting. Catch 快递 and 放哪儿 and you have the point of the call.",
      "快递柜 are parcel lockers. You open one with a 取件码, a pick-up code sent to your phone.",
      "辛苦了 thanks someone for their work. It suits couriers, cleaners and drivers."
    ],
    phrases: [
      ["我现在不在家。", "I’m not at home right now.", "Say this first and the courier will suggest what to do."],
      ["放门口就行。", "Just leave it at the door.", "…就行 means “that will do”. You will use it every day."],
      ["麻烦放快递柜吧。", "Please put it in the parcel locker.", "麻烦 at the start makes it a polite request."],
      ["不好意思，没听清。", "Sorry, I didn’t catch that.", "More natural on the phone than 请再说一遍."],
      ["好的，辛苦了！", "OK, thanks for your hard work!", "A warm way to end the call."]
    ],
    exchanges: [
      { heard: ["喂，你的快递到了，在家吗？", "Hello, your parcel’s here. Are you home?"], cue: "Sorry, you are not at home right now.", reply: ["不好意思，我现在不在家。", "Sorry, I’m not at home right now."] },
      { heard: ["那给你放门口行吗？", "Shall I leave it at your door, then?"], cue: "Yes, the door is fine.", reply: ["行，放门口就行。", "Yes, at the door is fine."] },
      { heard: ["你是几栋几号？", "Which building and flat are you?"], cue: "Building 3, flat 502.", reply: ["三栋五零二。", "Building 3, flat 502."] },
      { heard: ["大门锁了，我进不去。", "The main gate’s locked. I can’t get in."], cue: "Ask them to use the parcel locker instead.", reply: ["那麻烦放快递柜吧。", "Then please put it in the parcel locker."] },
      { heard: ["行，取件码发你手机上。", "OK, I’ll send the pick-up code to your phone."], cue: "Thank them for their work.", reply: ["好的，辛苦了！", "OK, thanks for your hard work!"] }
    ],
    reading: {
      title: "Text message",
      lines: [
        ["您的包裹已到南门快递柜", "Your parcel is in the locker at the south gate"],
        ["取件码：623015", "Pick-up code: 623015"],
        ["请在今晚八点前取件", "Please collect it before 8 pm tonight"],
        ["超时将收费", "There is a charge after that"]
      ],
      question: "Where is your parcel?",
      options: ["At your front door", "With a neighbour", "In a locker at the south gate"],
      answer: 2,
      explain: "南门 is “south gate” and 快递柜 is “parcel locker”."
    },
    writing: {
      prompt: "Ask a neighbour to pick up a parcel for you. You won’t be back until this evening.",
      sample: ["能帮我拿一下快递吗？我晚上才回来。", "Could you pick up a parcel for me? I won’t be back until this evening."],
      characters: ["快", "家"]
    }
  },
  {
    id: "pharmacy",
    title: "Get help at a pharmacy",
    category: "Health",
    blurb: "Describe how you feel, answer the questions and understand the dose.",
    scene: "You have had a sore throat for two days. You go to a pharmacy and the pharmacist asks what is wrong.",
    partner: "Pharmacist",
    goals: ["Say what is wrong and for how long", "Mention your allergy", "Repeat the dose back to check it"],
    tips: [
      "This practises the language. It is not medical advice: see a doctor about anything serious. In mainland China, an ambulance is 120.",
      "疼 is pain and goes after the body part: 头疼, 肚子疼.",
      "Say the dose back with 对吧？ at the end. It is the safest check you have."
    ],
    phrases: [
      ["我有点不舒服。", "I’m not feeling very well.", "A good opener for anything from a cold to a hangover."],
      ["嗓子疼，还咳嗽。", "I have a sore throat and a cough.", "还 adds one more symptom."],
      ["两天了。", "For two days now.", "了 at the end shows it is still going on."],
      ["我对青霉素过敏。", "I’m allergic to penicillin.", "Learn your own allergy by heart. You may need it in a hurry."],
      ["这个药怎么吃？", "How do I take this medicine?", "Medicine is “eaten” in Chinese, even when it is a liquid."]
    ],
    exchanges: [
      { heard: ["你好，哪里不舒服？", "Hello, what’s the matter?"], cue: "Sore throat, and a bit of a cough.", reply: ["嗓子疼，还有点咳嗽。", "I have a sore throat and a bit of a cough."] },
      { heard: ["发烧吗？", "Do you have a fever?"], cue: "No fever.", reply: ["不发烧。", "No fever."] },
      { heard: ["多久了？", "How long has it been?"], cue: "Two days.", reply: ["两天了。", "For two days now."] },
      { heard: ["有没有什么药过敏？", "Are you allergic to any medicine?"], cue: "You are allergic to penicillin.", reply: ["我对青霉素过敏。", "I’m allergic to penicillin."] },
      { heard: ["这个一天三次，饭后吃。", "Take this three times a day, after meals."], cue: "Say it back to check.", reply: ["一天三次，饭后吃，对吧？", "Three times a day, after meals, right?"] }
    ],
    reading: {
      title: "Medicine label",
      lines: [
        ["一日三次，一次一片", "Three times a day, one tablet each time"],
        ["饭后服用", "Take after meals"],
        ["服药期间请勿饮酒", "Do not drink alcohol while taking this medicine"],
        ["请放在儿童接触不到的地方", "Keep out of the reach of children"]
      ],
      question: "What should you not do while taking it?",
      options: ["Eat beforehand", "Drink alcohol", "Take more than one kind of food"],
      answer: 1,
      explain: "请勿 is the written “do not”, and 饮酒 is a formal way to say drink alcohol."
    },
    writing: {
      prompt: "Message your manager that you are unwell and would like the day off.",
      sample: ["我今天不舒服，想请一天假。", "I’m not well today. I’d like to take the day off."],
      characters: ["疼", "药"]
    }
  },
  {
    id: "hotel",
    title: "Fix a problem at a hotel",
    category: "Travel",
    blurb: "Check in, report something broken and get it sorted out.",
    scene: "You check in, go up to your room and find the air conditioning does not work. You ring reception.",
    partner: "Receptionist",
    goals: ["Check in with your booking", "Explain what is broken", "Ask to change rooms"],
    tips: [
      "Hotels have to register your passport, so have it ready.",
      "If you are told 马上, ask 大概多久？ It can mean five minutes or an hour.",
      "坏了 covers anything that has stopped working: 空调坏了, 门锁坏了."
    ],
    phrases: [
      ["我在网上订的。", "I booked it online.", "Have the booking open on your phone."],
      ["空调坏了。", "The air conditioning is broken.", "Name the thing, then add 坏了. That is a full complaint."],
      ["能换个房间吗？", "Could I change rooms?", "Calm and direct. You do not need a long explanation."],
      ["早餐几点开始？", "What time does breakfast start?", "几点结束？ asks when it ends."],
      ["可以晚点退房吗？", "Could I check out a bit later?", "Ask the evening before. It is often free."]
    ],
    exchanges: [
      { heard: ["您好，请问有预订吗？", "Hello, do you have a booking?"], cue: "Yes, you booked online.", reply: ["有，我在网上订的。", "Yes, I booked it online."] },
      { heard: ["麻烦出示一下护照。", "May I see your passport, please?"], cue: "Hand it over.", reply: ["好的，给您。", "Sure, here you are."] },
      { heard: ["您好，前台，有什么可以帮您？", "Hello, reception. How can I help?"], cue: "The air conditioning in your room is broken.", reply: ["房间的空调坏了。", "The air conditioning in my room is broken."] },
      { heard: ["不好意思，马上派人去看。", "I’m sorry. I’ll send someone up right away."], cue: "Ask roughly how long it will take.", reply: ["大概要多久？", "Roughly how long will it take?"] },
      { heard: ["可能要一个小时。", "It might take an hour."], cue: "Ask to change rooms.", reply: ["那能换个房间吗？", "Then could I change rooms?"] }
    ],
    reading: {
      title: "Card in your room",
      lines: [
        ["早餐：七点到九点半，二楼餐厅", "Breakfast: 7:00 to 9:30, second-floor restaurant"],
        ["退房：中午十二点前", "Check-out: before 12 noon"],
        ["房间内禁止吸烟", "No smoking in the room"],
        ["需要帮助请拨打前台电话", "Call reception if you need help"]
      ],
      question: "By what time do you need to check out?",
      options: ["9:30", "Midday", "7:00 pm"],
      answer: 1,
      explain: "退房 is “check out” and 中午十二点前 is “before 12 noon”."
    },
    writing: {
      prompt: "Message reception to send two towels to your room, number 806.",
      sample: ["请送两条毛巾到806房间，谢谢。", "Please send two towels to room 806, thank you."],
      characters: ["房", "早"]
    }
  }
];

function build(draft: Draft): LessonContent {
  return {
    title: draft.title,
    scene: draft.scene,
    partner: draft.partner,
    goals: draft.goals,
    tips: draft.tips,
    phrases: draft.phrases.map(([hanzi, english, note]) => ({ ...toLine(hanzi, english), note })),
    exchanges: draft.exchanges.map(({ heard, cue, reply }) => ({ heard: toLine(...heard), cue, reply: toLine(...reply) })),
    reading: { ...draft.reading, lines: draft.reading.lines.map((line) => toLine(...line)) },
    writing: { ...draft.writing, sample: toLine(...draft.writing.sample) }
  };
}

export const LIBRARY_TOPICS: LibraryTopic[] = DRAFTS.map(({ id, title, category, blurb }) => ({ id, title, category, blurb }));

export function libraryLesson(topicId: string): LessonContent | null {
  const draft = DRAFTS.find((item) => item.id === topicId);
  return draft ? build(draft) : null;
}
