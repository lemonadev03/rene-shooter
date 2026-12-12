import { $, titleCase } from "../core/utils.js";
import { FLANK_RANGE } from "../config/monsters.js";
import { state as S, enemies, player, look, camera } from "../core/state.js";
import { beep } from "../core/audio.js";
import { iconEl } from "./icons.js";
const EL = {
  hpBar: $("hpBar"),
  hpTxt: $("hpTxt"),
  waterBar: $("waterBar"),
  waterTxt: $("waterTxt"),
  score: $("score"),
  combo: $("combo"),
  hint: $("hint"),
  puStack: $("puStack"),
  ocean: $("oceanWarn"),
  cold: $("coldVig"),
};

let _hudFrame = -9;
let bannerTimer = 0;
function hideBanner() {
  clearTimeout(bannerTimer);
  $("banner").classList.add("hidden");
}
function showBanner(t, s) {
  clearTimeout(bannerTimer);
  $("bannerTitle").textContent = t;
  $("bannerSub").textContent = s;
  $("banner").classList.remove("hidden");
  placeBanner();
  bannerTimer = setTimeout(() => $("banner").classList.add("hidden"), 2200);
}
function feed(txt, icon) {
  const d = document.createElement("div");
  if (icon) d.append(iconEl(icon.name, icon.color, 14));
  const label = document.createElement("span");
  label.textContent = txt;
  d.append(label);
  $("killFeed").prepend(d);
  setTimeout(() => d.remove(), 2600);
  while ($("killFeed").children.length > 4) $("killFeed").lastChild.remove();
}
function setWeapon(w) {
  S.weapon = w;
  document
    .querySelectorAll(".slot")
    .forEach((el, i) => el.classList.toggle("on", i === w - 1));
  $("ammo").textContent = w === 1 ? "HEAT RAY" : "SPONGE";
  beep(w === 1 ? 500 : 350, 0.08, "square", 0.05);
}
// share (Web Share API with clipboard fallback)
async function shareGame(btn, withScore) {
  const url = "https://lemonadev03.github.io/rene-shooter/";
  const text = withScore
    ? `I scored ${S.score.toLocaleString()} on RENE SHOOTER (Wave ${S.wave}, ${S.kills} evaporated). Can you beat it?`
    : "RENE SHOOTER — first-person beach shooter in the browser. Evaporate the water monsters.";
  try {
    if (navigator.share) {
      await navigator.share({
        title: "RENE SHOOTER — Beach Dry-Out Showdown",
        text,
        url,
      });
    } else {
      await navigator.clipboard.writeText(text + " " + url);
      const o = btn.textContent;
      btn.textContent = "Link copied";
      setTimeout(() => (btn.textContent = o), 1800);
    }
  } catch (e) {
    /* dismissed */
  }
}
function initShares() {
  $("shareScore")?.addEventListener("click", (e) =>
    shareGame(e.currentTarget, true),
  );
  document.querySelectorAll(".shareBtn").forEach((b) => {
    if (b.tagName === "BUTTON" && !b.id)
      b.addEventListener("click", () => shareGame(b, false));
  });
}

// the first two slots are the real weapons; tapping one selects it
function initWeaponSlots(select) {
  document.querySelectorAll(".slot").forEach((el, i) => {
    if (i > 1) return;
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (S.mode === "play") select(i + 1);
    });
  });
}

// last value written per element property, so unchanged values skip the DOM write
const _last = {};
function setText(key, v) {
  if (_last[key] === v) return;
  _last[key] = v;
  EL[key].textContent = v;
}
function setWidth(key, v) {
  const k = key + "W";
  if (_last[k] === v) return;
  _last[k] = v;
  EL[key].style.width = v;
}
// Timer-line colour per power-up key: warm buffs gold, cool buffs teal.
const PU_LINE = {
  rapid: "#ffd23a",
  power: "#ffd23a",
  speed: "#2dd4bf",
  freeze: "#2dd4bf",
};
const puRows = new Map();
const active = new Set();
function renderPowerups(powerupTypes) {
  active.clear();
  for (const t of powerupTypes) {
    if (!(t.dur > 0 && S.pu[t.k] > 0)) continue;
    active.add(t.k);
    let row = puRows.get(t.k);
    if (!row) {
      const el = document.createElement("div");
      el.className = "pu";
      const name = document.createElement("span");
      name.textContent = titleCase(t.name);
      const secs = document.createElement("b");
      const line = document.createElement("i");
      line.style.background = PU_LINE[t.k] || "#ffd23a";
      el.append(iconEl(t.icon, t.iconColor, 16), name, secs, line);
      row = { el, secs, line, text: "", width: "" };
      puRows.set(t.k, row);
    }
    if (!row.el.parentNode) EL.puStack.append(row.el);
    const text = `${Math.ceil(S.pu[t.k])} s`;
    if (row.text !== text) {
      row.text = text;
      row.secs.textContent = text;
    }
    const width = `${Math.max(0, Math.min(100, (S.pu[t.k] / t.dur) * 100))}%`;
    if (row.width !== width) {
      row.width = width;
      row.line.style.width = width;
    }
  }
  for (const [key, row] of puRows) {
    if (!active.has(key)) {
      row.el.remove();
      puRows.delete(key);
    }
  }
  if (!bannerEl.classList.contains("hidden")) placeBanner();
}

