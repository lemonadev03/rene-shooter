// "Carry the Sun": the score.
//
// One tune runs through the whole game. Its first four notes climb an octave by
// a fourth, a step and a fourth: car-ry the SUN. The Hush falls through the same
// intervals upside down. Played together the two lines are in harmony, which is
// how the story ends.
//
// Every key here (D major, E dorian, B minor) shares the same seven notes, so
// arenas have their own color while any mood can follow any other, and every
// chime in soundbank.js is in tune with all of them.
//
// Music is written one bar at a time and handed to the audio clock about half a
// second ahead. Moods change on a bar line; layers enter and leave on a beat.

// ----- the tune -----
// Three beats to a bar. Each note is [beat, scale degree, beats held], where
// degree 0 is the home note and -3 is the fifth below it.
const CALL = [
  [0, -3, 1.5],
  [1.5, 0, 0.5],
  [2, 1, 1],
];
const THEME = [
  CALL,
  [
    [0, 4, 2],
    [2, 3, 1],
  ],
  [
    [0, 2, 1.5],
    [1.5, 1, 0.5],
    [2, 0, 1],
  ],
  [[0, 1, 3]],
  CALL,
  [
    [0, 5, 2],
    [2, 4, 1],
  ],
  [
    [0, 2, 1.5],
    [1.5, 3, 0.5],
    [2, 4, 1],
  ],
  [[0, 1, 3]],
  [
    [0, 7, 1.5],
    [1.5, 6, 0.5],
    [2, 5, 1],
  ],
  [
    [0, 4, 2],
    [2, 2, 1],
  ],
  [
    [0, 3, 1.5],
    [1.5, 4, 0.5],
    [2, 5, 1],
  ],
  [[0, 4, 3]],
  CALL,
  [
    [0, 4, 1],
    [1, 7, 2],
  ],
  [
    [0, 5, 1.5],
    [1.5, 4, 0.5],
    [2, 2, 1],
  ],
  [[0, 0, 3]],
];
/** The Hush's version: every step up becomes the same step down. */
const mirror = (bar) =>
  bar.map(([beat, degree, held]) => [beat, -3 - degree, held]);

const IONIAN = [0, 2, 4, 5, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10];

// Chords for the sixteen bars, as [root, bass] scale degrees. `drive` is the
// eight-bar loop for battles; the tune fits over it too.
const D_MAJOR = {
  home: 62,
  scale: IONIAN,
  chords: [
    [0, 0],
    [0, 2],
    [3, 3],
    [4, 4],
    [0, 0],
    [3, 3],
    [5, 5],
    [4, 4],
    [5, 5],
    [2, 2],
    [3, 3],
    [4, 4],
    [0, 2],
    [3, 3],
    [4, 4],
    [0, 0],
  ],
  drive: [5, 3, 0, 4],
};
const E_DORIAN = {
  home: 64,
  scale: DORIAN,
  chords: [
    [0, 0],
    [2, 2],
    [3, 3],
    [4, 4],
    [0, 0],
    [3, 3],
    [2, 2],
    [6, 6],
    [3, 3],
    [0, 2],
    [3, 3],
    [4, 4],
    [0, 0],
    [2, 2],
    [3, 3],
    [0, 0],
  ],
  drive: [0, 3, 0, 6],
};
const B_MINOR = {
  home: 59,
  scale: AEOLIAN,
  chords: [
    [0, 0],
    [5, 5],
    [3, 3],
    [4, 4],
    [0, 0],
    [3, 3],
    [2, 2],
    [6, 6],
    [5, 5],
    [0, 2],
    [3, 3],
    [4, 4],
    [0, 0],
    [5, 5],
    [3, 3],
    [0, 0],
  ],
  drive: [0, 5, 3, 4],
};

// Sunbreak Isle is wood and sunlight, Driftwood Docks is bamboo and rope,
// Aurora Atoll is bronze and glass. `up` lifts the tune by octaves.
const PLACES = [
  {
    ...D_MAJOR,
    walk: 0.62,
    run: 0.6,
    lead: "guitar",
    reply: "flute",
    riff: "bandurria",
    up: 0,
  },
  {
    ...E_DORIAN,
    walk: 0.57,
    run: 0.56,
    lead: "gabbang",
    reply: "guitar",
    riff: "gabbang",
    up: 0,
  },
  {
    ...B_MINOR,
    walk: 0.68,
    run: 0.61,
    lead: "kulintang",
    reply: "flute",
    riff: "kulintang",
    up: 12,
  },
];

