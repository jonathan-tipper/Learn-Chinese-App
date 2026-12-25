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
  },
  {
    id: "new-year",
    title: "Visit for Chinese New Year",
    category: "Friends and family",
    blurb: "Arrive well, handle red envelopes, and survive being fed.",
    scene: "It is the second day of the New Year. A friend has invited you to their family home, and their aunt opens the door.",
    partner: "Friend’s aunt",
    goals: ["Give New Year greetings", "Hand over your gift", "Turn down more food politely"],
    tips: [
      "Bring fruit or a gift box. Avoid clocks and pears, because the words sound like bad luck.",
      "Take a red envelope with both hands, and do not open it in front of the person who gave it.",
      "Hosts will offer food several times. Saying you are full once is rarely enough."
    ],
    phrases: [
      ["新年好！", "Happy New Year!", "Fine for everyone, all through the holiday. 过年好 is common in the north."],
      ["祝您身体健康，万事如意。", "I wish you good health and all the best.", "A set phrase that suits anyone older than you. 恭喜发财 is more playful."],
      ["一点小心意，您收下。", "It’s just a small gift. Please take it.", "Say this as you hand it over with both hands."],
      ["真的吃饱了，太好吃了。", "I really am full. It was delicious.", "The praise makes the refusal polite."],
      ["那我就不客气了。", "In that case, I will. Thank you.", "For when you give in and accept something."]
    ],
    exchanges: [
      { heard: ["新年好！快进来，外面冷。", "Happy New Year! Come in, it’s cold out."], cue: "Wish her a happy New Year.", reply: ["阿姨新年好！", "Happy New Year, Auntie!"] },
      { heard: ["来就来，还带什么东西呀！", "You didn’t need to bring anything!"], cue: "Say it is only something small.", reply: ["一点小心意，您收下。", "It’s just a small gift. Please take it."] },
      { heard: ["别客气，多吃点！", "Don’t be shy, eat more!"], cue: "Say you really are full, and that it was delicious.", reply: ["真的吃饱了，太好吃了。", "I really am full. It was delicious."] },
      { heard: ["今年没回家过年啊？", "So you didn’t go home for the New Year this year?"], cue: "Say no, you are spending it here this year.", reply: ["没回，今年在这儿过。", "No, I’m spending it here this year."] },
      { heard: ["这个红包你拿着。", "Here, take this red envelope."], cue: "Thank her and wish her good health.", reply: ["谢谢阿姨，祝您身体健康！", "Thank you, Auntie. I wish you good health!"] }
    ],
    reading: {
      title: "Message in the family group chat",
      lines: [
        ["大家新年好！", "Happy New Year, everyone!"],
        ["初二中午来我家吃饭", "Come to mine for lunch on the second day of the New Year"],
        ["不用带东西，人来就好", "No need to bring anything, just come"],
        ["开车的提前说，我留车位", "If you’re driving, tell me ahead and I’ll keep a parking space"]
      ],
      question: "Who should reply in advance?",
      options: ["Anyone who is driving", "Anyone who is bringing food", "Anyone who can’t eat meat"],
      answer: 0,
      explain: "开车的 is “those who are driving”, 提前说 is “say ahead of time”, and 车位 is a parking space."
    },
    writing: {
      prompt: "Send a New Year message to a colleague you like.",
      sample: ["新年快乐！祝你新的一年一切顺利。", "Happy New Year! I hope everything goes well for you this year."],
      characters: ["年", "好"]
    }
  },
  {
    id: "doctor",
    title: "See a doctor",
    category: "Health",
    blurb: "Say what hurts, since when, and understand what to do next.",
    scene: "You have had a fever and a sore throat since yesterday. You have registered at the hospital, and it is your turn.",
    partner: "Doctor",
    goals: ["Describe your symptoms", "Say how long you have had them", "Understand what to do next"],
    tips: [
      "You register first, which is called 挂号, and then wait for your number. You often pay before tests and medicine.",
      "Doctors move quickly. Lead with the main symptom and when it started.",
      "Some hospitals see anyone with a fever in a separate clinic, called 发热门诊. If they point you there, that is why.",
      "In an emergency call 120 for an ambulance. This lesson is for language, not medical advice."
    ],
    phrases: [
      ["我发烧了，嗓子疼。", "I have a fever and a sore throat.", "Name the part, then add 疼: 头疼, 肚子疼."],
      ["从昨天开始的。", "It started yesterday.", "Swap in any time: 从早上开始的."],
      ["我对青霉素过敏。", "I’m allergic to penicillin.", "Say this even if nobody asks."],
      ["这个药怎么吃？", "How do I take this medicine?", "吃药 covers tablets and most syrups."],
      ["您能写下来吗？", "Could you write it down?", "You can then translate it at your own pace."]
    ],
    exchanges: [
      { heard: ["哪里不舒服？", "What’s the trouble?"], cue: "You have a fever and a sore throat.", reply: ["我发烧了，嗓子疼。", "I have a fever and a sore throat."] },
      { heard: ["多长时间了？", "How long have you had it?"], cue: "Since yesterday.", reply: ["从昨天开始的。", "It started yesterday."] },
      { heard: ["咳嗽吗？", "Do you have a cough?"], cue: "A little, at night.", reply: ["晚上有点儿咳嗽。", "I cough a little at night."] },
      { heard: ["有没有药物过敏？", "Are you allergic to any medicine?"], cue: "You are allergic to penicillin.", reply: ["我对青霉素过敏。", "I’m allergic to penicillin."] },
      { heard: ["先去验个血，再回来找我。", "Go and have a blood test first, then come back to me."], cue: "Ask where to have the blood test.", reply: ["好的，在哪儿验血？", "OK. Where do I have the blood test?"] }
    ],
    reading: {
      title: "Signs in the hospital",
      lines: [
        ["一楼：挂号、收费、药房", "Floor 1 (street level): registration, payment, pharmacy"],
        ["二楼：内科、验血", "Floor 2: internal medicine, blood tests"],
        ["三楼：外科", "Floor 3: surgery"],
        ["请先缴费，再取药", "Please pay before collecting medicine"]
      ],
      question: "Where do you collect medicine?",
      options: ["On floor 1", "On floor 2", "On floor 3"],
      answer: 0,
      explain: "药房 is “pharmacy”, and it is listed under 一楼. China counts the street-level floor as floor 1."
    },
    writing: {
      prompt: "Text your manager that you are ill, are going to the hospital and need the day off.",
      sample: ["我发烧了，要去医院，今天想请一天假。", "I have a fever and need to go to hospital, so I’d like to take today off."],
      characters: ["医", "药"]
    }
  },
  {
    id: "train",
    title: "Catch a train",
    category: "Travel",
    blurb: "Find your gate, sort out a seat, and change your ticket.",
    scene: "You are at a high-speed railway station and running late. You go to the ticket window to change to a later train.",
    partner: "Ticket clerk",
    goals: ["Change to a later train", "Choose a seat", "Find out where to board"],
    tips: [
      "Tickets are linked to your passport, so there is often no paper ticket.",
      "Gates usually close a few minutes before departure, not at departure.",
      "改签 means changing a ticket. 退票 means getting your money back."
    ],
    phrases: [
      ["我想改签。", "I’d like to change my ticket.", "The exact word staff use, so it gets you there fastest."],
      ["最近一班是几点？", "What time is the next one?", "Works for trains, buses and boats."],
      ["有靠窗的吗？", "Do you have a window seat?", "An aisle seat is 靠过道的."],
      ["在哪儿检票？", "Where do I board?", "检票 is the ticket check at the gate. Your gate is the 检票口."],
      ["不好意思，这是我的座位。", "Excuse me, this is my seat.", "Show your seat number as you say it."]
    ],
    exchanges: [
      { heard: ["您好，办什么？", "Hello, what do you need?"], cue: "You want to change your ticket, because you won’t make your train.", reply: ["我想改签，赶不上了。", "I’d like to change my ticket. I won’t make it."] },
      { heard: ["改到几点的？", "To what time?"], cue: "Ask when the next one is.", reply: ["最近一班是几点？", "What time is the next one?"] },
      { heard: ["三点二十，只有二等座了。", "3:20, but there’s only second class left."], cue: "That’s fine. Ask for a window seat.", reply: ["可以，有靠窗的吗？", "That’s fine. Do you have a window seat?"] },
      { heard: ["有，护照给我一下。", "Yes. Your passport, please."], cue: "Hand it over.", reply: ["好的，给您。", "Sure, here you are."] },
      { heard: ["好了，改好了。", "Done, it’s changed."], cue: "Ask where to board.", reply: ["谢谢，在哪儿检票？", "Thanks. Where do I board?"] }
    ],
    reading: {
      title: "Departure board",
      lines: [
        ["G103 开往上海 15:20", "G103 to Shanghai, 15:20"],
        ["检票口：A12", "Gate: A12"],
        ["状态：晚点约30分钟", "Status: about 30 minutes late"],
        ["请在候车室等候", "Please wait in the waiting room"]
      ],
      question: "What does the board tell you about this train?",
      options: ["It has been cancelled", "It is running late", "It is boarding now"],
      answer: 1,
      explain: "晚点 is “late”, for trains and flights. 约30分钟 is “about 30 minutes”."
    },
    writing: {
      prompt: "Text the friend collecting you that your train is half an hour late and you will arrive around six.",
      sample: ["火车晚点半小时，我大概六点到。", "My train is half an hour late. I’ll get there around six."],
      characters: ["车", "票"]
    }
  },
  {
    id: "market",
    title: "Shop at a market",
    category: "Food and drink",
    blurb: "Ask the price, buy the amount you want, and get a better deal.",
    scene: "You are at a fruit stall in a street market. Prices are by weight, and there is room to talk.",
    partner: "Stallholder",
    goals: ["Ask what something costs", "Say how much you want", "Ask for a better price"],
    tips: [
      "Prices are usually per 斤, which is 500 grams.",
      "Haggling is normal at stalls and in tourist markets, but not in supermarkets or chain shops.",
      "块 is the spoken word for yuan. 毛 is a tenth of one."
    ],
    phrases: [
      ["这个怎么卖？", "How much is this?", "The usual question when things are sold by weight. 多少钱？ works too."],
      ["来两斤。", "I’ll take a kilo.", "两斤 is one kilo. For half a kilo, say 来一斤."],
      ["能便宜点儿吗？", "Could you make it cheaper?", "Smile as you say it. It is a friendly question."],
      ["甜不甜？", "Is it sweet?", "Repeating a word around 不 makes a question. Many stalls will let you taste."],
      ["就这些。", "That’s everything.", "Stops the “anything else?” questions."]
    ],
    exchanges: [
      { heard: ["来看看，今天的草莓特别好！", "Have a look, the strawberries are really good today!"], cue: "Ask how much they are.", reply: ["草莓怎么卖？", "How much are the strawberries?"] },
      { heard: ["二十五块一斤。", "25 yuan for half a kilo."], cue: "Ask for a lower price.", reply: ["有点儿贵，能便宜点儿吗？", "That’s a bit expensive. Could you make it cheaper?"] },
      { heard: ["买两斤算你四十。", "Take a kilo and I’ll make it 40."], cue: "Agree, and take a kilo.", reply: ["行，来两斤。", "OK, I’ll take a kilo."] },
      { heard: ["还要别的吗？", "Anything else?"], cue: "That’s everything.", reply: ["不要了，就这些。", "No, that’s everything."] },
      { heard: ["要袋子吗？", "Do you need a bag?"], cue: "No, you have one.", reply: ["不用，我自己带了。", "No, I’ve brought my own."] }
    ],
    reading: {
      title: "Signs on the stall",
      lines: [
        ["草莓：25元一斤", "Strawberries: 25 yuan for half a kilo"],
        ["苹果：10元三斤", "Apples: 10 yuan for one and a half kilos"],
        ["先尝后买", "Taste before you buy"],
        ["不甜不要钱", "If it isn’t sweet, it’s free"]
      ],
      question: "What does 10 yuan buy?",
      options: ["One and a half kilos of apples", "Half a kilo of strawberries", "Three kilos of apples"],
      answer: 0,
      explain: "10元三斤 is 10 yuan for three 斤. Each 斤 is half a kilo, so that is one and a half kilos."
    },
    writing: {
      prompt: "Ask your flatmate to pick up some apples and a kilo of strawberries.",
      sample: ["帮我买点儿苹果，再买两斤草莓。", "Buy me some apples, and a kilo of strawberries too."],
      characters: ["买", "斤"]
    }
  },
  {
    id: "haircut",
    title: "Get a haircut",
    category: "Daily life",
    blurb: "Say what you want, stop them in time, and dodge the membership card.",
    scene: "You sit down in a hair salon. The stylist is friendly, and the salon would like you to sign up for a card.",
    partner: "Hairdresser",
    goals: ["Say how you want your hair", "Correct it while they cut", "Turn down the membership card"],
    tips: [
      "Show a photo. Words for hairstyles are vague in any language.",
      "Prices often depend on the stylist, so ask before you sit down.",
      "Expect to be offered a 会员卡, a membership card. You usually have to load money onto it first. A short, friendly no is enough."
    ],
    phrases: [
      ["剪短一点儿就行。", "Just a bit shorter.", "Safer than 剪短, which could mean a lot shorter."],
      ["照这个剪。", "Cut it like this.", "Say it while you show a photo."],
      ["两边再短一点儿。", "A bit shorter at the sides.", "再…一点儿 means “a bit more”. The fringe is 刘海, and the back is 后面."],
      ["可以了，别再剪了。", "That’s good. Don’t cut any more.", "Say this early. It cannot be undone."],
      ["不办卡，谢谢。", "I don’t want a card, thanks.", "办卡 is signing up for a card."]
    ],
    exchanges: [
      { heard: ["今天想怎么剪？", "How would you like it today?"], cue: "Just a bit shorter.", reply: ["剪短一点儿就行。", "Just a bit shorter."] },
      { heard: ["两边要推短吗？", "Do you want the sides clipped short?"], cue: "Yes, but not too short.", reply: ["可以，别太短。", "OK, but not too short."] },
      { heard: ["你看看，这个长度行吗？", "Have a look. Is this length OK?"], cue: "Ask for the sides a bit shorter.", reply: ["两边再短一点儿。", "A bit shorter at the sides."] },
      { heard: ["现在办卡打八折，要不要办一张？", "It’s 20% off if you get a card now. Would you like one?"], cue: "Turn it down politely.", reply: ["不办卡，谢谢。", "I don’t want a card, thanks."] },
      { heard: ["好，一共六十八。", "OK, that’s 68 yuan."], cue: "Ask if you can scan to pay.", reply: ["可以扫码吗？", "Can I scan to pay?"] }
    ],
    reading: {
      title: "Price list",
      lines: [
        ["洗剪吹：68元", "Wash, cut and blow-dry: 68 yuan"],
        ["烫发：298元起", "Perm: from 298 yuan"],
        ["染发：258元起", "Colour: from 258 yuan"],
        ["会员八折", "20% off for members"]
      ],
      question: "What does 会员八折 mean?",
      options: ["Members pay 80% of the price", "Members get 80% off", "Members get every eighth visit free"],
      answer: 0,
      explain: "折 tells you how many tenths you pay, so 八折 is 80% of the price, or 20% off."
    },
    writing: {
      prompt: "Message the salon to book a haircut for three o’clock on Saturday afternoon.",
      sample: ["你好，我想约周六下午三点剪头发。", "Hi, I’d like to book a haircut for three on Saturday afternoon."],
      characters: ["头", "短"]
    }
  },
  {
    id: "repair",
    title: "Get something fixed at home",
    category: "Daily life",
    blurb: "Tell your landlord what is wrong and agree when someone can come.",
    scene: "There is no hot water in your flat. You ring your landlord to get it fixed.",
    partner: "Landlord",
    goals: ["Explain the problem", "Agree a time for the repair", "Check who pays"],
    tips: [
      "Send a photo or a short video on WeChat as well. It saves a lot of explaining.",
      "Say when you will be home, because the repair person may ring just before arriving.",
      "Ask about the cost before the work starts."
    ],
    phrases: [
      ["热水器坏了，没有热水。", "The water heater is broken. There’s no hot water.", "Say what broke, then what it means for you."],
      ["能找人来修一下吗？", "Could you get someone to fix it?", "修一下 is softer than 修."],
      ["我晚上六点以后在家。", "I’m home after six in the evening.", "以后 goes after the time. “Before six” is 六点以前."],
      ["维修费谁出？", "Who pays for the repair?", "Direct, and completely normal to ask."],
      ["修好了，谢谢。", "It’s fixed, thank you.", "好了 after a verb means it is finished and done properly."]
    ],
    exchanges: [
      { heard: ["喂，你好，怎么了？", "Hello? What’s up?"], cue: "The water heater is broken and there is no hot water.", reply: ["热水器坏了，没有热水。", "The water heater is broken. There’s no hot water."] },
      { heard: ["什么时候坏的？", "When did it break?"], cue: "This morning. Ask for someone to fix it.", reply: ["今天早上。能找人来修一下吗？", "This morning. Could you get someone to fix it?"] },
      { heard: ["明天上午师傅过去，行吗？", "The repairman can come tomorrow morning. Is that OK?"], cue: "You are at work then. Offer after six in the evening.", reply: ["上午我上班，晚上六点以后行吗？", "I’m at work in the morning. Would after six work?"] },
      { heard: ["行，我跟他说一声。", "OK, I’ll let him know."], cue: "Ask who pays for the repair.", reply: ["好的，维修费谁出？", "OK. Who pays for the repair?"] },
      { heard: ["我来出，你不用管。", "I’ll pay. Don’t worry about it."], cue: "Thank them.", reply: ["好，麻烦您了。", "Great, thank you for sorting it out."] }
    ],
    reading: {
      title: "Notice by the lift",
      lines: [
        ["停水通知", "Notice: water will be off"],
        ["时间：周三上午九点到下午四点", "Time: Wednesday, 9 am to 4 pm"],
        ["原因：水管维修", "Reason: pipe repairs"],
        ["请提前储水", "Please store water in advance"]
      ],
      question: "What should you do before Wednesday?",
      options: ["Pay the water bill", "Fill some containers with water", "Be at home for the repair"],
      answer: 1,
      explain: "停水 is “the water is cut off”, 提前 is “in advance”, and 储水 is “store water”."
    },
    writing: {
      prompt: "Text your landlord that the washing machine is broken, and ask when someone can come.",
      sample: ["洗衣机坏了，什么时候能来修？", "The washing machine is broken. When can someone come and fix it?"],
      characters: ["水", "修"]
    }
  },
  {
    id: "return-item",
    title: "Take something back",
    category: "Daily life",
    blurb: "Swap the wrong size or get your money back, without a fuss.",
    scene: "Yesterday you bought a jacket and it is too small. You are back at the shop with the receipt.",
    partner: "Shop assistant",
    goals: ["Say what is wrong", "Ask to swap it", "Ask for a refund if they can’t"],
    tips: [
      "换 is to swap and 退 is to return for a refund. Pick one to avoid confusion.",
      "Keep the label on and bring the receipt, called 小票.",
      "Most things bought online can be returned within seven days."
    ],
    phrases: [
      ["这件太小了，能换大一号的吗？", "This one’s too small. Could I swap it for the next size up?", "大一号 is one size up. 小一号 is one size down."],
      ["昨天刚买的。", "I only bought it yesterday.", "刚 makes it sound recent."],
      ["没穿过，吊牌还在。", "I haven’t worn it, and the tag’s still on.", "Answers their next two questions."],
      ["那可以退吗？", "Then could I return it?", "那 links it to what they just told you."],
      ["钱什么时候到账？", "When will the money arrive?", "到账 is money reaching your account."]
    ],
    exchanges: [
      { heard: ["您好，有什么需要？", "Hello, how can I help?"], cue: "It’s too small. Ask for the next size up.", reply: ["这件太小了，能换大一号的吗？", "This one’s too small. Could I swap it for the next size up?"] },
      { heard: ["小票带了吗？", "Do you have the receipt?"], cue: "Yes. You bought it yesterday.", reply: ["带了，昨天刚买的。", "Yes, I only bought it yesterday."] },
      { heard: ["不好意思，大一号的没货了。", "I’m sorry, the next size up is out of stock."], cue: "Ask if you can return it.", reply: ["那可以退吗？", "Then could I return it?"] },
      { heard: ["可以，衣服穿过吗？", "Yes. Have you worn it?"], cue: "No, and the tag is still on.", reply: ["没穿过，吊牌还在。", "No, and the tag’s still on."] },
      { heard: ["好，钱原路退回。", "OK, the refund will go back the way you paid."], cue: "Ask when the money will arrive.", reply: ["钱什么时候到账？", "When will the money arrive?"] }
    ],
    reading: {
      title: "Sign at the till",
      lines: [
        ["七天内可退换", "Returns and exchanges within seven days"],
        ["请保留小票和吊牌", "Please keep your receipt and tags"],
        ["特价商品不退不换", "No returns or exchanges on sale items"],
        ["退款三天内到账", "Refunds arrive within three days"]
      ],
      question: "Which items can’t be returned?",
      options: ["Items bought over three days ago", "Items bought at a sale price", "Items paid for by card"],
      answer: 1,
      explain: "特价商品 is “special price items”, and 不退不换 is “no returns, no exchanges”."
    },
    writing: {
      prompt: "Message an online shop: the shoes are too big and you want to return them.",
      sample: ["鞋子太大了，我想退货，怎么办理？", "The shoes are too big and I’d like to return them. How do I do that?"],
      characters: ["退", "换"]
    }
  },
  {
    id: "lost-phone",
    title: "Find something you lost",
    category: "Getting around",
    blurb: "Get help fast when your phone or bag is gone.",
    scene: "You have just left the metro and your phone is not in your pocket. You go to the service desk.",
    partner: "Metro staff",
    goals: ["Say what you lost", "Describe it and where you last had it", "Leave a way to reach you"],
    tips: [
      "Ask a stranger to ring your phone first. 能帮我打一下我的手机吗？ is a normal request.",
      "Remember the line and the direction of your train. Staff can radio ahead.",
      "For theft or danger call 110, the police."
    ],
    phrases: [
      ["我的手机丢了。", "I’ve lost my phone.", "丢了 covers lost and gone. If it was stolen, say 被偷了."],
      ["可能忘在地铁上了。", "I may have left it on the metro.", "忘在 is “left behind at”. You may also hear 落在, said là zài."],
      ["黑色的，有个蓝色的壳。", "It’s black, with a blue case.", "Start with the colour, then one thing that stands out."],
      ["能帮我打个电话吗？", "Could you make a call for me?", "For when you have no phone of your own."],
      ["找到了请联系我。", "Please contact me if you find it.", "Hand over a friend’s number as you say it."]
    ],
    exchanges: [
      { heard: ["您好，需要帮忙吗？", "Hello, do you need help?"], cue: "You have lost your phone.", reply: ["我的手机丢了。", "I’ve lost my phone."] },
      { heard: ["别着急，在哪儿丢的？", "Don’t worry. Where did you lose it?"], cue: "You may have left it on the metro.", reply: ["可能忘在地铁上了。", "I may have left it on the metro."] },
      { heard: ["什么样的手机？", "What does it look like?"], cue: "It’s black, with a blue case.", reply: ["黑色的，有个蓝色的壳。", "It’s black, with a blue case."] },
      { heard: ["您坐的是几号线？", "Which line were you on?"], cue: "Line 2, about ten minutes ago.", reply: ["二号线，大概十分钟以前。", "Line 2, about ten minutes ago."] },
      { heard: ["留个联系方式吧，找到了通知您。", "Leave your contact details and we’ll let you know if we find it."], cue: "Give a friend’s number.", reply: ["好，这是我朋友的电话。", "OK, this is my friend’s number."] }
    ],
    reading: {
      title: "Lost property notice",
      lines: [
        ["失物招领", "Lost property"],
        ["地点：二号线人民广场站", "Place: People’s Square station, Line 2"],
        ["时间：每天9:00到18:00", "Hours: 9:00 to 18:00 every day"],
        ["领取时请带身份证件", "Bring ID when you collect your things"]
      ],
      question: "What do you need to bring?",
      options: ["Your ticket", "Proof of who you are", "A photo of the item"],
      answer: 1,
      explain: "领取时 is “when collecting”, and 身份证件 is an identity document, such as a passport."
    },
    writing: {
      prompt: "You are Xiao Li (小李), using a friend’s phone. Say who you are, that your phone is lost, and to contact this number.",
      sample: ["我是小李，手机丢了，有事先联系这个号。", "It’s Xiao Li. I’ve lost my phone. If you need me, contact this number for now."],
      characters: ["手", "找"]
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
