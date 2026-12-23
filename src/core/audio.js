// ===== audio: the score, voices, recorded clips and built sounds in one mixer =====
// Call sites still use beep()/noiseHit() with their original parameters; the
// classifiers at the bottom map those parameter patterns (one per gameplay
// event, see the table there) to the sounds below. Two kinds of sound fill
// `buffers`: recorded clips fetched from assets/audio, and sounds built from
// arithmetic by soundWorker.js. Until one has arrived, a plain synth note plays
// instead, through the same buses.
import { createScore } from "./score.js";
import { state, player, enemies, waveState } from "./state.js";
import { on } from "./events.js";

let AC = null;
let master = null;
let muted = false;
let volume = 1;
/** Volume of everything, 0 to 1. */
export function setMasterVolume(value) {
  volume = value;
  muted = value <= 0;
  if (master) master.gain.setTargetAtTime(0.9 * volume, AC.currentTime, 0.012);
}
let sfxBus = null;
let ambBus = null;
let hall = null;

// name -> { files (recorded) or built (from soundbank.js), vol, cap,
//           pitch [min,max] rate multiplier, bus, lp Hz,
//           slice seconds played from a random offset, ramp rate end,
//           dist: attenuate by nearest-enemy distance, duck: dip ambience }
const SOUNDS = {
  farBell: {
    built: ["far-bell-1", "far-bell-2", "far-bell-3"],
    vol: 0.34,
    cap: 1,
    bus: "amb",
  },
  stepDry: {
    files: ["step-dry-1", "step-dry-2", "step-dry-3"],
    vol: 0.3,
    cap: 2,
    pitch: [0.94, 1.06],
  },
  stepCloud: {
    built: ["cloud-step-1", "cloud-step-2", "cloud-step-3"],
    vol: 0.6,
    cap: 2,
    pitch: [0.92, 1.08],
  },
  land: {
    files: ["jump-land", "jump-land-2"],
    vol: 0.42,
    cap: 2,
    pitch: [0.95, 1.05],
  },
  puff: {
    built: ["puff-1", "puff-2", "puff-3"],
    vol: 0.5,
    cap: 4,
    pitch: [0.9, 1.12],
  },
  gust: { built: ["gust"], vol: 0.55, cap: 4, pitch: [0.9, 1.12] },
  billow: {
    built: ["billow"],
    vol: 0.8,
    cap: 2,
    pitch: [0.92, 1.06],
    duck: true,
  },
  sigh: { built: ["sigh"], vol: 0.5, cap: 3, pitch: [0.92, 1.1] },
  weld: {
    files: ["weld"],
    vol: 0.5,
    cap: 3,
    pitch: [0.95, 1.1],
    slice: 0.35,
    duck: true,
  },
  sizzle: {
    files: ["sizzle"],
    vol: 0.22,
    cap: 2,
    pitch: [0.95, 1.1],
    slice: 0.3,
  },
  charge: {
    files: ["charge"],
    vol: 0.2,
    cap: 1,
    pitch: [1, 1],
    slice: 0.45,
    ramp: 1.6,
  },
  murmur: {
    built: ["murmur-1", "murmur-2", "murmur-3"],
    vol: 0.5,
    cap: 3,
    pitch: [0.9, 1.12],
    dist: true,
  },
  growl: {
    files: ["growl"],
    vol: 0.5,
    cap: 2,
    pitch: [0.5, 0.62],
    lp: 900,
    dist: true,
  },
  slam: {
    files: ["slam"],
    vol: 0.6,
    cap: 2,
    pitch: [0.55, 0.7],
    lp: 1200,
    dist: true,
    duck: true,
  },
  click: { files: ["click"], vol: 0.3, cap: 4, pitch: [0.95, 1.1] },
  switchClick: {
    files: ["switch"],
    vol: 0.32,
    cap: 2,
    pitch: [0.95, 1.05],
  },
};
const GLOBAL_CAP = 24;
const buffers = new Map(); // clip or built sound name -> AudioBuffer
const voices = new Map(); // sound name -> active count
// Hold the JS source through its ended callback even during a GC.
const activeVoices = new Set();
let loadStarted = false;
let ambienceOn = false;
let lastDuck = 0;

