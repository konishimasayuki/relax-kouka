import { useEffect, useMemo, useRef, useState } from "react";
import {
  courseColorHex,
  courseOnlyBoardLabel,
  extensionLabel,
  optionLabel,
  staffColor,
  staffDisplayName,
  totalMinutes,
} from "../api.js";
import { boardStaffOrder } from "../staffOrder.js";

const START_HOUR = 11;
const END_HOUR = 24; // 表示ラベルは 11〜23
const CLOSE_MIN = 23 * 60 + 40; // 閉店時刻(23:40)。これ以降は全レーン共通でグレー表示にする
const STAFF_COL_W = 96;
const ROW_H = 52; // .tb-row の高さ（styles.cssと一致させること）
const PC_QUERY = "(min-width: 900px) and (pointer: fine)"; // 右端の名前欄はパソコンのみ
const STAY_GAP_LIMIT = 60; // 分。同じ場所でもこれ以上空いたら一度戻ったとみなし移動を入れる

function toMin(hhmm) {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function minToHHMM(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// シフト範囲の「隙間」＝受付不可（灰色表示）の区間を求める。
// 出勤前・複数シフトの間はもちろん、退勤予定時刻が23時より前の場合は、
// その退勤予定時刻より右も灰色にする。23時までのシフトは残業の可能性があるため、
// 末尾（23時以降）は灰色にしない。
const OVERTIME_GRACE_MIN = 23 * 60;
function computeOffDuty(ranges, dayStart, dayEnd) {
  if (!ranges.length) return [];
  const sorted = [...ranges]
    .map((r) => ({ start: Math.max(r.start, dayStart), end: Math.min(r.end, dayEnd) }))
    .filter((r) => r.start < r.end)
    .sort((a, b) => a.start - b.start);
  if (!sorted.length) return [{ start: dayStart, end: dayEnd }];

  const segments = [];
  let cursor = dayStart;
  for (const r of sorted) {
    if (r.start > cursor) segments.push({ start: cursor, end: r.start });
    cursor = Math.max(cursor, r.end);
  }
  if (cursor < OVERTIME_GRACE_MIN && cursor < dayEnd) segments.push({ start: cursor, end: dayEnd });
  return segments;
}

/**
 * タイムボードの描画本体（通常画面／別ウィンドウ表示の両方から使う共通部品）
 * props: stores, staff, records, shifts, date, onSelect(record), hourWidth（1時間分の幅px、既定56）
 */
export default function TimeBoardGrid({
  stores,
  staff,
  records,
  shifts,
  breaks = [],
  attendance = [],
  date,
  menus = [],
  onSelect,
  onSelectBreak,
  onMove,
  onStaffClick,
  hourWidth = 56,
  bookingRequests = [],
  onAcceptBookingRequest,
  onAcceptBookingRequestDrop,
}) {
  const [isPC, setIsPC] = useState(() => window.matchMedia(PC_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(PC_QUERY);
    const onChange = () => setIsPC(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  // パソコンは右端にも名前欄を出すぶん、時間の幅を少し詰めて全体の横幅を変えない
  const HOUR_W = isPC ? hourWidth - STAFF_COL_W / (END_HOUR - START_HOUR) : hourWidth;
  const laneFlex = isPC ? "0 0 auto" : undefined;
  const MIN_W = HOUR_W / 60;

  // 現在時刻のガイドライン用（表示中の日付が今日の場合のみ表示）。
  // 60秒ごとに更新（要件の「最低20分に1回」より高頻度で、より正確な位置になる）。
  const [nowMin, setNowMin] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      setNowMin(d.getHours() * 60 + d.getMinutes());
    };
    tick();
    const timer = setInterval(tick, 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  const todayStr = (() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  })();
  const isViewingToday = date === todayStr;
  const nowLinePos = (nowMin - START_HOUR * 60) * MIN_W;
  const showNowLine = isViewingToday && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60;


  // ---- ドラッグで時間・担当を変更する機能 ----
  // 少し（HOLD_MS）押さえてから動かすとドラッグ、それより早く指/マウスを離すとクリック（編集）扱いにする。
  const HOLD_MS = 220;
  const MOVE_THRESHOLD = 6; // これ以上動いたらクリックではなくドラッグ候補とみなす
  const dragRef = useRef(null);
  const [drag, setDrag] = useState(null);

  const findRecord = (id) => records.find((r) => r.id === id);
  const findBookingReq = (id) => bookingRequests.find((r) => r.id === id);

  const handleBlockPointerDown = (e, r, kind = "record") => {
    e.stopPropagation();
    // 予約申請・未定の予約はどちらも「スタッフ行の下」に表示されているため、
    // ドラッグの基準位置もスタッフ行の一番下＋1として扱う（おおよその位置で構わない：
    // 最終的な担当・時間はドロップ位置から計算するため、多少ずれても実害はない）。
    const rowIndex =
      kind === "bookingReq" || !r.staffId ? staffIdsToday.length : staffIdsToday.indexOf(r.staffId);
    const info = {
      recordId: r.id,
      kind,
      startX: e.clientX,
      startY: e.clientY,
      origStartMin: kind === "bookingReq" ? toMin(r.desiredTime) : toMin(r.startTime),
      origRowIndex: rowIndex,
      dxPx: 0,
      dyPx: 0,
      active: false,
      moved: false,
    };
    info.timer = setTimeout(() => {
      if (dragRef.current && dragRef.current.recordId === r.id && !dragRef.current.moved) {
        dragRef.current = { ...dragRef.current, active: true };
        setDrag(dragRef.current);
      }
    }, HOLD_MS);
    dragRef.current = info;
    try {
      e.target.setPointerCapture(e.pointerId);
    } catch {
      // Safariなど一部環境でsetPointerCaptureが使えない場合は無視して続行
    }
  };

  const handleBlockPointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.active) {
      if (Math.abs(dx) > MOVE_THRESHOLD || Math.abs(dy) > MOVE_THRESHOLD) {
        // 保持時間が経つ前に動いた＝ドラッグにはせず、スクロール等の邪魔もしないようキャンセル
        clearTimeout(d.timer);
        dragRef.current = null;
        setDrag(null);
      }
      return;
    }
    dragRef.current = { ...d, dxPx: dx, dyPx: dy, moved: true };
    setDrag(dragRef.current);
  };

  const handleBlockPointerUp = () => {
    const d = dragRef.current;
    if (!d) return;
    clearTimeout(d.timer);
    dragRef.current = null;

    if (d.kind === "bookingReq") {
      const req = findBookingReq(d.recordId);
      if (d.active && d.moved) {
        if (req) {
          const deltaMin = Math.round(d.dxPx / MIN_W / 10) * 10;
          const newStartMin = Math.max(
          Math.min(START_HOUR * 60, d.origStartMin),
          d.origStartMin + deltaMin,
        );
          const rowDelta = Math.round(d.dyPx / ROW_H);
          let newRowIndex = d.origRowIndex + rowDelta;
          newRowIndex = Math.max(-1, Math.min(staffIdsToday.length - 1, newRowIndex));
          const newStaffId = newRowIndex === -1 ? "" : staffIdsToday[newRowIndex];
          onAcceptBookingRequestDrop?.(req, {
            startTime: minToHHMM(newStartMin),
            staffId: newStaffId,
          });
        }
      } else if (!d.moved && req) {
        // 素早いクリック＝内容確認モーダルを開く（従来通り）
        onAcceptBookingRequest?.(req);
      }
      setDrag(null);
      return;
    }

    const rec = findRecord(d.recordId);
    if (d.active && d.moved) {
      if (rec) {
        const deltaMin = Math.round(d.dxPx / MIN_W / 10) * 10;
        const newStartMin = Math.max(
          Math.min(START_HOUR * 60, d.origStartMin),
          d.origStartMin + deltaMin,
        );
        const rowDelta = Math.round(d.dyPx / ROW_H);
        let newRowIndex = d.origRowIndex + rowDelta;
        newRowIndex = Math.max(-1, Math.min(staffIdsToday.length - 1, newRowIndex));
        const newStaffId = newRowIndex === -1 ? "" : staffIdsToday[newRowIndex];
        if (newStartMin !== d.origStartMin || newStaffId !== rec.staffId) {
          onMove?.(rec, { startTime: minToHHMM(newStartMin), staffId: newStaffId });
        }
      }
    } else if (!d.moved && rec) {
      // 素早いクリック（ドラッグにならなかった）＝編集モーダルを開く
      onSelect?.(rec);
    }
    setDrag(null);
  };

  const dragTransform = (recordId) =>
    drag && drag.recordId === recordId && drag.active
      ? { transform: `translate(${drag.dxPx}px, ${drag.dyPx}px)`, opacity: 0.85, zIndex: 20 }
      : {};


  const staffName = (id) => staffDisplayName(staff.find((s) => s.id === id)) || "?";
  const buildingOf = (storeId) => stores.find((s) => s.id === storeId)?.building || "";

  // インターバルは「今のメニュー一覧の設定値」を優先して参照する。
  // 受付レコード自体に保存されたintervalMin（選択時点のスナップショット）は、
  // 該当メニューが見つからない場合（削除済み等）だけのフォールバックとして使う。
  const intervalOf = (r) => {
    const menu = menus.find((m) => m.id === r.course?.menuId);
    if (menu) return Number(menu.interval || 0);
    return Number(r.course?.intervalMin || 0);
  };

  const todaysShifts = useMemo(() => shifts.filter((s) => s.date === date), [shifts, date]);
  const todaysBreaks = useMemo(() => breaks.filter((b) => b.date === date), [breaks, date]);
  // staffId -> { checkInTime, leaveTime }
  const attendanceMap = useMemo(() => {
    const map = {};
    for (const a of attendance) {
      if (a.date === date) map[a.staffId] = { checkInTime: a.checkInTime, leaveTime: a.leaveTime };
    }
    return map;
  }, [attendance, date]);

  // 出勤するスタッフ = 本日シフトのあるスタッフ ∪ 本日予約が入っているスタッフ（並び順は staffOrder.js）
  const staffIdsToday = useMemo(
    () => boardStaffOrder({ staff, shifts: todaysShifts, records, attendance, date }),
    [staff, todaysShifts, records, attendance, date],
  );

  // スタッフごとの予約一覧 ＋ 移動ブロック ＋ シフト外（灰色）区間
  const dataByStaff = useMemo(() => {
    const dayStart = START_HOUR * 60;
    const dayEnd = END_HOUR * 60;
    const out = {};
    for (const staffId of staffIdsToday) {
      const apps = records
        .filter((r) => r.staffId === staffId && r.startTime)
        .sort((a, b) => toMin(a.startTime) - toMin(b.startTime));

      // 各予約の「メニューに設定されたインターバル（分）」をもとに移動時間を計算する。
      // 本店・本店以外の区別はせず、メニューにインターバルが設定されていれば適用される。
      // ただし連続する予約が同じ店舗（建物）であれば、その場所を離れないので移動は入れない。
      // 前後どちらのメニューのインターバルも考慮し、大きい方の時間を確保する。
      const ranges = todaysShifts
        .filter((s) => s.staffId === staffId)
        .map((s) => ({ start: toMin(s.start), end: toMin(s.end) }));

      const travels = [];
      for (let i = 0; i < apps.length; i++) {
        const cur = apps[i];
        const next = apps[i + 1];

        if (!next) {
          // その日最後の予約：終わったあと「帰りの移動」を、インターバル分そのまま確保する
          // （シフト終了時刻ギリギリまで予約が入っていても、移動は切り詰めずに表示する）
          const curEnd = toMin(cur.startTime) + totalMinutes(cur.course);
          const afterLen = intervalOf(cur);
          if (afterLen > 0) travels.push({ start: curEnd, end: curEnd + afterLen });
          continue;
        }
        const curEnd = toMin(cur.startTime) + totalMinutes(cur.course);
        const nextStart = toMin(next.startTime);
        const availableGap = nextStart - curEnd;

        // 同じ場所（建物）が続く場合は基本的に移動なし。
        // ただし1時間（STAY_GAP_LIMIT）以上空く場合は、一度本店等に戻っているとみなし、
        // 同じ場所でも移動を入れる。
        const sameBuilding = buildingOf(cur.storeId) === buildingOf(next.storeId);
        if (sameBuilding && availableGap < STAY_GAP_LIMIT) continue;

        if (availableGap <= 0) continue;

        // 「前の予約の後」（片付け等）と「次の予約の前」（準備等）は別メニュー由来の
        // 別々の時間なので、1つに合体させず両方を配置する。
        // 隙間が足りない場合は、前の予約側を優先して確保し、残りを次の予約側にあてる。
        const afterLen = Math.min(intervalOf(cur), availableGap);
        const beforeLen = Math.min(intervalOf(next), availableGap - afterLen);

        if (afterLen > 0) travels.push({ start: curEnd, end: curEnd + afterLen });
        if (beforeLen > 0) travels.push({ start: nextStart - beforeLen, end: nextStart });
      }
      // その日最初の予約：始まる前の「行きの移動」も、インターバル分そのまま確保する
      if (apps.length) {
        const first = apps[0];
        const firstStart = toMin(first.startTime);
        const beforeLen = intervalOf(first);
        if (beforeLen > 0) travels.push({ start: firstStart - beforeLen, end: firstStart });
      }

      const offDuty = computeOffDuty(ranges, dayStart, dayEnd);

      // 途中退勤した場合は、退勤時刻以降を明示的に灰色にする
      const leaveTime = attendanceMap[staffId]?.leaveTime;
      if (leaveTime) {
        const leaveMin = toMin(leaveTime);
        if (leaveMin < dayEnd) offDuty.push({ start: Math.max(leaveMin, dayStart), end: dayEnd });
      }

      const staffBreaks = todaysBreaks
        .filter((b) => b.staffId === staffId)
        .sort((a, b) => toMin(a.start) - toMin(b.start));

      out[staffId] = { apps, travels, offDuty, breaks: staffBreaks };
    }
    return out;
    // eslint-disable-next-line
  }, [staffIdsToday, records, todaysShifts, todaysBreaks, stores, attendanceMap, menus]);

  // 開始時間が未設定の予約（担当の有無に関わらず、これまでタイムボード上どこにも
  // 表示されず「見えない」まま件数だけカウントされてしまっていた）
  const noTimeApps = useMemo(() => records.filter((r) => !r.startTime), [records]);

  const unassignedApps = useMemo(
    () =>
      records
        .filter((r) => !r.staffId && r.startTime)
        .sort((a, b) => toMin(a.startTime) - toMin(b.startTime)),
    [records],
  );

  // 担当未定の予約が時間帯で重なる場合、段を分けて縦に並べる（貪欲法でレーン割り当て）
  const unassignedLaneOf = useMemo(() => {
    const map = new Map();
    const laneEnds = [];
    for (const r of unassignedApps) {
      const s = toMin(r.startTime);
      const e = s + (totalMinutes(r.course) || 60);
      let placed = false;
      for (let i = 0; i < laneEnds.length; i++) {
        if (laneEnds[i] <= s) {
          laneEnds[i] = e;
          map.set(r.id, i);
          placed = true;
          break;
        }
      }
      if (!placed) {
        laneEnds.push(e);
        map.set(r.id, laneEnds.length - 1);
      }
    }
    return { map, laneCount: laneEnds.length || 1 };
  }, [unassignedApps]);

  // 予約申請（未対応）を時間順に並べ、重なる場合は段を分ける
  const sortedBookingRequests = useMemo(
    () =>
      [...bookingRequests]
        .filter((r) => r.desiredTime)
        .sort((a, b) => toMin(a.desiredTime) - toMin(b.desiredTime)),
    [bookingRequests],
  );
  const bookingReqLaneOf = useMemo(() => {
    const map = new Map();
    const laneEnds = [];
    for (const r of sortedBookingRequests) {
      const s = toMin(r.desiredTime);
      const e = s + 60; // 予約申請はメニュー時間が分からないため仮に60分幅で表示
      let placed = false;
      for (let i = 0; i < laneEnds.length; i++) {
        if (laneEnds[i] <= s) {
          laneEnds[i] = e;
          map.set(r.id, i);
          placed = true;
          break;
        }
      }
      if (!placed) {
        laneEnds.push(e);
        map.set(r.id, laneEnds.length - 1);
      }
    }
    return { map, laneCount: laneEnds.length || 1 };
  }, [sortedBookingRequests]);

  const hours = [];
  for (let h = START_HOUR; h < END_HOUR; h++) hours.push(h);
  const totalMin = (END_HOUR - START_HOUR) * 60;
  const laneW = totalMin * MIN_W;

  // グリッド線（10分刻み）を 0〜終端まで一括生成し、最後の境界線も必ず引く
  const gridMarks = [];
  for (let m = 0; m <= totalMin; m += 10) {
    gridMarks.push({ pos: m * MIN_W, major: m % 60 === 0 });
  }

  const blockStyle = (startMin, minutes, color) => {
    const left = (startMin - START_HOUR * 60) * MIN_W;
    const width = Math.max(minutes * MIN_W - 2, 10);
    // 左が切れる予約は、文字を見えている側に寄せる
    const hidden = -left;
    const padding = hidden > 0 && hidden < width - 16 ? { paddingLeft: hidden + 4 } : {};
    return { left, width, background: color, ...padding };
  };

  const fillStyle = (startMin, endMin) => ({
    left: (startMin - START_HOUR * 60) * MIN_W,
    width: Math.max((endMin - startMin) * MIN_W, 0),
  });

  if (
    staffIdsToday.length === 0 &&
    unassignedApps.length === 0 &&
    sortedBookingRequests.length === 0
  ) {
    return (
      <div className="empty">本日出勤予定のスタッフがいません（シフトタブで登録してください）</div>
    );
  }

  return (
    <>
      {noTimeApps.length > 0 && (
        <div className="tb-notime-banner">
          <strong>⚠ 開始時間が未設定の予約（{noTimeApps.length}件）</strong>
          <span className="muted"> タップして時間を設定してください。個人別日計表には件数が含まれますが、ここには表示されていませんでした。</span>
          <div className="tb-notime-list">
            {noTimeApps.map((r) => (
              <button
                key={r.id}
                className="tb-notime-chip"
                onClick={() => onSelect?.(r)}
              >
                {r.customerName || "（お客様名未入力）"}
                {r.staffId ? `／${staffName(r.staffId)}` : "／担当未定"}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="tb-scroll">
      <div className="tb" style={{ minWidth: STAFF_COL_W + laneW + (isPC ? STAFF_COL_W : 0) }}>
        {showNowLine && (
          <div
            className="tb-now-line"
            style={{ left: STAFF_COL_W + nowLinePos }}
            title={`現在時刻 ${String(Math.floor(nowMin / 60)).padStart(2, "0")}:${String(
              nowMin % 60,
            ).padStart(2, "0")}`}
          />
        )}
        <div className="tb-hours">
          <div className="tb-bedcol" style={{ width: STAFF_COL_W, height: 33 }} />
          {hours.map((h) => (
            <div className="tb-hour" key={h} style={{ width: HOUR_W }}>
              {h}
            </div>
          ))}
          {isPC && <div className="tb-bedcol-end" style={{ width: STAFF_COL_W }} />}
        </div>

        {staffIdsToday.map((staffId) => {
          const { apps, travels, offDuty, breaks: staffBreaks } = dataByStaff[staffId] || {
            apps: [],
            travels: [],
            offDuty: [],
            breaks: [],
          };
          return (
            <div className="tb-row" key={staffId}>
              <div
                className={`tb-bed ${attendanceMap[staffId]?.checkInTime ? "" : "not-checked-in"}`}
                style={{ width: STAFF_COL_W }}
                onClick={() => onStaffClick?.(staffId)}
              >
                {attendanceMap[staffId]?.checkInTime && (
                  <span className="b-store">出勤 {attendanceMap[staffId].checkInTime}</span>
                )}
                <span className="b-name">
                  <span
                    className="b-name-dot"
                    style={{ background: staffColor(staffId, staff) }}
                  />
                  {staffName(staffId)}
                </span>
              </div>
              <div className="tb-lane" style={{ width: laneW, flex: laneFlex }}>
                <div className="tb-closed" style={fillStyle(CLOSE_MIN, END_HOUR * 60)} />
                {offDuty.map((o, i) => (
                  <div className="tb-offduty" key={`o${i}`} style={fillStyle(o.start, o.end)} />
                ))}

                {gridMarks.map((g, i) => (
                  <div
                    className={g.major ? "tb-gridline" : "tb-gridline-minor"}
                    key={i}
                    style={{ left: g.pos }}
                  />
                ))}

                {travels.map((t, i) => (
                  <div
                    className="tb-block travel"
                    key={`t${i}`}
                    style={blockStyle(t.start, t.end - t.start, undefined)}
                  >
                    移動
                  </div>
                ))}

                {staffBreaks.map((b) => (
                  <div
                    className="tb-block break"
                    key={b.id}
                    style={blockStyle(toMin(b.start), toMin(b.end) - toMin(b.start), undefined)}
                    onClick={() => onSelectBreak?.(b)}
                  >
                    休憩
                  </div>
                ))}

                {apps.map((r) => {
                  const start = toMin(r.startTime);
                  const courseMins = Number(r.course?.minutes || 0) || 60;
                  const optionMins = Number(r.course?.optionMinutes || 0);
                  const courseColor =
                    courseColorHex(r.course?.color) || staffColor(r.staffId, staff);
                  const optionColor = courseColorHex(r.course?.optionColor) || courseColor;
                  const extensionMins = Number(r.course?.extensionMinutes || 0);
                  const extensionColor = courseColorHex(r.course?.extensionColor) || courseColor;
                  const courseLbl = courseOnlyBoardLabel(r.course);
                  const optionLbl = optionLabel(r.course);
                  const extensionLbl = extensionLabel(r.course);
                  const dragStyle = dragTransform(r.id);
                  return [
                    <div
                      className="tb-block"
                      key={`${r.id}-c`}
                      style={{ ...blockStyle(start, courseMins, courseColor), zIndex: 3, ...dragStyle }}
                      onPointerDown={(e) => handleBlockPointerDown(e, r)}
                      onPointerMove={handleBlockPointerMove}
                      onPointerUp={handleBlockPointerUp}
                      onPointerCancel={handleBlockPointerUp}
                    >
                      <div className="bl-course has-badges">
                        {r.malePreferred && (
                          <span className="bl-pref-badge male" title="男性希望">
                            男
                          </span>
                        )}
                        {r.femalePreferred && (
                          <span className="bl-pref-badge female" title="女性希望">
                            女
                          </span>
                        )}
                        {r.pregnancy && (
                          <span className="bl-pregnancy-badge" title="妊婦">
                            妊
                          </span>
                        )}
                        {r.nominate && (
                          <span className="bl-nominate-badge" title="指名あり">
                            指
                          </span>
                        )}
                        {r.note?.trim() && (
                          <span className="bl-special-badge" title={r.note}>
                            特
                          </span>
                        )}
                        {r.email && !r.confirmEmailSentAt && (
                          <span className="bl-unsent-badge" title="確定メール未送信">
                            未
                          </span>
                        )}
                        {r.confirmEmailSentAt && (
                          <span className="bl-sent-badge" title={`確定メール送信済み：${new Date(r.confirmEmailSentAt).toLocaleString("ja-JP")}`}>
                            メ済
                          </span>
                        )}
                        {r.paid && (
                          <span className="bl-paid-badge" title="支払い済み">
                            💴済
                          </span>
                        )}
                        <span className="bl-label">{courseLbl}</span>
                      </div>
                      <div className="bl-name">
                        {r.customerName}様
                        {r.calledAt && (
                          <span
                            className="bl-called-badge"
                            title={`電話連絡済み：${new Date(r.calledAt).toLocaleString("ja-JP")}`}
                          >
                            📞済
                          </span>
                        )}
                      </div>
                    </div>,
                    optionMins > 0 && (
                      <div
                        className="tb-block"
                        key={`${r.id}-o`}
                        style={{
                          ...blockStyle(start + courseMins, optionMins, optionColor),
                          ...dragStyle,
                        }}
                        onPointerDown={(e) => handleBlockPointerDown(e, r)}
                        onPointerMove={handleBlockPointerMove}
                        onPointerUp={handleBlockPointerUp}
                        onPointerCancel={handleBlockPointerUp}
                      >
                        <div className="bl-course">{optionLbl}</div>
                      </div>
                    ),
                    extensionMins > 0 && (
                      <div
                        className="tb-block"
                        key={`${r.id}-e`}
                        style={{
                          ...blockStyle(
                            start + courseMins + optionMins,
                            extensionMins,
                            extensionColor,
                          ),
                          ...dragStyle,
                        }}
                        onPointerDown={(e) => handleBlockPointerDown(e, r)}
                        onPointerMove={handleBlockPointerMove}
                        onPointerUp={handleBlockPointerUp}
                        onPointerCancel={handleBlockPointerUp}
                      >
                        <div className="bl-course">{extensionLbl}</div>
                      </div>
                    ),
                  ];
                })}
              </div>
              {isPC && (
                <div
                  className={`tb-bed tb-bed-end ${attendanceMap[staffId]?.checkInTime ? "" : "not-checked-in"}`}
                  style={{ width: STAFF_COL_W }}
                  onClick={() => onStaffClick?.(staffId)}
                >
                  <span className="b-name">
                    <span className="b-name-dot" style={{ background: staffColor(staffId, staff) }} />
                    {staffName(staffId)}
                  </span>
                </div>
              )}
            </div>
          );
        })}

        {unassignedApps.length > 0 && (
          <div className="tb-row" style={{ height: ROW_H * unassignedLaneOf.laneCount }}>
            <div className="tb-bed" style={{ width: STAFF_COL_W }}>
              <span className="b-name muted">未定</span>
            </div>
            <div className="tb-lane" style={{ width: laneW, flex: laneFlex }}>
              <div className="tb-closed" style={fillStyle(CLOSE_MIN, END_HOUR * 60)} />
              {gridMarks.map((g, i) => (
                <div
                  className={g.major ? "tb-gridline" : "tb-gridline-minor"}
                  key={i}
                  style={{ left: g.pos }}
                />
              ))}

              {unassignedApps.map((r) => {
                const start = toMin(r.startTime);
                const courseMins = Number(r.course?.minutes || 0) || 60;
                const optionMins = Number(r.course?.optionMinutes || 0);
                const courseColor =
                  courseColorHex(r.course?.color) || staffColor(r.staffId, staff);
                const optionColor = courseColorHex(r.course?.optionColor) || courseColor;
                const extensionMins = Number(r.course?.extensionMinutes || 0);
                const extensionColor = courseColorHex(r.course?.extensionColor) || courseColor;
                const courseLbl = courseOnlyBoardLabel(r.course);
                const optionLbl = optionLabel(r.course);
                const extensionLbl = extensionLabel(r.course);
                const lane = unassignedLaneOf.map.get(r.id) || 0;
                const laneStyle = { top: lane * ROW_H + 4, height: ROW_H - 8 };
                const dragStyle = dragTransform(r.id);
                return [
                  <div
                    className="tb-block"
                    key={`${r.id}-c`}
                    style={{
                      ...blockStyle(start, courseMins, courseColor),
                      ...laneStyle,
                      zIndex: 3,
                      ...dragStyle,
                    }}
                    onPointerDown={(e) => handleBlockPointerDown(e, r)}
                    onPointerMove={handleBlockPointerMove}
                    onPointerUp={handleBlockPointerUp}
                    onPointerCancel={handleBlockPointerUp}
                  >
                    <div className="bl-course has-badges">
                      {r.malePreferred && (
                        <span className="bl-pref-badge male" title="男性希望">
                          男
                        </span>
                      )}
                      {r.femalePreferred && (
                        <span className="bl-pref-badge female" title="女性希望">
                          女
                        </span>
                      )}
                      {r.pregnancy && (
                        <span className="bl-pregnancy-badge" title="妊婦">
                          妊
                        </span>
                      )}
                      {r.nominate && (
                        <span className="bl-nominate-badge" title="指名あり">
                          指
                        </span>
                      )}
                      {r.note?.trim() && (
                        <span className="bl-special-badge" title={r.note}>
                          特
                        </span>
                      )}
                      {r.email && !r.confirmEmailSentAt && (
                        <span className="bl-unsent-badge" title="確定メール未送信">
                          未
                        </span>
                      )}
                      {r.confirmEmailSentAt && (
                        <span
                          className="bl-sent-badge"
                          title={`確定メール送信済み：${new Date(r.confirmEmailSentAt).toLocaleString("ja-JP")}`}
                        >
                          メ済
                        </span>
                      )}
                      {r.paid && (
                        <span className="bl-paid-badge" title="支払い済み">
                          💴済
                        </span>
                      )}
                      <span className="bl-label">{courseLbl}</span>
                    </div>
                    <div className="bl-name">
                      {r.customerName}様
                      {r.calledAt && (
                        <span
                          className="bl-called-badge"
                          title={`電話連絡済み：${new Date(r.calledAt).toLocaleString("ja-JP")}`}
                        >
                          📞済
                        </span>
                      )}
                    </div>
                  </div>,
                  optionMins > 0 && (
                    <div
                      className="tb-block"
                      key={`${r.id}-o`}
                      style={{
                        ...blockStyle(start + courseMins, optionMins, optionColor),
                        ...laneStyle,
                        ...dragStyle,
                      }}
                      onPointerDown={(e) => handleBlockPointerDown(e, r)}
                      onPointerMove={handleBlockPointerMove}
                      onPointerUp={handleBlockPointerUp}
                      onPointerCancel={handleBlockPointerUp}
                    >
                      <div className="bl-course">{optionLbl}</div>
                    </div>
                  ),
                  extensionMins > 0 && (
                    <div
                      className="tb-block"
                      key={`${r.id}-e`}
                      style={{
                        ...blockStyle(
                          start + courseMins + optionMins,
                          extensionMins,
                          extensionColor,
                        ),
                        ...laneStyle,
                        ...dragStyle,
                      }}
                      onPointerDown={(e) => handleBlockPointerDown(e, r)}
                      onPointerMove={handleBlockPointerMove}
                      onPointerUp={handleBlockPointerUp}
                      onPointerCancel={handleBlockPointerUp}
                    >
                      <div className="bl-course">{extensionLbl}</div>
                    </div>
                  ),
                ];
              })}
            </div>
            {isPC && (
              <div className="tb-bed tb-bed-end" style={{ width: STAFF_COL_W }}>
                <span className="b-name muted">未定</span>
              </div>
            )}
          </div>
        )}

        {sortedBookingRequests.length > 0 && (
          <div
            className="tb-row tb-row-bookingreq"
            style={{ height: ROW_H * bookingReqLaneOf.laneCount }}
          >
            <div className="tb-bed" style={{ width: STAFF_COL_W }}>
              <span className="b-name muted">予約申請</span>
            </div>
            <div className="tb-lane" style={{ width: laneW, flex: laneFlex }}>
              <div className="tb-closed" style={fillStyle(CLOSE_MIN, END_HOUR * 60)} />
              {gridMarks.map((g, i) => (
                <div
                  className={g.major ? "tb-gridline" : "tb-gridline-minor"}
                  key={i}
                  style={{ left: g.pos }}
                />
              ))}

              {sortedBookingRequests.map((r) => {
                const start = toMin(r.desiredTime);
                const lane = bookingReqLaneOf.map.get(r.id) || 0;
                const laneStyle = { top: lane * ROW_H + 4, height: ROW_H - 8 };
                const dragStyle = dragTransform(r.id);
                return (
                  <div
                    className="tb-block tb-block-bookingreq"
                    key={r.id}
                    style={{ ...blockStyle(start, 60, "#d9822b"), ...laneStyle, ...dragStyle }}
                    onPointerDown={(e) => handleBlockPointerDown(e, r, "bookingReq")}
                    onPointerMove={handleBlockPointerMove}
                    onPointerUp={handleBlockPointerUp}
                    onPointerCancel={handleBlockPointerUp}
                  >
                    <div className="bl-course">申請 {r.menu || ""}</div>
                    <div className="bl-name">{r.name}様</div>
                  </div>
                );
              })}
            </div>
            {isPC && (
              <div className="tb-bed tb-bed-end" style={{ width: STAFF_COL_W }}>
                <span className="b-name muted">予約申請</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
    </>
  );
}
