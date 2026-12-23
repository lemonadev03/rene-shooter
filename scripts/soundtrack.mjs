import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

// Renders the score, the cues and the voices to WAV through the game's own
// mixer, faster than real time. Pass a folder, then any names to render:
//   node scripts/soundtrack.mjs /tmp/renae-sound title dawn
const [folder, ...only] = process.argv.slice(2);
if (!folder) throw new Error("Pass an output folder");
await mkdir(folder, { recursive: true });

// [name, seconds, [time, mood, intensity, arena]...]
const PIECES = [
  ["title", 88, [0, "title", 0.5, 0]],
  ["scene-1-isle", 44, [0, "scene", 0.5, 0]],
  ["scene-2-docks", 44, [0, "scene", 0.5, 1]],
  ["scene-3-atoll", 44, [0, "scene", 0.5, 2]],
  ["explore-1-isle", 78, [0, "explore", 0.5, 0]],
  ["explore-2-docks", 72, [0, "explore", 0.5, 1]],
  ["explore-3-atoll", 86, [0, "explore", 0.5, 2]],
  ["battle-1-isle", 54, [0, "battle", 0.9, 0]],
  ["battle-2-docks", 50, [0, "battle", 0.9, 1]],
  ["battle-3-atoll", 54, [0, "battle", 0.9, 2]],
  ["boss", 45, [0, "boss", 1, 2]],
  ["hush", 70, [0, "hush", 0.5, 2]],
  ["dawn", 80, [0, "dawn", 1, 0]],
  // Layers arriving one by one, then every kind of crossing between moods.
  [
    "battle-rising",
    56,
    ...Array.from({ length: 14 }, (_, i) => [i * 4, "battle", i / 13, 0]),
  ],
  [
    "journey",
    150,
    [0, "title", 0.5, 0],
    [18, "scene", 0.5, 0],
    [32, "explore", 0.5, 0],
    [48, "battle", 0.5, 0],
    [58, "battle", 0.9, 0],
    [70, "explore", 0.5, 0],
    [80, "boss", 0.35, 2],
    [92, "boss", 1, 2],
    [104, "hush", 0.5, 2],
    [128, "dawn", 1, 2],
  ],
];

function wav(pcm, channels, rate) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(3, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * channels * 4, 28);
  header.writeUInt16LE(channels * 4, 32);
  header.writeUInt16LE(32, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

const server = await startServer();
const origin = server.url;
const browser = await chromium.launch({ channel: "chromium", headless: true });
try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => {
    throw error;
  });
  const html = await (await fetch(origin)).text();
  const map = html.match(/<script type="importmap">[\s\S]*?<\/script>/)[0];
  await page.route("**/render.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>${map}<title>Render</title>`,
    }),
  );
  const saves = [];
  await page.route("**/save/*", async (route) => {
    const name = path.basename(new URL(route.request().url()).pathname);
    const pcm = route.request().postDataBuffer();
    saves.push(
      writeFile(path.join(folder, `${name}.wav`), wav(pcm, 2, 48000)).then(() =>
        console.log(`${name} ${(pcm.length / 384000).toFixed(1)} s`),
      ),
    );
    await route.fulfill({ body: "ok" });
  });
  await page.goto(new URL("render.html", origin).href);
  await page.evaluate(
    async ({ pieces, only }) => {
      const load = (file) => import(new URL(file, location.href).href);
      const [audio, { createScore }] = await Promise.all([
        load("src/core/audio.js"),
        load("src/core/score.js"),
      ]);
      const bank = [];
      await new Promise((resolve, reject) => {
        const worker = new Worker("src/core/soundWorker.js", {
          type: "module",
        });
        worker.onerror = (event) => reject(new Error(event.message));
        worker.onmessage = ({ data }) =>
          data.kind === "done" ? resolve() : bank.push(data);
        worker.postMessage(48000);
      });
      const RATE = 48000;
      const wanted = (name) =>
        !only.length || only.some((part) => name.startsWith(part));
      // Buffers belong to no context, so every render shares one copy.
      const clips = new Map(),
        zones = new Map();
      let room;
      const scratch = new OfflineAudioContext(2, 1, RATE);
      for (const piece of bank) {
        const buffer = audio.receive(scratch, piece, clips, zones);
        if (piece.kind === "room") room = buffer;
      }
      const jobs = [];
      async function render(name, seconds, perform) {
        const a = new OfflineAudioContext(2, RATE * seconds, RATE);
        const desk = audio.buildMixer(a);
        desk.hall.buffer = room;
        perform(a, desk);
        const done = await a.startRendering();
        const [left, right] = [done.getChannelData(0), done.getChannelData(1)];
        const both = new Float32Array(left.length * 2);
        for (let i = 0; i < left.length; i++) {
          both[2 * i] = left[i];
          both[2 * i + 1] = right[i];
        }
        await fetch(`/save/${name}`, { method: "POST", body: both.buffer });
      }
      const one = (a, desk, clip, when, rate = 1, gain = 1, hall = false) => {
        const src = a.createBufferSource();
        src.buffer = clip;
        src.playbackRate.value = rate;
        const level = a.createGain();
        level.gain.value = gain;
        src.connect(level).connect(desk.sfxBus);
        if (hall) level.connect(desk.hall);
        src.start(when);
      };
      for (const [name, seconds, ...marks] of pieces)
        if (wanted(name))
          jobs.push([
            name,
            seconds,
            (a, desk) => {
              const score = createScore(a, desk.master, {
                zones,
                hall: desk.hall,
              });
              score.set(...marks[0].slice(1));
              score.start();
              marks.forEach((mark, i) => {
                score.set(...mark.slice(1));
                score.tick(marks[i + 1]?.[0] ?? seconds);
              });
            },
          ]);
      const cues = bank
        .filter(({ name }) => name?.startsWith("cue-"))
        .map(({ name, channels, rate }) => [name, channels[0].length / rate]);
      for (const [name, length] of cues)
        if (wanted(name))
          jobs.push([
            name,
            length + 1.5,
            (a, desk) => one(a, desk, clips.get(name), 0.05),
          ]);
      for (const who of ["renae", "ember", "sinag", "basti", "hush"])
        if (wanted(`voice-${who}`))
          jobs.push([
            `voice-${who}`,
            7,
            (a, desk) => {
              // Two lines of about 45 letters, typed at 32 letters a second.
              for (const start of [0.2, 3.6])
                for (let i = 0; i < 80; i++) {
                  const now = start + i / 32;
                  const said = audio.nextSyllable(who, now);
                  if (said)
                    one(
                      a,
                      desk,
                      clips.get(said.clip),
                      now,
                      said.rate,
                      said.gain,
                      who === "hush",
                    );
                }
            },
          ]);
      // Four at a time: one render uses one core.
      const next = async () => {
        while (jobs.length) await render(...jobs.shift());
      };
      await Promise.all([next(), next(), next(), next()]);
    },
    { pieces: PIECES, only },
  );
  await Promise.all(saves);
} finally {
  await browser.close();
  await server.close();
}