// Leave room for a boss warning or power cue in a crowd. These counters
// include the synth fallback so saturated recordings cannot spawn unlimited
// replacement oscillators. The ambient, ray and score loops have fixed sizes.
const EFFECT_CAP = GLOBAL_CAP - 4;
function countVoice(src, name) {
  voices.set(name, (voices.get(name) || 0) + 1);
  activeVoices.add(src);
  src.onended = () => {
    voices.set(name, voices.get(name) - 1);
    activeVoices.delete(src);
  };
}

let score;
let musicEnabled = true;
let lastPattern = -1,
  lastPhase = 0;
const calls = ["breaker", "jets", "geyser", "smash"];
const foreground = new Set([
  ...calls,
  "phase",
  "sunrise",
  "sunfall",
  "nova",
  "stasis",
  "surge",
  "dawn",
]);
const cues = new Map(); // name -> { count, last }
// Transpositions, in semitones, that keep a cue inside the score's key.
const COMBO_STEPS = [0, 0, 5, 5, 7, 7, 12];
const GATE_STEPS = [0, 2, 5, 7, 10, 12];
// Variation for sounds of our own, apart from the game's random stream.
let dice = 48271;
const chance = () => (dice = Math.imul(dice, 48271) & 0x7fffffff) / 0x7fffffff;

let musicVolume = 1;
let musicOut = null;
let musicHall = null;
/** Volume of the score and its share of the room, 0 to 1. */
export function setMusicVolume(value) {
  musicVolume = value;
  musicEnabled = value > 0;
  for (const bus of [musicOut, musicHall])
    bus?.gain.setTargetAtTime(value, AC.currentTime, 0.03);
  conduct();
}
export function playCue(name, gateIndex = 0) {
  if (name === "win" || name === "loss") won = name === "win";
  if (name === "menu" && AC?.state === "suspended" && !muted) {
    AC.resume()
      .then(() => {
        if (AC.state === "running") playCue("menu");
      })
      .catch(() => {});
    return false;
  }
  if (!AC || AC.state !== "running" || muted || activeVoices.size >= GLOBAL_CAP)
    return false;
  const buffer = buffers.get("cue-" + name);
  if (!buffer) return false;
  let cue = cues.get(name);
  if (!cue) cues.set(name, (cue = { count: 0, last: -Infinity }));
  const now = AC.currentTime;
  if (now - cue.last < 0.084) return false;
  const src = AC.createBufferSource();
  src.buffer = buffer;
  let steps = 0;
  if (name === "gate") steps = GATE_STEPS[gateIndex % 6];
  if (name === "freed")
    steps = COMBO_STEPS[Math.min(6, Math.max(0, state.combo - 1))];
  if (name === "double" && player.jumps === 3) steps = 5;
  if (name === "jump" || name === "dash" || name === "hit")
    steps = chance() - 0.5;
  src.playbackRate.value = 2 ** (steps / 12);
  src.connect(sfxBus);
  if (foreground.has(name)) score?.duck();
  countVoice(src, name);
  src.start();
  cue.count++;
  cue.last = now;
  return true;
}

// ----- which music, and when -----
let asked = null;
let won = false;
let heat = 0.4;
// Asking for a mood holds until play moves on, so a forgotten call can never
// leave the wrong music running.
const moment = () => `${state.mode} ${state.game} ${state.wave}`;

/**
 * Tell the score what is happening. It crossfades; calling it every frame is fine.
 * A call holds until the mode or the wave changes. After that, and whenever
 * nobody has called, the music follows the action by itself.
 * @param {"title" | "scene" | "explore" | "battle" | "boss" | "hush" | "dawn"} mood
 * @param {number} [intensity] 0 to 1.
 */