// On phones the health/charge plate sits in the top-left column, under the
// power-ups; on wider screens it returns to the bottom-left of the HUD.
const phoneLayout = window.matchMedia("(max-width: 640px)");
const barsEl = document.querySelector(".bottom-left");
const topLeftEl = document.querySelector(".top-left");
const barsHome = barsEl?.parentElement;
const barsNext = barsEl?.nextElementSibling;
function placeBars() {
  if (!barsEl || !topLeftEl || !barsHome) return;
  if (phoneLayout.matches) topLeftEl.append(barsEl);
  else barsHome.insertBefore(barsEl, barsNext);
}
placeBars();
phoneLayout.addEventListener("change", placeBars);

// On phones the top-left column (power-ups plus bars) grows downward, so the
// wave banner starts below it instead of at its fixed 21% line.
const bannerEl = $("banner");
function placeBanner() {
  if (!phoneLayout.matches || !topLeftEl) {
    bannerEl.style.top = "";
    return;
  }
  const below = topLeftEl.getBoundingClientRect().bottom + 12;
  bannerEl.style.top = `${Math.max(window.innerHeight * 0.21, below)}px`;
}

// The radar shows the whole beach. Point at the closest unseen attacker
// as it enters melee range, prioritising enemies winding up an attack.
const flank = $("flank");
let bearing;
export function updateFlank(reset = false) {
  let target,
    urgent = false,
    best = FLANK_RANGE * FLANK_RANGE;
  if (!reset && S.game === "campaign" && S.stasis <= 0) {
    const dx = Math.sin(look.yaw),
      dz = Math.cos(look.yaw);
    const halfWidth = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    for (const e of enemies) {
      if (e.dead || e.boss) continue;
      const x = e.pos.x - player.pos.x,
        z = e.pos.z - player.pos.z;
      const d = x * x + z * z;
      if (
        d > FLANK_RANGE * FLANK_RANGE ||
        Math.abs(dx * z - dz * x) <= (x * dx + z * dz) * halfWidth
      )
        continue;
      const attack = e.tell.visible;
      if ((urgent && !attack) || (urgent === attack && d >= best)) continue;
      best = d;
      urgent = attack;
      target = e;
    }
  }
  if (!target) {
    if (bearing !== undefined) {
      flank.classList.add("hidden");
      bearing = undefined;
    }
    return;
  }
  const angle =
    look.yaw -
    Math.atan2(target.pos.x - player.pos.x, target.pos.z - player.pos.z);
  const step = Math.round((angle * 180) / Math.PI);
  if (step !== bearing) {
    flank.style.transform = "translate(-50%,-50%) rotate(" + step + "deg)";
    flank.classList.remove("hidden");
    bearing = step;
  }
  flank.classList.toggle("urgent", urgent);
}
export function updateHud(frame, powerupTypes, force = false) {
  if (force || frame - _hudFrame >= 5) {
    _hudFrame = frame;
    setText("combo", S.combo > 1 ? "Combo ×" + S.combo : "");
    setWidth("hpBar", S.hp + "%");
    setText("hpTxt", Math.ceil(S.hp));
    setWidth("waterBar", S.water + "%");
    const charge = S.overdrive > 0 ? "∞" : Math.ceil(S.water) + "%";
    setText("waterTxt", charge);
    setText("score", S.score.toLocaleString());

    renderPowerups(powerupTypes);
  }
}
export {
  EL,
  showBanner,
  hideBanner,
  feed,
  setWeapon,
  initShares,
  initWeaponSlots,
};
