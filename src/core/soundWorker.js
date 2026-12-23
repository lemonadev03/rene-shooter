// Builds the sound bank away from the main thread, so no frame waits for it.
import { buildSounds } from "./soundbank.js";

/** @param {MessageEvent<number>} event The audio context's sample rate (Hz). */
self.onmessage = ({ data }) => {
  for (const piece of buildSounds(data)) self.postMessage(piece);
};