export function setMood(mood, intensity = 0.5) {
  asked = { mood, intensity, during: moment() };
}
function musicNow() {
  if (asked?.during === moment()) return asked;
  asked = null;
  if (state.mode === "title") return { mood: "title", intensity: 0.5 };
  if (state.mode === "end")
    return won
      ? { mood: "dawn", intensity: 1 }
      : { mood: "scene", intensity: 0.2 };
  if (state.mode !== "play") return { mood: "scene", intensity: 0.5 };
  if (state.game === "rush")
    return { mood: "battle", intensity: player.onGround ? 0.5 : 0.72 };
  let alive = 0;
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.boss)
      return {
        mood: "boss",
        intensity: [0.3, 0.35, 0.65, 1][e.phaseIndex || 0],
      };
    alive++;
  }
  if (!alive && !waveState.pending) return { mood: "explore", intensity: 0.5 };
  const wave = Math.min(5, state.wave);
  return {
    mood: "battle",
    intensity: Math.min(
      1,
      0.18 + 0.04 * wave + 0.08 * alive + (state.overdrive > 0 ? 0.2 : 0),
    ),
  };
}
// The score writes itself about half a second ahead of the audio clock. This
// runs on its own slow timer, so the title has music while no frames are drawn
// and a dropped frame never drops a beat.
const LOOKAHEAD = 0.6;
function conduct() {
  if (!score) return;
  if (
    !musicEnabled ||
    state.mode === "pause" ||
    document.hidden ||
    AC.state !== "running"
  ) {
    score.stop();
    return;
  }
  const { mood, intensity } = musicNow();
  heat += (intensity - heat) * 0.2;
  score.set(mood, asked ? intensity : heat, state.arena);
  score.start();
  score.tick(AC.currentTime + LOOKAHEAD);
}

export function updateAudio(dt) {
  if (!AC) return;
  const ending = state.mode === "end" || state.mode === "title";
  if (ending || state.mode === "upgrade") {
    lastPattern = -1;
    lastPhase = 0;
  }
  if (!dt || ending || state.mode === "pause" || document.hidden) {
    if (!dt) conduct();
    return;
  }
  if (AC.state !== "running") return;
  let boss;
  for (const e of enemies)
    if (e.boss && !e.dead) {
      boss = e;
      break;
    }
  const phase = boss?.phaseIndex || 0;
  const pattern = boss?.state === "windup" ? boss.pattern : -1;
  if (phase > lastPhase) playCue("phase");
  if (pattern >= 0 && pattern !== lastPattern) playCue(calls[pattern]);
  lastPattern = pattern;
  lastPhase = phase;
}

// ----- voices -----
// How often each speaker may start a syllable (s), how loud, and how far their
// pitch wanders in semitones. Dialogue types faster than anyone talks, so most
// calls are let go by.
const SPEECH = {
  renae: { gap: 0.115, vol: 0.62, lilt: 2.2 },
  ember: { gap: 0.1, vol: 0.52, lilt: 3.2 },
  sinag: { gap: 0.15, vol: 0.72, lilt: 1.6 },
  basti: { gap: 0.125, vol: 0.62, lilt: 1.9 },
  hush: { gap: 0.36, vol: 0.62, lilt: 0.9 },
};
const speech = { who: "", last: -Infinity, count: 0, vowel: 0, rest: 0 };

/**
 * Decide whether `speaker` starts a syllable at `now`, and which one.
 * @returns {{ clip: string, rate: number, gain: number } | null}
 */
export function nextSyllable(speaker, now) {
  const voice = SPEECH[speaker];
  if (!voice) return null;
  const since = now - speech.last;
  if (speech.who !== speaker || since > 0.5 || since < 0) {
    speech.who = speaker;
    speech.count = 0;
    speech.rest = 0;
  } else if (since < voice.gap * (1 + speech.rest)) return null;
  speech.last = now;
  // Never the same vowel twice running.
  speech.vowel = (speech.vowel + 1 + Math.floor(chance() * 5)) % 6;
  const beat = speech.count++;
  // A phrase starts high and settles, with a lift every few syllables. Some
  // syllables lean longer, so the line has words in it instead of ticks.
  speech.rest = beat % 4 === 3 ? 0.9 : chance() * 0.35;
  const fall = Math.max(-1, 0.6 - 0.16 * beat);
  const accent = beat % 4 === 0 ? 0.35 : beat % 2 ? -0.2 : 0;
  const steps = voice.lilt * (fall + accent + 0.45 * (chance() - 0.5));
  return {
    clip: `voice-${speaker}-${speech.vowel}`,
    rate: 2 ** (steps / 12),
    gain: voice.vol * (beat % 4 === 0 ? 1 : 0.78),
  };
}
/**
 * One soft syllable of a speaker's voice, called as dialogue types on.
 * Calling it for every letter is fine: it keeps its own rhythm.
 * @param {"renae" | "ember" | "sinag" | "basti" | "hush"} speaker
 */
