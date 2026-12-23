// @ts-check
// The story of "Renae: Carry the Sun", as data. No DOM, no three.js: the
// director in story.js plays these beats, and tests load this file in Node.
//
// Every evening the lamplighters of the Lantern Isles carry the last of the
// sunlight home. Every morning they give it back. One morning there is nothing
// to give, because the Hush has gathered it all up. Renae carries the one ember
// that is left.
//
// Voice: short lines, plain words, dry humor. Nobody explains the theme. The
// Hush speaks in lower case and never shouts. All characters are invented;
// see AGENTS.md before adding one.

/**
 * @typedef {"renae" | "ember" | "sinag" | "basti" | "hush"} Speaker
 * @typedef {[speaker: Speaker, line: string]} Line
 * @typedef {object} Beat
 * @property {"scene" | "radio"} type A scene holds play with a staged camera and
 *   waits for the player. A radio beat plays over the action and never blocks.
 * @property {string} [shot] Camera staging for a scene.
 * @property {Line[]} lines
 * @property {{ prompt: string, options: { label: string, next: string }[] }} [choice]
 */

/** Name on the dialogue plate and its accent color, by speaker. */
export const CAST = {
  renae: { name: "Renae", color: "#ffd45e" },
  ember: { name: "Ember", color: "#ff9a4d" },
  sinag: { name: "Keeper Sinag", color: "#9fe3c0" },
  basti: { name: "Basti", color: "#8cc8ff" },
  hush: { name: "The Hush", color: "#b9a6ff" },
};

/** Chapter cards, indexed by arena. */
export const CHAPTERS = [
  { number: "One", title: "Sunbreak Isle" },
  { number: "Two", title: "Driftwood Docks" },
  { number: "Three", title: "Aurora Atoll" },
];

/** @type {Record<string, Beat>} */
export const BEATS = {
  // Chapter one
  prologue: {
    type: "scene",
    shot: "prologue",
    lines: [
      [
        "sinag",
        "Every evening, the lamplighters carry the last of the sun home.",
      ],
      ["sinag", "Every morning, we give it back."],
      ["sinag", "This morning there was nothing left to give."],
      ["renae", "Almost nothing."],
      ["ember", "Is it always this dark?"],
      ["renae", "No. You're usually a lot bigger."],
      ["ember", "How much bigger?"],
      ["renae", "You were the sun."],
      ["ember", "Oh."],
      ["renae", "Come on. Let's go and find the rest of you."],
    ],
  },
  wave1: {
    type: "radio",
    lines: [
      [
        "sinag",
        "They're climbing up out of the clouds. They go where the light is.",
      ],
      ["renae", "And right now that's me."],
      [
        "ember",
        "They're full of little pieces of me. Can you shake them loose?",
      ],
    ],
  },
  clear1: {
    type: "radio",
    lines: [
      ["ember", "Look up! They didn't go out. They went home."],
      [
        "sinag",
        "That's the work, Renae. You aren't ending anything. You're letting it go.",
      ],
    ],
  },
  wave2: {
    type: "radio",
    lines: [
      ["sinag", "There's a big one coming. When it rears up, jump."],
      ["renae", "And if I don't?"],
      ["sinag", "Then you'll jump the second time."],
    ],
  },

  // Chapter two
  docks: {
    type: "scene",
    shot: "docks",
    lines: [
      ["basti", "You're late. The sun was due at six."],
      ["renae", "It's running behind."],
      [
        "basti",
        "I have one crane, one lamp and forty meters of extension cord. Where do you want them?",
      ],
      ["renae", "Wherever it's darkest."],
      ["basti", "That's everywhere."],
      ["renae", "Then start here."],
    ],
  },
  wave3: {
    type: "radio",
    lines: [
      [
        "basti",
        "Some of these ones spit. Keep a container between you and them.",
      ],
      ["ember", "And that round one comes apart into two."],
      ["renae", "Good. Two more to send home."],
    ],
  },
  clear3: {
    type: "radio",
    lines: [
      ["basti", "My lamp just got brighter. I didn't touch it."],
      ["ember", "I did. Hello, Basti."],
      ["basti", "Renae, your lantern is talking to me."],
    ],
  },
  wave4: {
    type: "radio",
    lines: [
      ["basti", "There's one at the back that keeps mending the others."],
      ["sinag", "Go to it first. It thinks it's helping."],
    ],
  },

  // Chapter three
  atoll: {
    type: "scene",
    shot: "atoll",
    lines: [
      ["hush", "you brought it here."],
      ["hush", "good. it is so loud out there. put it down."],
      ["renae", "It isn't mine to put down."],
      ["hush", "everything goes out. i only keep it from going out alone."],
      ["ember", "Renae. All the rest of me is in there."],
      ["renae", "I know. Stay close."],
    ],
  },
  phase2: {
    type: "radio",
    lines: [
      [
        "hush",
        "every lamp that ever went dark, i kept. i know all of their names.",
      ],
      ["renae", "Then you know they were lit for somebody."],
    ],
  },
  phase3: {
    type: "radio",
    lines: [
      [
        "hush",
        "you will leave, and it will be dark again. it is always dark again.",
      ],
      ["ember", "It isn't angry. It's afraid."],
      ["sinag", "So was I, my first night on the rounds. Keep going, Renae."],
    ],
  },
  ending: {
    type: "scene",
    shot: "ending",
    lines: [
      [
        "renae",
        "You've been sitting in the dark, holding every lamp there is.",
      ],
      ["hush", "if i let go, they leave."],
    ],
    choice: {
      prompt: "The Hush is waiting.",
      options: [
        { label: "Give it a piece of the ember", next: "share" },
        { label: "Ask it to let go", next: "release" },
      ],
    },
  },
  share: {
    type: "scene",
    shot: "ending",
    lines: [
      ["renae", "Here. This one is yours. You don't have to take it."],
      ["hush", "it is warm."],
      ["ember", "You can hold it as long as you like. There's more of me."],
      ["hush", "will you come back?"],
      ["renae", "Every evening. That's the job."],
    ],
  },
  release: {
    type: "scene",
    shot: "ending",
    lines: [
      [
        "renae",
        "They were never meant to be kept. Open your hands and watch where they land.",
      ],
      ["hush", "it will be so quiet."],
      ["renae", "Look up."],
      ["hush", "oh. they stayed."],
      ["ember", "They always do. You only had to look from further away."],
    ],
  },
  epilogue: {
    type: "scene",
    shot: "epilogue",
    lines: [
      [
        "sinag",
        "The sun came up at 6:04. Nobody on the isles said a word about it being late.",
      ],
      ["basti", "I said a word."],
      ["ember", "Renae? Will you still carry me?"],
      ["renae", "Until this evening. Then we carry everybody home."],
    ],
  },
};

