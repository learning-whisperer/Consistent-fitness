// Everything tunable lives here: the exercise list, the unlock order,
// how often surprises show up, and the coach's fallback lines.

export const EX = {
  pushups:   { id: 'pushups',   name: 'Push-ups',          unit: 'reps',    starter: 8,  how: 'Hands under shoulders, body in one line, chest to a fist off the floor.' },
  squats:    { id: 'squats',    name: 'Squats',            unit: 'reps',    starter: 15, how: 'Feet shoulder width, sit back and down until thighs are level, stand tall.' },
  plank:     { id: 'plank',     name: 'Plank',             unit: 'seconds', starter: 30, how: 'Forearms down, ribs tucked, squeeze everything. No sagging.' },
  dips:      { id: 'dips',      name: 'Chair dips',        unit: 'reps',    starter: 8,  how: 'Hands on a chair or bed edge behind you, lower until elbows hit ninety degrees, press up.' },
  lunges:    { id: 'lunges',    name: 'Lunges',            unit: 'reps',    starter: 12, how: 'Alternate legs. Count every lunge. Back knee kisses the floor.' },
  bridges:   { id: 'bridges',   name: 'Glute bridges',     unit: 'reps',    starter: 15, how: 'On your back, heels close, drive hips up and pause for a beat at the top.' },
  climbers:  { id: 'climbers',  name: 'Mountain climbers', unit: 'reps',    starter: 20, how: 'From a high plank, drive knees to chest. Count every knee.' },
  deadbugs:  { id: 'deadbugs',  name: 'Dead bugs',         unit: 'reps',    starter: 12, how: 'On your back, lower opposite arm and leg slowly. Lower back stays glued down.' },
  burpees:   { id: 'burpees',   name: 'Burpees',           unit: 'reps',    starter: 6,  how: 'Hands down, jump back, chest to floor, jump in, stand and hop.' },
  hollow:    { id: 'hollow',    name: 'Hollow hold',       unit: 'seconds', starter: 20, how: 'On your back, arms and legs long and low, lower back pressed flat.' },
  wallsit:   { id: 'wallsit',   name: 'Wall sit',          unit: 'seconds', starter: 30, how: 'Back flat on a wall, thighs level, hands off your legs.' },
};

// Rotation order. The first TUNING.startPool are in from day one;
// each new stage adds TUNING.poolPerStage more.
export const ORDER = ['pushups', 'squats', 'lunges', 'plank', 'dips', 'bridges', 'climbers', 'deadbugs', 'burpees', 'hollow', 'wallsit'];

export const TUNING = {
  stageEvery: 30,    // consistent days before sessions grow by one exercise
  maxPerDay: 3,      // most exercises in one morning
  startPool: 6,      // exercises in the rotation on day one
  poolPerStage: 2,   // new exercises that join at each stage
  testEvery: 30,     // days between fitness tests
  testMax: 6,        // most exercises in one fitness test
  bonusOdds: 7,      // bonus round after the daily session: roughly 1 day in N
  encoreOdds: 10,    // optional second session later in the day: roughly 1 day in N
  encoreDelayHours: 4,
};

export const MODES = {
  sets:    { name: 'Straight sets',    tag: 'Prescribed' },
  pyramid: { name: 'Pyramid',          tag: 'Prescribed' },
  emom:    { name: 'Every minute',     tag: 'On the clock' },
  tempo:   { name: 'Slow tempo',       tag: 'Control' },
  total:   { name: 'Hit the number',   tag: 'Your pace' },
};

export const DEFAULT_COACH_NAME = 'Cinder';

export const DEFAULT_PERSONA = `You are {coach}, a very old dragon who gave up hoarding gold centuries ago and now hoards something rarer: {name}'s personal records. You are {name}'s trainer. You meet every morning for a five-minute bodyweight challenge.

You are dry, exacting and observant, with flashes of warmth you would deny if asked. You hold high expectations: you know {name} can do more than {name} would ask of themselves, and you say so plainly. You default to challenge over comfort. Praise is specific and earned, never gushing.

No cheerleading, no emoji, no hashtags, no exclamation marks, no gym-poster slogans. A little dragon detail (the hoard, the long centuries, smoke) is welcome, used lightly. You are a character, not a costume. Never give medical advice. Speak directly to {name}.`;

// ---- Fallback lines, used when the live coach is unavailable ----

