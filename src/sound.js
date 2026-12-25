// パソコン版の予約通知音。音声ファイルは使わず、ブラウザ内でチャイムを合成する。
// 設定はこのパソコンのブラウザだけに、Cookieで保存する。

const COOKIE = "relax_sound";
export const PC_QUERY = "(min-width: 900px) and (pointer: fine)";
export const isPC = () => window.matchMedia(PC_QUERY).matches;

export function readCookie(name) {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : "";
}

export function writeCookie(name, value) {
  document.cookie = `${name}=${encodeURIComponent(value)}; max-age=${400 * 24 * 60 * 60}; path=/; SameSite=Lax`;
}

export const VOLUMES = [
  { key: "low", label: "小", gain: 0.15 },
  { key: "mid", label: "中", gain: 0.4 },
  { key: "high", label: "大", gain: 0.9 },
];

export function loadSoundSetting() {
  const [on, vol] = readCookie(COOKIE).split(":");
  return { on: on !== "off", volume: VOLUMES.some((v) => v.key === vol) ? vol : "mid" };
}

export function saveSoundSetting({ on, volume }) {
  writeCookie(COOKIE, `${on ? "on" : "off"}:${volume}`);
}

let ctx = null;
function audioContext() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

// ブラウザは、画面を一度クリックするまで音を出せないため、最初の操作で有効にする
export function unlockSound() {
  const c = audioContext();
  if (c && c.state !== "running") c.resume().catch(() => {});
}

// 「ピンポンパン」を2回。鳴らせた場合は true
export async function playChime() {
  const c = audioContext();
  if (!c) return false;
  if (c.state !== "running") {
    // クリック前は resume() が終わらないことがあるので、少しだけ待つ
    await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
  }
  if (c.state !== "running") return false;
  const peak = VOLUMES.find((v) => v.key === loadSoundSetting().volume).gain;
  const notes = [1046.5, 1318.5, 1568];
  for (const offset of [0, 0.9]) {
    notes.forEach((freq, i) => {
      const t = c.currentTime + offset + i * 0.18;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(gain).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }
  return true;
}