/** Radio beat to play when a wave starts or clears, by wave number. */
export const WAVE_BEATS = {
  start: { 1: "wave1", 2: "wave2", 3: "wave3", 4: "wave4" },
  clear: { 1: "clear1", 3: "clear3" },
};
/** Scene to play on arriving in an arena, by arena index. */
export const ARRIVALS = ["prologue", "docks", "atoll"];
/** Radio beat to play when the Hush enters a phase, by phase number. */
export const PHASE_BEATS = { 2: "phase2", 3: "phase3" };

/**
 * What people say when you stop to talk, by arena. Each talk plays once, then
 * the last one repeats.
 * @type {{ speaker: Speaker, talks: Line[][] }[]}
 */
export const TALKS = [
  {
    speaker: "sinag",
    talks: [
      [
        [
          "sinag",
          "Forty years I walked these rounds. Do you know what I learned?",
        ],
        ["renae", "What?"],
        ["sinag", "Wear better shoes."],
      ],
      [
        ["renae", "Were you ever scared you'd drop it?"],
        ["sinag", "Every night. So I held it with both hands."],
      ],
      [["sinag", "Go on. I'll keep the kettle warm."]],
    ],
  },
  {
    speaker: "basti",
    talks: [
      [
        ["basti", "I named the crane Dolores."],
        ["renae", "Does she answer?"],
        ["basti", "She creaks when I'm wrong. She creaks a lot."],
      ],
      [
        ["renae", "Why didn't you leave with the others?"],
        ["basti", "Somebody might've come back and found the lights off."],
      ],
      [["basti", "I'll hold the lamp. You do the running."]],
    ],
  },
];

/**
 * Lanterns the player can relight, three to an arena. Each tells one small
 * story about who it was lit for.
 * @type {string[][]}
 */
export const LANTERNS = [
  [
    "Lit for the baker, who starts at three. She says the dark is fine. It's the stairs she doesn't trust.",
    "Lit by two sisters who stopped speaking in April. They still take turns with the oil.",
    "Lit for a dog named Kapitan, who knows the way home but likes to be waited for.",
  ],
  [
    "Lit by the night shift. The score of a card game is scratched on the glass. It has been a tie for nine years.",
    "Lit for a letter that hasn't come yet. The postman trims the wick himself.",
    "Lit by Basti's first crew, so nobody has to climb down in the dark.",
  ],
  [
    "Lit for the last dance. The band played until the oil ran out, and then they hummed.",
    "Lit by someone who left no name. Only this: I was here, and it was lovely.",
    "Lit for whoever comes next. That's you.",
  ],
];

/** Closing card after the epilogue. */
export const CLOSING = "Carry the light. Pass it on.";