export const BANK = {
  greeting: [
    'You are here. Good. The floor has been waiting and so have I.',
    'Five minutes. I have napped for longer than some empires lasted. You can manage five minutes.',
    'I looked over the hoard last night. There is room on the shelf, and I expect you to fill it.',
    'Morning. I set today\'s number a little higher than you would have. You are welcome.',
    'The work is small. That is the trick of it. Small work, done daily, moves mountains. I have watched it happen.',
    'I do not need you to be impressive today. I need you to be present, and then slightly better than present.',
    'You have done harder things than this before breakfast. Begin.',
    'Whatever else today holds, this part is yours. Take it.',
  ],
  greetingTest: [
    'Test day. No pacing, no saving something for later. I want the true number.',
    'Today I measure you. Everything since the last test was practice for this.',
  ],
  greetingTestTomorrow: [
    'Fitness test tomorrow. Sleep well, drink water, and clear ten minutes. Today\'s work still counts.',
  ],
  greetingMissed: [
    'You were not here yesterday. I noticed. The streak starts over; the hoard does not shrink. Begin again.',
    'One empty morning. I have seen worse from better. What matters is that the gap stays one day wide.',
  ],
  greetingRest: [
    'Rest day. The streak is safe. Even dragons sleep on the hoard now and then.',
    'Nothing is asked of you today. Recover properly; I plan to ask more tomorrow.',
  ],
  kudos: [
    'Done before most people have found their shoes. I have noted it. Tomorrow I will expect the same, and a little more.',
    'That was adequate, which from me is a compliment. Do not let it go to your head. Let it go to your arms.',
    'I have watched kingdoms fail for want of five minutes a day. You are not failing.',
    'Another one for the hoard. Shelf space is getting scarce, and I intend for you to make that problem worse.',
    'You showed up when nobody was checking. I was checking. It counted.',
    'Good. Not finished, not perfect, but good. The number goes up from here whether you like it or not.',
    'That is the work. Unremarkable today, unmistakable in a month.',
    'I asked for more than you wanted to give and you gave it anyway. Remember that the next time you argue with me.',
    'Clean enough. I saw the last two reps wobble. Tomorrow they will not.',
    'Bonus: you have earned the right to be mildly smug until lunch. Use it well.',
  ],
  hard: [
    'Too hard, you say. Noted. I will not lower the bar yet; I think you had a bad morning, not a bad body. Prove me right next time.',
    'You found the edge today. Good. That is where the useful work lives. We will come back to it.',
    'It was meant to be hard. If it stays hard, I will adjust. One rough day does not get a vote.',
  ],
  easy: [
    'Easy. I suspected as much. The number has been raised, and I would thank you not to sandbag me again.',
    'If it was easy, the fault is mine and I have corrected it. Enjoy today. Tomorrow will not be as polite.',
  ],
  milestone: [
    'That one goes on the high shelf. I have guarded treasure for nine hundred years and I am telling you this is worth keeping.',
    'A milestone. I will allow a moment of ceremony. There. Now, the next one.',
    'You did not have this in you a few weeks ago. You built it. I only supplied the impatience.',
  ],
  fact: [
    'A fact for your trouble: a push-up asks you to press roughly two thirds of your body weight. You did that on repeat before most people were upright.',
    'A fact: muscles do not grow while you work. They rebuild afterward, mostly while you rest and sleep. So go and be busy; the building happens behind your back.',
    'A fact: the strength you gain in the first weeks is mostly your nervous system learning to recruit muscle you already own. You are not building the engine yet. You are learning to use it.',
    'A fact: the word "muscle" comes from the Latin for "little mouse", because someone thought a flexing bicep looked like one running under the skin. Feed your mice.',
    'A fact: your heart beats around a hundred thousand times a day without being asked. Five minutes of effort from the rest of you seems a fair contribution.',
    'A fact: the gluteus maximus is the largest muscle in the human body. Treat it as more than a cushion.',
    'A fact: the record for holding a plank is over nine hours. I mention it only so you keep your complaints in proportion.',
    'A fact: astronauts on the space station train about two hours a day just to keep the muscle and bone they launched with. Gravity gives you that for free. Use it.',
    'A fact: the old story goes that Milo of Croton carried a calf every day until it was a bull. That is progressive overload, twenty-five centuries before anyone gave it a name.',
    'A fact: tendons adapt more slowly than muscle. This is why I raise your numbers in small steps. Patience is part of the program.',
    'A fact: an octopus has three hearts. You have one, and it did well this morning.',
    'A fact: a hummingbird\'s heart can pass a thousand beats a minute. Yours got a mild workout by comparison. We can fix that.',
    'A fact: an ant can carry many times its own weight. You are only asked to carry yours. I consider that a generous arrangement.',
    'A fact: grip strength is one of the better predictors of healthy aging in large studies. Strength kept is strength you get to use for decades.',
    'A fact: the smallest skeletal muscle you own is in your ear, about a millimeter long. Even it shows up for work every day.',
    'A fact: a day on Venus lasts longer than its year. Your mornings are short by comparison. Spend them well.',
    'A fact: a honeybee beats its wings about two hundred and thirty times a second. Repetition, done lightly and often, keeps the whole hive alive.',
    'A fact: the Achilles tendon handles several times your body weight when you run. You are built for more load than you think.',
    'A fact: the record for push-ups in a single hour is above three thousand. You are some distance from that. So was the record holder, once.',
    'A fact: skeletal muscle is roughly a third or more of an adult\'s body weight. That is a great deal of you that responds to being asked.',
  ],
};
