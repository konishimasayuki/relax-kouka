// 日本の祝日を計算で判定する（2020〜2099年の現行ルール。法改正があれば修正が必要）
const cache = {};
const pad = (n) => String(n).padStart(2, "0");
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// 第n月曜日の日付
function nthMonday(y, m, n) {
  const first = new Date(y, m - 1, 1).getDay();
  return 1 + ((8 - first) % 7) + (n - 1) * 7;
}

function holidaysOf(y) {
  const spring = Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  const autumn = Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  const base = [
    [1, 1],
    [1, nthMonday(y, 1, 2)], // 成人の日
    [2, 11],
    [2, 23],
    [3, spring], // 春分の日
    [4, 29],
    [5, 3],
    [5, 4],
    [5, 5],
    [7, nthMonday(y, 7, 3)], // 海の日
    [8, 11],
    [9, nthMonday(y, 9, 3)], // 敬老の日
    [9, autumn], // 秋分の日
    [10, nthMonday(y, 10, 2)], // スポーツの日
    [11, 3],
    [11, 23],
  ];
  // 2020・2021年はオリンピックで日付が移動した
  const moved = {
    2020: { "7-20": [7, 23], "8-11": [8, 10], "10-12": [7, 24] },
    2021: { "7-19": [7, 22], "8-11": [8, 8], "10-11": [7, 23] },
  }[y];
  const days = base.map(([m, d]) => {
    const [mm, dd] = moved?.[`${m}-${d}`] || [m, d];
    return new Date(y, mm - 1, dd);
  });
  const set = new Set(days.map(key));
  // 振替休日：祝日が日曜なら、次の祝日でない日
  for (const d of days) {
    if (d.getDay() !== 0) continue;
    const next = new Date(d);
    do next.setDate(next.getDate() + 1);
    while (set.has(key(next)));
    set.add(key(next));
  }
  // 国民の休日：祝日に挟まれた平日
  for (const d of days) {
    const mid = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const after = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2);
    if (days.some((x) => key(x) === key(after)) && mid.getDay() !== 0) set.add(key(mid));
  }
  return set;
}

export function isHoliday(dateStr) {
  const y = Number(dateStr.slice(0, 4));
  cache[y] ||= holidaysOf(y);
  return cache[y].has(dateStr);
}

// カレンダーの日付の文字色クラス（日曜・祝日=sun、土曜=sat、平日=なし）
export function dayColorClass(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const w = new Date(y, m - 1, d).getDay();
  if (w === 0 || isHoliday(dateStr)) return "sun";
  return w === 6 ? "sat" : "";
}
