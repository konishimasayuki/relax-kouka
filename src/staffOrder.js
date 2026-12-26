// タイムボードの行と、担当者プルダウンで共通の並び順
import { sortByOrder } from "./api.js";

const toMin = (hhmm) => {
  const [h, m] = String(hhmm || "0:0")
    .split(":")
    .map(Number);
  return h * 60 + (m || 0);
};

/**
 * その日のシフトがある人・予約が入っている人のIDを、タイムボードの表示順で返す。
 * shifts はその日の分だけを渡す。
 */
export function boardStaffOrder({ staff, shifts, records, attendance, date }) {
  const earliest = {};
  const put = (id, time) => {
    const m = toMin(time);
    if (earliest[id] === undefined || m < earliest[id]) earliest[id] = m;
  };
  for (const s of shifts) put(s.staffId, s.start);
  for (const r of records) if (r.staffId && r.startTime) put(r.staffId, r.startTime);

  const checkIn = {};
  for (const a of attendance) if (!a.date || a.date === date) checkIn[a.staffId] = a.checkInTime;
  const rank = new Map(sortByOrder(staff).map((s, i) => [s.id, i]));

  // ①シフト開始時刻 ②同じなら出勤打刻が早い順（打刻済みが上） ③それも同じならスタッフ登録の順
  return Object.keys(earliest).sort((a, b) => {
    if (earliest[a] !== earliest[b]) return earliest[a] - earliest[b];
    const aIn = checkIn[a];
    const bIn = checkIn[b];
    if (aIn && bIn && aIn !== bIn) return toMin(aIn) - toMin(bIn);
    if (!aIn !== !bIn) return aIn ? -1 : 1;
    return (rank.get(a) ?? 999) - (rank.get(b) ?? 999);
  });
}

/** スタッフの一覧を order（IDの配列）の順に並べる。order が無ければ登録順 */
export function sortStaff(staff, order) {
  const list = sortByOrder(staff);
  if (!order) return list;
  const pos = (s) => {
    const i = order.indexOf(s.id);
    return i < 0 ? order.length : i;
  };
  return list.sort((a, b) => pos(a) - pos(b));
}