export function speak(speaker) {
  if (!AC || AC.state !== "running" || muted) return;
  if (activeVoices.size >= EFFECT_CAP) return;
  const said = nextSyllable(speaker, AC.currentTime);
  const buffer = said && buffers.get(said.clip);
  if (!buffer) return;
  const src = AC.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = said.rate;
  const gain = AC.createGain();
  gain.gain.value = said.gain;
  src.connect(gain).connect(sfxBus);
  if (speaker === "hush") gain.connect(hall);
  countVoice(src, "voice");
  src.start();
}

function createContext() {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  return AC;
}
/** The mixing desk. Also used to render the soundtrack offline. */
export function buildMixer(a) {
  const out = a.createGain();
  out.gain.value = 0.9;
  const limiter = a.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.25;
  out.connect(limiter);
  limiter.connect(a.destination);
  const effects = a.createGain();
  effects.connect(out);
  const air = a.createGain();
  air.gain.value = 0;
  air.connect(out);
  // Everything shares one room; its echo arrives with the built sounds.
  const room = a.createConvolver();
  room.connect(out);
  const send = a.createGain();
  send.gain.value = 0.16;
  effects.connect(send).connect(room);
  return { master: out, sfxBus: effects, ambBus: air, hall: room };
}
function ensureGraph() {
  const a = createContext();
  if (!master) {
    ({ master, sfxBus, ambBus, hall } = buildMixer(a));
    master.gain.value = 0.9 * volume;
  }
  return a;
}
function ac() {
  ensureGraph();
  if (AC.state === "suspended") AC.resume();
  ensureLoaded();
  startAmbience();
  return AC;
}

// Creating the context takes about 600 ms on first use. Do it while loading; it stays
// suspended under autoplay rules until ac() resumes it on the Play click. Recorded
// clips load on idle (or on the Play click, whichever comes first) so startup and
// the Play-enabled time do not wait for them; synth sounds cover the gap.
let initialized = false;
function initAudio() {
  try {
    const a = ensureGraph();
    const g = a.createGain();
    for (const type of ["square", "sawtooth"]) {
      const o = a.createOscillator();
      o.type = type;
      o.connect(g);
      o.start(0);
      o.stop(0);
      o.disconnect();
    }
    g.disconnect();
    if (!initialized) {
      initialized = true;
      // Decode work must not compete with the rendering warm-up that gates
      // the Play button, so idle loading waits until Play is enabled (the
      // Play click itself loads immediately through ac()).
      const loadWhenPlayEnabled = (triesLeft) => {
        const button = document.getElementById("playBtn");
        if ((button && !button.disabled) || triesLeft <= 0) {
          if ("requestIdleCallback" in window)
            requestIdleCallback(() => ensureLoaded(), { timeout: 5000 });
          else ensureLoaded();
        } else setTimeout(() => loadWhenPlayEnabled(triesLeft - 1), 250);
      };
      loadWhenPlayEnabled(240);
      // Browsers keep sound off until the first touch or key. The title theme
      // starts there, without waiting for Play.
      const wake = () => {
        for (const type of ["pointerup", "keydown"])
          removeEventListener(type, wake, true);
        if (AC.state === "suspended")
          AC.resume()
            .then(startAmbience)
            .catch(() => {});
      };
      for (const type of ["pointerup", "keydown"])
        addEventListener(type, wake, true);
      document.addEventListener("visibilitychange", () => {
        conduct();
        if (!ambBus || !ambienceOn) return;
        ambBus.gain.linearRampToValueAtTime(
          document.hidden ? 0 : AMB_LEVEL,
          AC.currentTime + 0.4,
        );
      });
      on("jump", ({ double }) => playCue(double ? "double" : "jump"));
      on("shot", ({ weapon }) => {
        if (weapon === 2) playCue("burst");
      });
      on("kill", () => playCue("freed"));
      on("land", ({ speed }) => {
        if (speed > 2)
          playSound("land", { vol: Math.min(1, 0.35 + speed / 14) });
      });
    }
  } catch (e) {}
}