const pitch = (key, degree) =>
  key.home + key.scale[((degree % 7) + 7) % 7] + 12 * Math.floor(degree / 7);
/** The step above a root that sounds open: the ninth, or the fourth where the ninth would grate. */
const above = (key, root) =>
  pitch(key, root + 1) - pitch(key, root) > 1 ? 1 : 3;
/** Chord tones stacked upward from the first one at or above `floor`. */
function voicing(key, root, floor, count, color = 0) {
  const steps = color
    ? [0, 2, 4, color === 1 ? above(key, root) : color]
    : [0, 2, 4];
  const notes = [];
  for (let octave = -4; octave < 4; octave++)
    for (const step of steps) {
      const note = pitch(key, root + step + 7 * octave);
      if (note >= floor) notes.push(note);
    }
  return notes.sort((a, b) => a - b).slice(0, count);
}
/** The bass note for a degree, kept inside one low octave. */
function low(key, degree, floor = 38) {
  let note = pitch(key, degree);
  while (note >= floor + 12) note -= 12;
  while (note < floor) note += 12;
  return note;
}

// ----- the players -----
// Volume, place in the room from left to right, how much of the hall is heard,
// and for held sounds the seconds taken to speak and to let go.
const PLAYERS = {
  guitar: { gain: 0.62, pan: -0.31, hall: 0.51 },
  bandurria: { gain: 0.44, pan: 0.51, hall: 0.54 },
  kulintang: { gain: 0.5, pan: 0.41, hall: 0.71 },
  gabbang: { gain: 0.62, pan: -0.44, hall: 0.44 },
  bell: { gain: 0.34, pan: 0.61, hall: 1.0 },
  agung: { gain: 0.6, pan: -0.17, hall: 0.85 },
  piano: { gain: 0.72, pan: 0.1, hall: 0.58 },
  flute: { gain: 0.3, pan: 0.34, hall: 0.85, rise: 0.09, fall: 0.2 },
  bowed: { gain: 0.46, pan: -0.14, hall: 0.58, rise: 0.22, fall: 0.4 },
  ooh: { gain: 0.26, pan: -0.51, hall: 1.0, rise: 0.7, fall: 0.9 },
  ahh: { gain: 0.26, pan: 0.54, hall: 1.0, rise: 0.5, fall: 0.8 },
  dum: { gain: 0.62, pan: 0.0, hall: 0.34 },
  boom: { gain: 0.72, pan: 0.0, hall: 0.44 },
  tek: { gain: 0.26, pan: 0.27, hall: 0.41 },
  brush: { gain: 0.28, pan: -0.27, hall: 0.37 },
  shaker: { gain: 0.3, pan: 0.68, hall: 0.27 },
};
const PITCHED = new Set([
  "guitar",
  "bandurria",
  "kulintang",
  "gabbang",
  "bell",
  "piano",
  "flute",
  "bowed",
  "ooh",
  "ahh",
]);

// ----- the arrangements -----
// Each mood writes one bar into `p`. A note from p.play(player, beat, note,
// force, beats, need) sounds only while the intensity is at least `need`.
// `trim` evens out loudness, by arena where it differs. To measure it again,
// render with scripts/soundtrack.mjs.

/** The tune on one instrument. */
function sing(
  p,
  key,
  bar,
  player,
  force,
  { up = 0, need = 0, ring = 0, tremolo } = {},
) {
  for (const [beat, degree, held] of bar) {
    const note = pitch(key, degree) + up;
    if (!tremolo || held < 1) {
      p.play(
        player,
        beat,
        note,
        force * (beat ? 0.9 : 1),
        held + 0.06 + ring,
        need,
      );
      continue;
    }
    // Rondalla players hold a long note by striking it over and over.
    const strokes = Math.round((held * p.beat) / 0.092);
    for (let i = 0; i < strokes; i++) {
      const arc = 0.6 + 0.4 * Math.sin((Math.PI * (i + 1)) / (strokes + 1));
      p.play(
        player,
        beat + (held * i) / strokes,
        note,
        force * arc * (i % 2 ? 0.8 : 1),
        0.2,
        need,
      );
    }
  }
}
function chord(p, player, notes, force, beats, need = 0, spread = 0, beat = 0) {
  notes.forEach((note, i) =>
    p.play(player, beat + i * spread, note, force, beats - i * spread, need),
  );
}