const EXT = (() => {
  try {
    const probe = document.createElement("audio");
    return probe.canPlayType('audio/ogg; codecs="opus"') ? "ogg" : "m4a";
  } catch (e) {
    return "m4a";
  }
})();
async function fetchBuffer(file) {
  const url = new URL(`../../assets/audio/${file}.${EXT}`, import.meta.url);
  // Same retry shape as the asset loaders: three attempts, 300 ms then 1 s.
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${file}`);
      return await AC.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      if (attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt ? 1000 : 300));
    }
  }
}
function ensureLoaded() {
  if (loadStarted || !AC) return;
  loadStarted = true;
  const files = Object.values(SOUNDS).flatMap((s) => s.files || []);
  for (const file of new Set([...files, WIND_CLIP])) {
    fetchBuffer(file)
      .then((buffer) => {
        buffers.set(file, buffer);
        startAmbience();
      })
      .catch(() => {}); // synth fallback stays in place for this clip
  }
  buildBank();
}

const zones = new Map();
/** File one piece of the bank from soundbank.js. */
export function receive(a, piece, clips, instruments) {
  const { kind, name, note, loop, rate, channels } = piece;
  const buffer = a.createBuffer(channels.length, channels[0].length, rate);
  channels.forEach((data, i) => buffer.copyToChannel(data, i));
  if (kind === "clip") clips.set(name, buffer);
  if (kind === "zone") {
    if (!instruments.has(name)) instruments.set(name, []);
    instruments.get(name).push({ note, loop, buffer });
  }
  return buffer;
}
function filePiece(piece) {
  if (piece.kind === "done") return;
  const buffer = receive(AC, piece, buffers, zones);
  if (piece.name === "cloud-wind") startAmbience();
  // The room comes last of what the title needs, so the music can begin.
  if (piece.kind === "room") {
    hall.buffer = buffer;
    musicOut = AC.createGain();
    musicHall = AC.createGain();
    musicOut.gain.value = musicHall.gain.value = musicVolume;
    musicOut.connect(master);
    musicHall.connect(hall);
    score = createScore(AC, musicOut, { zones, hall: musicHall });
    setInterval(conduct, 120);
    conduct();
  }
}
function buildBank() {
  // Browsers without module workers build the bank here, a piece at a time.
  const buildHere = async () => {
    const { buildSounds } = await import("./soundbank.js");
    for (const piece of buildSounds(AC.sampleRate)) {
      filePiece(piece);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  };
  try {
    const worker = new Worker(new URL("./soundWorker.js", import.meta.url), {
      type: "module",
    });
    let heard = false;
    worker.onmessage = ({ data }) => {
      heard = true;
      filePiece(data);
      if (data.kind === "done") worker.terminate();
    };
    worker.onerror = (event) => {
      event.preventDefault();
      worker.terminate();
      if (!heard) buildHere().catch(() => {});
    };
    worker.postMessage(AC.sampleRate);
  } catch (e) {
    buildHere().catch(() => {});
  }
}

const AMB_LEVEL = 0.55;
const WIND_CLIP = "amb-wind";
// Wind over the clouds: a slow built layer, with real wind in grass on the isle.
const WIND_LAYERS = [
  ["cloud-wind", 0.62],
  [WIND_CLIP, 0.16],
];
function startAmbience() {
  if (ambienceOn || !AC || AC.state !== "running") return;
  if (WIND_LAYERS.some(([name]) => !buffers.has(name))) return;
  ambienceOn = true;
  for (const [name, vol] of WIND_LAYERS) {
    const src = AC.createBufferSource();
    src.buffer = buffers.get(name);
    src.loop = true;
    const g = AC.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(ambBus);
    src.start(0, Math.random() * 4);
  }
  ambBus.gain.linearRampToValueAtTime(AMB_LEVEL, AC.currentTime + 2);
  // Now and then, a bell from an isle too far away to see.
  const farBell = () => {
    setTimeout(
      () => {
        if (!document.hidden && state.mode !== "pause") playSound("farBell");
        farBell();
      },
      14000 + Math.random() * 20000,
    );
  };
  farBell();
}
function duckAmbience() {
  if (!ambienceOn || !ambBus) return;
  const now = performance.now();
  if (now - lastDuck < 250) return;
  lastDuck = now;
  const t = AC.currentTime;
  ambBus.gain.cancelScheduledValues(t);
  ambBus.gain.setValueAtTime(ambBus.gain.value, t);
  ambBus.gain.linearRampToValueAtTime(AMB_LEVEL * 0.55, t + 0.08);
  ambBus.gain.linearRampToValueAtTime(AMB_LEVEL, t + 0.7);
}

function distGain() {
  let best = Infinity;
  for (const e of enemies) {
    if (e.dead || !e.pos) continue;
    const d = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
    if (d < best) best = d;
  }
  return best === Infinity ? 0.6 : Math.min(1, Math.max(0.12, 7 / (7 + best)));
}

// Plays one sound from the table; returns false when nothing played (not loaded
// yet, or the voice cap is hit) so callers can fall back to the synth.
function playSound(name, opts = {}) {
  try {
    const def = SOUNDS[name];
    if (!def || !AC || AC.state !== "running") return false;
    if ((voices.get(name) || 0) >= def.cap || activeVoices.size >= EFFECT_CAP)
      return false;
    const names = def.files || def.built;
    const index = Math.floor(Math.random() * names.length);
    let buffer;
    for (let i = 0; i < names.length && !buffer; i++)
      buffer = buffers.get(names[(index + i) % names.length]);
    if (!buffer) return false;
    const src = AC.createBufferSource();
    src.buffer = buffer;
    const [lo, hi] = def.pitch || [1, 1];
    const rate = (lo + Math.random() * (hi - lo)) * (opts.pitch || 1);
    src.playbackRate.setValueAtTime(rate, AC.currentTime);
    if (def.ramp)
      src.playbackRate.exponentialRampToValueAtTime(
        rate * def.ramp,
        AC.currentTime + (def.slice || buffer.duration),
      );
    const g = AC.createGain();
    let vol = def.vol * (0.9 + Math.random() * 0.2) * (opts.vol ?? 1);
    if (def.dist && !opts.noDist) vol *= distGain();
    g.gain.value = Math.min(1, vol);
    let head = src;
    if (def.lp) {
      const f = AC.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = def.lp;
      src.connect(f);
      head = f;
    }
    head.connect(g);
    g.connect(def.bus === "amb" ? ambBus : sfxBus);
    countVoice(src, name);
    if (def.slice && buffer.duration > def.slice + 0.05)
      src.start(
        0,
        Math.random() * (buffer.duration - def.slice),
        def.slice + 0.05,
      );
    else src.start();
    if (def.duck) duckAmbience();
    return true;
  } catch (e) {
    return false;
  }
}

/** @param {boolean} inClouds */
function stepSound(inClouds) {
  playSound(inClouds ? "stepCloud" : "stepDry");
}

// ---- original synth, now through the sfx bus (fallback + musical UI) ----
function synthBeep(f, d, type = "square", vol = 0.06, slide = 0) {
  if (activeVoices.size >= EFFECT_CAP) return;
  try {
    const a = ac(),
      o = a.createOscillator(),
      g = a.createGain();
    o.type = type === "square" ? "triangle" : type;
    o.frequency.value = f;
    if (slide)
      o.frequency.exponentialRampToValueAtTime(
        Math.max(30, f + slide),
        a.currentTime + d,
      );
    g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + d);
    o.connect(g);
    g.connect(sfxBus);
    countVoice(o, "synth");
    o.start();
    o.stop(a.currentTime + d);
  } catch (e) {}
}
let noiseBuffer;
function synthNoise(d = 0.18, vol = 0.12, fc = 2500) {
  if (activeVoices.size >= EFFECT_CAP) return;
  try {
    const a = ac();
    // Every fallback noise hit uses a different slice of one second of noise.
    if (!noiseBuffer) {
      noiseBuffer = a.createBuffer(1, a.sampleRate, a.sampleRate);
      const ch = noiseBuffer.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    }
    const s = a.createBufferSource();
    s.buffer = noiseBuffer;
    const f = a.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = fc;
    const g = a.createGain();
    g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + d);
    s.connect(f);
    f.connect(g);
    g.connect(sfxBus);
    countVoice(s, "synth");
    s.start(0, Math.random() * (1 - d), d);
  } catch (e) {}
}

// ---- classifiers: map the call sites' synth parameters to recordings ----
// Each gameplay event has a distinct (freq, type, slide) / (dur, filter)
// signature. The scale keeps quiet cues quiet relative to loud ones.
function scale(vol) {
  return Math.min(2, Math.max(0.35, vol / 0.05));
}
function beep(f, d, type = "square", vol = 0.06, slide = 0) {
  ac();
  const s = scale(vol);
  let played = false;
  if (f >= 1500) {
    // A single tick for a whole spread, with room between sustained hits.
    if (playCue("hit")) playSound("click", { vol: s * 0.6 });
    return;
  }
  if (type === "triangle")
    played = playSound("puff", { vol: s * 0.8, pitch: 0.85 }); // kill confirm, under the "freed" cue
  else if (f >= 940 && f <= 1260 && type === "square" && vol <= 0.05)
    played = playSound("click", { vol: s, pitch: 1.35 }); // Sweller warning
  else if (f >= 690 && f <= 1120 && type === "sine" && !slide)
    played = playSound("charge", { vol: s }); // solar charging hum
  else if (f >= 895 && f <= 905)
    played = playSound("switchClick", { vol: s }); // empty charge
  else if (f >= 870 && f <= 890 && vol <= 0.04)
    played = playSound("murmur", { vol: s, pitch: 1.4 }); // Darter windup
  else if (f >= 490 && f <= 510 && type === "sine")
    played = playSound("billow", { vol: s }); // Sweller burst body
  else if ((f >= 490 && f <= 510) || (f >= 340 && f <= 360))
    played = playSound("switchClick", { vol: s, pitch: f < 400 ? 0.8 : 1 });
  else if (f >= 590 && f <= 610 && type === "sine")
    played = playSound("sigh", { vol: s }); // the dusk leaving a creature
  else if (f >= 310 && f <= 330 && type === "sawtooth")
    played = playSound("gust", { vol: s * 0.8 }); // Spitter shot
  else if (f >= 290 && f <= 310 && type === "sine")
    played = playSound("land", { vol: s * 0.7, pitch: 1.1 }); // jump
  else if (f >= 410 && f <= 430 && type === "sine")
    played = playSound("land", { vol: s * 0.7, pitch: 1.3 }); // double jump
  else if (f >= 195 && f <= 205 && type === "sine")
    played = playSound("stepDry", { vol: s, pitch: 0.75 }); // slide on sand
  else if (f >= 170 && f <= 270 && type === "sine")
    played = playSound("gust", { vol: s * 0.8, pitch: 0.7 }); // Sponge body
  else if (f >= 130 && f <= 150 && type === "sawtooth" && slide > 0)
    played = playSound("growl", { vol: s }); // Brute windup
  else if (f >= 130 && f <= 150 && type === "sawtooth")
    // player hurt: body thud (distance would lie, so pin it near)
    played = playSound("slam", { vol: s * 0.8, pitch: 1.6, noDist: true });
  else if (f >= 230 && f <= 250 && type === "sawtooth" && slide > 0)
    played = playSound("gust", { vol: s * 0.9, pitch: 0.75 }); // Darter dash
  if (!played) synthBeep(f, d, type, vol, slide);
}
let lastHit = -Infinity;
function noiseHit(d = 0.18, vol = 0.12, fc = 2500) {
  ac();
  const s = scale(vol);
  let played = false;
  if (d < 0.04 && fc >= 1400) {
    // Sunbeam per shot: welding crackle with sizzle layered over it
    played = playSound("weld", { vol: s });
    played = playSound("sizzle", { vol: s * 0.8 }) || played;
  } else if (d <= 0.05 && fc >= 1400)
    played = playSound("puff", { vol: s, pitch: 1.15 }); // kill burst
  else if (fc >= 2500) {
    if (AC.currentTime - lastHit < 0.081) return;
    lastHit = AC.currentTime;
    played = playSound("puff", { vol: s * 0.66 }); // monster takes damage
  } else if (fc <= 400) {
    // Brute slam: recorded body fall pitched down + synthesized sub thump
    played = playSound("slam", { vol: s });
    synthBeep(72, 0.35, "sine", 0.16 * Math.min(1.5, s), -38);
  } else if (d >= 0.3 && fc >= 800 && fc <= 1000)
    played = playSound("billow", { vol: s }); // Sweller burst
  else if (d >= 0.25 && fc >= 1100 && fc <= 1300)
    played = playSound("sigh", { vol: s, pitch: 0.8 }); // set free
  else if (fc >= 600 && fc <= 800)
    played = playSound("puff", { vol: s, pitch: 0.7 }); // Sponge Burst
  else if (fc >= 850 && fc <= 950 && d < 0.15)
    played = playSound("click", { vol: s, pitch: 0.7 }); // shield absorbs
  if (!played) synthNoise(d, vol, fc);
}

// Sunbeam hum: one continuous layered loop while the beam is on. Retriggering a
// clip per shot (18 a second, voice-capped, ducking the ambience each time) gave
// an uneven chug that read like a train.
const RAY_LAYERS = [
  // file, volume, loop start (s), loop end (s): steady, zero-crossing regions
  ["weld", 0.32, 0.1, 1.1],
  ["sizzle", 0.14, 0.05, 1.55],
];
const RAY_FADE_IN = 0.04;
const RAY_FADE_OUT = 0.09;
let rayLoop = null;
/** @param {boolean} on @returns {boolean} whether the loop is playing */
function setSunbeamLoop(on) {
  if (!AC || AC.state !== "running" || !sfxBus) return false;
  const t = AC.currentTime;
  if (on) {
    if (rayLoop) return true;
    const gain = AC.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + RAY_FADE_IN);
    gain.connect(sfxBus);
    const sources = [];
    for (const [file, vol, loopStart, loopEnd] of RAY_LAYERS) {
      const buffer = buffers.get(file);
      if (!buffer) continue;
      const src = AC.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = loopStart;
      src.loopEnd = Math.min(loopEnd, buffer.duration);
      const layer = AC.createGain();
      layer.gain.value = vol;
      src.connect(layer);
      layer.connect(gain);
      src.start(t, loopStart + Math.random() * (src.loopEnd - loopStart));
      sources.push(src);
    }
    if (!sources.length) {
      gain.disconnect();
      return false;
    }
    rayLoop = { gain, sources };
    playCue("ray");
    duckAmbience();
    return true;
  } else if (rayLoop) {
    const { gain, sources } = rayLoop;
    rayLoop = null;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + RAY_FADE_OUT);
    for (const src of sources) src.stop(t + RAY_FADE_OUT + 0.02);
  }
  return false;
}

// Test/capture hooks: which sounds are in and which should be, how many voices are live, the caps,
// and the master node (so a recorder can tap the mix inside the page).
function audioDebug() {
  return {
    ext: EXT,
    state: AC ? AC.state : "none",
    loaded: [...buffers.keys()].sort(),
    recorded: Object.values(SOUNDS)
      .flatMap((s) => s.files || [])
      .concat(WIND_CLIP),
    expected: [
      ...new Set([
        ...Object.values(SOUNDS).flatMap((s) => s.files || s.built),
        ...WIND_LAYERS.map(([name]) => name),
      ]),
    ],
    sounds: Object.keys(SOUNDS),
    caps: Object.fromEntries(
      Object.entries(SOUNDS).map(([k, v]) => [k, v.cap]),
    ),
    voices: Object.fromEntries(voices),
    totalVoices: activeVoices.size,
    ambienceOn,
    music: { enabled: musicEnabled, active: false, ...score?.debug() },
    cueCounts: Object.fromEntries(
      Array.from(cues, ([name, cue]) => [name, cue.count]),
    ),
    heatRayLoop: !!rayLoop,
    master,
    context: AC,
  };
}

export {
  ac,
  initAudio,
  beep,
  noiseHit,
  playSound,
  stepSound,
  setSunbeamLoop,
  audioDebug,
};