const MOODS = {
  // One guitar in the dark. Halfway through, the key turns from B minor to
  // D major, the way a kundiman does, and the others quietly join.
  title: {
    bars: 32,
    beat: () => 0.88,
    trim: [1.5],
    write(p, n) {
      const dark = n < 16;
      const key = dark ? B_MINOR : D_MAJOR;
      const i = n % 16;
      const [root, bass] = key.chords[i];
      if (dark) {
        sing(p, key, THEME[i], "guitar", i < 8 ? 0.72 : 0.8, { ring: 1.6 });
        // Only the open low strings keep the line company.
        if (i % 4 === 0 || i % 4 === 3 || i > 7)
          p.play("guitar", i % 4 === 3 ? 1 : 0, low(key, bass), 0.42, 4);
        if (i > 7) {
          const [, b, c] = voicing(key, root, 50, 3);
          p.play("guitar", 1, b, 0.28, 2);
          p.play("guitar", 2, c, 0.25, 1);
          p.play("bowed", 0, low(key, bass), 0.26, 3);
        }
        return;
      }
      sing(p, key, THEME[i], "piano", 0.74, { up: 12 });
      if (i > 7) sing(p, key, THEME[i], "flute", 0.4, { up: 12 });
      const notes = voicing(key, root, 50, 5, 1);
      p.play("guitar", 0, low(key, bass), 0.48, 3);
      [1, 2, 3, 2, 4].forEach((k, j) =>
        p.play("guitar", 0.5 + j * 0.5, notes[k], 0.32, 2.4 - j * 0.4),
      );
      chord(p, "ooh", voicing(key, root, 55, 3), 0.42, 3.1);
      p.play("bowed", 0, low(key, bass), 0.36, 3.1);
      if (i === 15) p.play("bell", 1, 86, 0.4);
    },
  },

  // Room for people to talk: held air, a few piano notes, pieces of the tune.
  scene: {
    bars: 16,
    beat: () => 0.86,
    trim: [2.2, 2.55, 2.4],
    write(p, n, place) {
      const [root, bass] = place.chords[n];
      const notes = voicing(place, root, 52, 4, 1);
      if (n % 2 === 0) {
        chord(p, "ooh", voicing(place, root, 55, 3), 0.4, 6.2);
        p.play("bowed", 0, low(place, bass), 0.42, 6.2);
      } else p.play("bowed", 0, low(place, bass) + 12, 0.24, 3.1);
      p.play("piano", 0, notes[0], 0.42, 3);
      p.play("piano", 1, notes[2], 0.32, 2);
      if (n % 2) p.play("piano", 2, notes[3], 0.28, 1.4);
      if (n % 8 === 0 || n % 8 === 1)
        sing(p, place, THEME[n % 8], place.lead, 0.42, { up: place.up });
      if (n % 8 === 5)
        sing(p, place, THEME[n], "flute", 0.3, { up: 12, need: 0.3 });
      if (n % 4 === 3) p.play("bell", 1.5, notes[3] + 24, 0.3);
    },
  },

  // Walking with a light. The tune is hummed in pieces, then sung through.
  explore: {
    bars: 40,
    beat: (place) => place.walk,
    trim: [1.3, 1.46, 2],
    write(p, n, place, arena) {
      const part = n < 8 ? 0 : n < 24 ? 1 : n < 32 ? 2 : 3;
      const i = [n, n - 8, 8 + (n % 4), n - 24][part];
      const [root, bass] = place.chords[i];
      const notes = voicing(place, root, 55, 5, part === 2 ? 6 : 1);
      const deep = low(place, bass);
      const { lead, reply, up } = place;
      const sung = { up };

      if (part === 0) {
        if (n < 2) sing(p, place, THEME[n], lead, 0.6, sung);
        if (n === 4 || n === 5)
          sing(p, place, THEME[n], reply, 0.42, { up: 12 });
      } else if (part === 1) {
        sing(p, place, THEME[i], lead, 0.78, sung);
        // Someone answers in the long notes.
        if (i % 4 === 3) {
          const line = [4, 5, 4].map((d) => pitch(place, root + d - 7) + 12);
          line.forEach((note, k) =>
            p.play(reply, 1 + k * 0.5, note, 0.36, k === 2 ? 1.2 : 0.55),
          );
        }
      } else if (part === 2) sing(p, place, THEME[i], reply, 0.5, { up: 12 });
      else {
        sing(p, place, THEME[i], lead, 0.8, sung);
        sing(p, place, THEME[i], "bell", 0.36, { up: 12 });
      }

      // The walking figure, which is where each place shows its character.
      if (arena === 0) {
        p.play("guitar", 0, deep, 0.6, 2.8);
        [1, 2, 4, 3, 2].forEach((k, j) =>
          p.play("guitar", 0.5 + j * 0.5, notes[k], j === 2 ? 0.4 : 0.3, 1.1),
        );
      } else if (arena === 1) {
        for (const [beat, k, force] of [
          [0, 0, 0.4],
          [0.75, 2, 0.28],
          [1.5, 1, 0.36],
          [2, 3, 0.26],
          [2.5, 2, 0.3],
        ])
          p.play("gabbang", beat, notes[k], force, 0.7);
        p.play("guitar", 0, deep, 0.66, 1.3);
        p.play("guitar", 1.5, deep + 7, 0.42, 0.7);
        p.play("guitar", 2.5, deep + 12, 0.36, 0.5);
      } else {
        [0, 2, 3, 4].forEach((k, j) =>
          p.play("bell", j * 0.75, notes[k] + 12, 0.44 - j * 0.03, 2),
        );
        p.play("piano", 0, deep, 0.52, 3);
        p.play("piano", 1.5, notes[1], 0.32, 1.5);
      }
      if (part || n > 3) {
        p.play("bowed", 0, deep, 0.4, 3.05);
        chord(p, "ooh", voicing(place, root, 57, 3), 0.34, 3.05);
      }
      if (part === 3)
        chord(p, "ahh", voicing(place, root, 62, 3), 0.3, 3.05, 0.4);
      if (part !== 2) {
        p.play("dum", 0, 60, 0.4, 1, 0.25);
        p.play("brush", 1, 60, 0.4, 1, 0.25);
        p.play("brush", 2, 60, 0.5, 1, 0.25);
        if (n % 2) p.play("dum", 1.5, 60, 0.24, 1, 0.25);
        for (let k = 0; k < 6; k++)
          p.play("shaker", k / 2, 60, k % 2 ? 0.28 : 0.44, 1, 0.45);
      }
      if (n % 8 === 7) p.play("bell", 2.5, notes[4] + 12, 0.32);
    },
  },

  // The four-note call becomes an engine, twelve strokes to the bar, and the
  // tune rides over it once things get serious.
  battle: {
    bars: 28,
    beat: (place) => place.run,
    trim: [0.9, 0.99, 1],
    write(p, n, place, arena) {
      const singing = n >= 4 && n < 20;
      const i = singing ? n - 4 : n % 4;
      const bridge = singing && i >= 8 && i < 12;
      const root = bridge ? place.chords[i][0] : place.drive[n % 4];
      const turn = n % 4 === 3;
      const deep = low(place, root);
      const step = above(place, root);
      const climb = [-3, 0, step, 4, step, 0];
      for (let k = 0; k < 12; k++) {
        const base = pitch(place, root + climb[k % 6]);
        const note = base > 73 ? base - 12 : base;
        p.play(place.riff, k / 4, note, k % 3 ? 0.36 : 0.56, 0.5);
      }
      // Frame drum in four broad pulses.
      for (const [k, stroke, force] of [
        [0, "dum", 0.9],
        [3, "tek", 0.5],
        [5, "tek", 0.36],
        [6, "dum", 0.62],
        [8, "dum", 0.46],
        [9, "tek", 0.56],
        [11, "tek", 0.34],
      ])
        p.play(stroke, k / 4, 60, force, 1, stroke === "tek" ? 0.12 : 0);
      if (turn)
        for (let k = 0; k < 6; k++)
          p.play("tek", 2.25 + k / 8, 60, 0.3 + k * 0.09, 1, 0.3);
      for (let k = 0; k < 12; k++)
        p.play("shaker", k / 4, 60, k % 3 ? 0.36 : 0.66, 1, 0.32);
      if (n % 2 === 0) p.play("boom", 0, 60, 0.8, 1, 0.4);
      if (turn) p.play("boom", 2.25, 60, 0.55, 1, 0.55);
      // Low strings lean across the beat: long, long, short, short, short.
      for (const [k, held] of [
        [0, 3],
        [3, 3],
        [6, 2],
        [8, 2],
        [10, 2],
      ])
        p.play("bowed", k / 4, deep, k ? 0.6 : 0.82, held / 4 - 0.06, 0.2);
      p.play("piano", 0, deep, 0.7, 1.4, 0.2);
      p.play("piano", 1.5, deep + 12, 0.5, 1.2, 0.2);
      chord(p, "ooh", voicing(place, root, 57, 3), 0.42, 3.05, 0.1);
      chord(p, "ahh", voicing(place, root, 64, 3), 0.44, 3.05, 0.7);
      if (singing) {
        sing(p, place, THEME[i], arena === 0 ? "guitar" : place.lead, 0.95, {
          up: 12,
          need: 0.4,
        });
        sing(p, place, THEME[i], "bandurria", 0.62, {
          up: 12,
          need: 0.58,
          tremolo: true,
        });
        sing(p, place, THEME[i], "flute", 0.62, { up: 12, need: 0.76 });
      } else if (n >= 20) {
        // Between verses the Hush's falling line passes underneath.
        sing(p, place, mirror(THEME[n - 20]), "bowed", 0.72, { need: 0.4 });
      }
    },
  },

  // The Hush: the same tune falling, in a rhythm that will not sit still.
  boss: {
    bars: 24,
    beat: () => 0.58,
    trim: [0.85],
    write(p, n) {
      const key = B_MINOR;
      const i = n % 16;
      const root =
        n < 16
          ? key.drive[Math.floor((n % 8) / 2)]
          : [5, 6, 3, 4][Math.floor((n % 8) / 2)];
      const deep = low(key, root, 35);
      const accents = [0, 3, 6, 8, 10];
      const fall = [7, 4, 3, 0, 3];
      accents.forEach((k, j) => {
        const note = low(key, root + fall[j] - 7, 35) + (j < 2 ? 12 : 0);
        p.play("piano", k / 4, note, j ? 0.62 : 0.86, 0.6);
        p.play(
          "bowed",
          k / 4,
          deep,
          j ? 0.6 : 0.85,
          (j < 2 ? 3 : 2) / 4 - 0.06,
        );
        p.play(j === 0 || j === 2 ? "boom" : "dum", k / 4, 60, j ? 0.62 : 0.9);
      });
      for (let k = 0; k < 12; k++) {
        if (!accents.includes(k)) p.play("tek", k / 4, 60, 0.3, 1, 0.3);
        p.play("shaker", k / 4, 60, accents.includes(k) ? 0.6 : 0.34, 1, 0.5);
      }
      if (n % 4 === 0) p.play("agung", 0, 60, 0.7);
      chord(p, "ooh", voicing(key, root, 47, 4), 0.62, 3.05);
      if (n < 16) {
        sing(p, key, mirror(THEME[i]), "bowed", 0.95, { up: 12 });
        sing(p, key, mirror(THEME[i]), "ahh", 0.6, { up: 24, need: 0.6 });
        // Renae's call, answering in the gaps it leaves.
        if (i % 4 === 3 || i % 4 === 1)
          for (const [k, degree] of [-3, 0, 1, 4].entries())
            p.play(
              "bandurria",
              1 + k / 2,
              pitch(key, degree) + 12,
              0.62,
              0.6,
              0.5,
            );
      } else {
        for (let k = 0; k < 12; k++) {
          const open = above(key, root);
          const step = [4, open, 0, -3, 0, open][k % 6];
          p.play(
            "kulintang",
            k / 4,
            pitch(key, root + step - 7) + 12,
            k % 3 ? 0.4 : 0.6,
            0.6,
            0.25,
          );
        }
        chord(p, "ahh", voicing(key, root, 62, 3), 0.55, 3.05, 0.45);
        sing(p, key, THEME[8 + (n % 8)], "bandurria", 0.7, {
          up: 12,
          need: 0.8,
          tremolo: true,
        });
      }
    },
  },

  // The fallen line alone, then a guitar that keeps answering it, then the two
  // of them at once.
  hush: {
    bars: 24,
    again: 8,
    beat: () => 0.92,
    trim: [1.3],
    write(p, n) {
      const stage = n >> 3;
      const i = n % 8;
      if (stage === 0) {
        const key = B_MINOR;
        sing(p, key, mirror(THEME[i]), "bowed", 0.85, { up: 12 });
        p.play("bowed", 0, 35, 0.42, 3.05);
        chord(p, "ooh", i % 4 < 2 ? [54, 59] : [55, 59], 0.42, 3.05);
        if (i % 4 === 3) p.play("piano", 1, 47, 0.46, 2);
        if (i % 2 === 0) p.play("agung", 0, 60, 0.2);
        return;
      }
      if (stage === 1) {
        const answering = i % 4 > 1;
        const key = answering ? D_MAJOR : B_MINOR;
        const root = [0, 5, 0, 4][i % 4];
        if (answering)
          sing(p, key, THEME[(i % 4) - 2 + (i > 3 ? 4 : 0)], "guitar", 0.72, {
            up: 12,
          });
        else sing(p, key, mirror(THEME[i % 4]), "bowed", 0.8, { up: 12 });
        p.play("bowed", 0, low(key, root), 0.4, 3.05);
        chord(p, "ooh", voicing(key, root, 54, 3), 0.44, 3.05);
        p.play("piano", 0, low(key, root) + 12, 0.36, 3);
        return;
      }
      const key = D_MAJOR;
      const bar = i < 4 ? i : i + 8;
      const root = [0, 0, 5, 4, 0, 3, 4, 0][i];
      sing(p, key, THEME[bar], "piano", 0.8, { up: 12 });
      sing(p, key, THEME[bar], "flute", 0.44, { up: 12 });
      if (i < 4) sing(p, key, mirror(THEME[bar]), "bowed", 0.86);
      // Its last phrase finds the way home.
      else p.play("bowed", 0, low(key, root), 0.72, 3.05);
      chord(p, "ooh", voicing(key, root, 55, 3), 0.44, 3.05);
      chord(p, "ahh", voicing(key, root, 62, 3), 0.34, 3.05);
      const notes = voicing(key, root, 50, 5, 1);
      [0, 2, 3, 4].forEach((k, j) =>
        p.play("guitar", j * 0.75, notes[k], 0.34, 2),
      );
      if (i === 7) p.play("bell", 1, 86, 0.4);
    },
  },

  // Everybody plays.
  dawn: {
    bars: 36,
    again: 4,
    beat: () => 0.7,
    trim: [0.78],
    write(p, n) {
      const key = D_MAJOR;
      const rising = n < 4;
      const i = (n + 12) % 16;
      const high = n >= 20;
      const [root, bass] = rising
        ? [
            [0, 0],
            [3, 0],
            [5, 0],
            [4, 0],
          ][n]
        : key.chords[i];
      const deep = low(key, bass);
      const swell = rising ? 0.45 + n * 0.14 : 1;
      const notes = voicing(key, root, 57, 6, 1);
      // Two guitars rolling like light on water.
      p.play("guitar", 0, deep, 0.66 * swell, 2.8);
      for (let k = 1; k < 12; k++)
        p.play(
          "guitar",
          k / 4,
          notes[[0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 3][k]],
          (k % 3 ? 0.26 : 0.38) * swell,
          0.9,
        );
      p.play("bowed", 0, deep, 0.72 * swell, 3.05);
      p.play("bowed", 0, deep + (bass === 2 ? 8 : 7), 0.36 * swell, 3.05);
      chord(p, "ahh", voicing(key, root, 62, 4), 0.56 * swell, 3.05);
      chord(p, "ooh", voicing(key, root, 52, 3), 0.42 * swell, 3.05);
      if (n % 8 === 4) p.play("agung", 0, 60, 0.75);
      if (rising) {
        if (n === 0) sing(p, key, CALL, "piano", 0.6, { up: 12 });
        if (n === 1) sing(p, key, THEME[1], "piano", 0.6, { up: 12 });
        if (n > 1) p.play("bell", 0, notes[4] + 12, 0.4);
        if (n === 3)
          for (let k = 0; k < 8; k++)
            p.play("dum", 1 + k / 4, 60, 0.2 + k * 0.07);
        return;
      }
      sing(p, key, THEME[i], "piano", 0.95, { up: 12 });
      sing(p, key, THEME[i], "flute", 0.7, { up: 12 });
      sing(p, key, THEME[i], "bandurria", high ? 0.82 : 0.5, {
        up: 12,
        tremolo: true,
      });
      sing(p, key, THEME[i], "ahh", 0.5, { up: 12 });
      if (high) {
        sing(p, key, THEME[i], "bell", 0.5, { up: 24 });
        // The Hush's line, in the open now, holding the tune up from below.
        if (i % 4 < 2) sing(p, key, mirror(THEME[i % 4]), "bowed", 0.7);
      }
      p.play("piano", 0, deep, 0.62, 3);
      chord(p, "piano", voicing(key, root, 54, 3), 0.42, 1.8, 0, 0.02, 1);
      p.play("dum", 0, 60, 0.74);
      p.play("tek", 1, 60, 0.4);
      p.play("dum", 1.5, 60, 0.36);
      p.play("tek", 2, 60, 0.46);
      p.play("tek", 2.5, 60, 0.3);
      if (n % 4 === 0) p.play("boom", 0, 60, 0.7);
      for (let k = 0; k < 6; k++)
        p.play("shaker", k / 2, 60, k % 2 ? 0.34 : 0.56);
      if (i % 4 === 3)
        [86, 88, 93].forEach((note, k) =>
          p.play("bell", 1.5 + k * 0.5, note, 0.4),
        );
    },
  },
};
export const MOOD_NAMES = Object.keys(MOODS);

const LEVEL = 0.8;

/**
 * @param {BaseAudioContext} a
 * @param {AudioNode} out Where the music goes.
 * @param {{ zones: Map<string, { note: number, loop: boolean, buffer: AudioBuffer }[]>, hall: AudioNode }} bank
 *   Sampled instruments, and the input of the shared reverb.
 */
export function createScore(a, out, bank) {
  const bus = a.createGain();
  const hall = a.createGain();
  bus.gain.value = hall.gain.value = 0;
  // A little air on top, as if the hall had its doors open to the sky.
  const sky = a.createBiquadFilter();
  sky.type = "highshelf";
  sky.frequency.value = 4200;
  sky.gain.value = 4;
  bus.connect(sky).connect(out);
  hall.connect(bank.hall);
  // One fixed strip per player: its seat in the room and its share of the hall.
  const strips = new Map();
  for (const [name, { gain, pan, hall: share }] of Object.entries(PLAYERS)) {
    const input = a.createGain();
    input.gain.value = gain;
    const seat = a.createStereoPanner();
    seat.pan.value = pan;
    const send = a.createGain();
    send.gain.value = share;
    input.connect(seat).connect(bus);
    seat.connect(send).connect(hall);
    strips.set(name, input);
  }

  let arena = 0,
    mood = "title",
    intensity = 0.5,
    playing = false;
  // The section now sounding, and the next beat to write.
  let section = null,
    time = 0,
    beatIndex = 0,
    bar = 0,
    page = [];
  const places = {}; // bar to return to, by mood
  const sounding = new Set();
  let notes = 0;

  // Small, repeatable unevenness: no two hands land exactly together.
  let seed = 9173;
  const sway = () => {
    seed = Math.imul(seed, 48271) & 0x7fffffff;
    return seed / 0x40000000 - 1;
  };

  function strike(player, when, note, force, seconds) {
    const list = bank.zones.get(player);
    if (!list) return;
    let zone = list[0];
    for (const other of list)
      if (Math.abs(other.note - note) < Math.abs(zone.note - note))
        zone = other;
    const { rise = 0, fall = 0.14 } = PLAYERS[player];
    const src = a.createBufferSource();
    src.buffer = zone.buffer;
    src.loop = zone.loop;
    if (PITCHED.has(player))
      src.playbackRate.value = 2 ** ((note - zone.note) / 12);
    else src.playbackRate.value = 1 + 0.018 * sway();
    const gain = a.createGain();
    const loud = Math.max(0.02, force * (1 + 0.07 * sway())) ** 1.35;
    let end = when + zone.buffer.duration / src.playbackRate.value;
    if (zone.loop) {
      // Short notes speak faster than long ones.
      const attack = Math.min(rise, seconds * 0.35);
      end = when + seconds + fall * Math.min(1, 0.35 + seconds / 2);
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(loud, when + attack);
      gain.gain.setValueAtTime(loud, when + Math.max(attack, seconds));
      gain.gain.linearRampToValueAtTime(0, end);
    } else {
      gain.gain.value = loud;
      if (seconds && when + seconds + fall * 5 < end) {
        gain.gain.setValueAtTime(loud, when + seconds);
        gain.gain.setTargetAtTime(0, when + seconds, fall);
        end = when + seconds + fall * 5;
      }
    }
    // Played softly, everything is also darker.
    if (force < 0.6 && !zone.loop && PITCHED.has(player)) {
      const tone = a.createBiquadFilter();
      tone.type = "lowpass";
      tone.Q.value = 0.4;
      tone.frequency.value =
        (player === "bell" ? 5000 : 1700) + 12000 * force * force;
      src.connect(tone).connect(gain);
    } else src.connect(gain);
    let strip = section.strips.get(player);
    if (!strip) {
      strip = a.createGain();
      const { trim } = MOODS[section.mood];
      strip.gain.value = trim[section.arena] ?? trim[0];
      strip.connect(strips.get(player));
      section.strips.set(player, strip);
    }
    gain.connect(strip);
    src.start(when, zone.loop ? (sway() + 1) * 0.5 * zone.buffer.duration : 0);
    src.stop(end + 0.02);
    sounding.add(src);
    notes++;
    src.onended = () => {
      sounding.delete(src);
      gain.disconnect();
    };
  }

  // Let the old section's held notes fade under the first bar of the new one.
  function retire(old, when, seconds) {
    for (const strip of old.strips.values()) {
      strip.gain.setValueAtTime(strip.gain.value, when);
      strip.gain.linearRampToValueAtTime(0, when + seconds);
      if (!(a instanceof OfflineAudioContext))
        setTimeout(
          () => strip.disconnect(),
          (when - a.currentTime + seconds + 0.5) * 1000,
        );
    }
  }

  function openSection() {
    const place = mood + arena;
    if (section) {
      places[section.place] = bar;
      retire(section, time, 1.8);
    }
    section = { mood, arena, place, strips: new Map() };
    // Battle and exploring pick up at the next phrase; stories start over.
    const resumes = mood === "battle" || mood === "explore" || mood === "boss";
    bar = resumes
      ? (Math.ceil((places[place] || 0) / 4) * 4) % MOODS[mood].bars
      : 0;
  }

  function writeBar() {
    const { write, bars, again = 0, beat } = MOODS[mood];
    if (bar >= bars) bar = again;
    const place = PLACES[arena];
    page = [];
    section.beat = beat(place);
    write(
      {
        beat: section.beat,
        play: (player, at, note, force, beats = 0, need = 0) =>
          page.push({ player, at, note, force, beats, need }),
      },
      bar,
      place,
      arena,
    );
    bar++;
  }

  /** Write every beat that starts before `until`, in context time. */
  function tick(until) {
    if (!playing) return;
    if (time < a.currentTime) time = a.currentTime + 0.05; // a stall: carry on from here
    while (time < until) {
      if (beatIndex === 0) {
        if (!section || section.mood !== mood || section.arena !== arena)
          openSection();
        writeBar();
      }
      const length = section.beat;
      for (const { player, at, note, force, beats, need } of page) {
        if (at < beatIndex || at >= beatIndex + 1 || intensity < need) continue;
        // A new layer arrives gently rather than all at once.
        const ease = need ? Math.min(1, 0.55 + (intensity - need) * 3) : 1;
        strike(
          player,
          Math.max(
            a.currentTime,
            time + (at - beatIndex) * length + 0.005 + 0.005 * sway(),
          ),
          note,
          force * ease,
          beats * length,
        );
      }
      time += length;
      beatIndex = (beatIndex + 1) % 3;
    }
  }

  function fade(value, seconds) {
    const now = a.currentTime;
    for (const { gain } of [bus, hall]) {
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(value, now, seconds);
    }
  }
  function start() {
    if (playing) return;
    playing = true;
    time = a.currentTime + 0.06;
    fade(LEVEL, 0.05);
  }
  /** Fade out. Unless rewound, the music resumes from the bar it stopped in. */
  function stop(rewind = false) {
    if (playing) {
      playing = false;
      const now = a.currentTime;
      fade(0, 0.06);
      for (const src of sounding) src.stop(now + 0.4);
      if (section && beatIndex) bar = Math.max(0, bar - 1);
      beatIndex = 0;
    }
    if (rewind) {
      section = null;
      bar = 0;
      for (const key of Object.keys(places)) delete places[key];
    }
  }
  // Step back for a warning or a power, then return.
  function duck() {
    const now = a.currentTime;
    if (!playing) return;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setTargetAtTime(LEVEL * 0.55, now, 0.03);
    bus.gain.setTargetAtTime(LEVEL, now + 0.35, 0.28);
  }
  return {
    start,
    stop,
    tick,
    duck,
    /** @param {string} next @param {number} amount 0 to 1 @param {number} where Arena index. */
    set(next, amount, where) {
      if (MOODS[next]) mood = next;
      intensity = Math.min(1, Math.max(0, amount));
      arena = where;
    },
    debug: () => ({
      active: playing,
      mood: section?.mood ?? mood,
      next: mood,
      arena,
      intensity: playing ? intensity : 0,
      bar,
      notes,
      sounding: sounding.size,
    }),
  };
}
