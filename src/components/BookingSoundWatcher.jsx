import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { loadSession } from "../session.js";
import {
  PC_QUERY,
  loadSoundSetting,
  playChime,
  readCookie,
  unlockSound,
  writeCookie,
} from "../sound.js";

const CHECK_MS = 4000;
const CHIMED_COOKIE = "relax_chimed"; // 別ウィンドウと二重に鳴らさないための目印

// ログイン中の人に関係する予約申請だけを対象にする
function isMine(r) {
  const s = loadSession();
  if (!s) return false;
  if (s.role === "fortune") return r.type === "fortune";
  if (s.role === "staff" && !s.isAdmin) return r.type === "massage";
  return true;
}

/** パソコンで開いている間、ネット予約が新しく入ったら通知音と画面表示で知らせる */
export default function BookingSoundWatcher() {
  const knownRef = useRef(null);
  const latestRef = useRef(""); // 確認済みの一番新しい申請ID
  const [notice, setNotice] = useState(null); // { lines: string[], muted: boolean }

  useEffect(() => {
    if (!window.matchMedia(PC_QUERY).matches) return;
    let alive = true;
    let checking = false; // 通信が遅い時に確認が重ならないようにする
    const fetchNew = async () => {
      let list;
      let latest;
      try {
        ({ latest } = await api.latestBookingRequest());
        // 新しい申請が無ければ、一覧は読まない
        if (knownRef.current && latest === latestRef.current) return;
        list = await api.bookingRequests();
      } catch {
        return;
      }
      if (!alive || !Array.isArray(list)) return;
      // 保存の途中で一覧にまだ出ていない時は、次の回にもう一度読む
      if (!latest || list.some((r) => r.id === latest)) latestRef.current = latest;
      // 開いた直後にある分は「確認済み」とみなして鳴らさない
      if (!knownRef.current) {
        knownRef.current = new Set(list.map((r) => r.id));
        return;
      }
      const fresh = list.filter(
        (r) => !knownRef.current.has(r.id) && r.status === "new" && isMine(r),
      );
      for (const r of list) knownRef.current.add(r.id);
      if (!fresh.length) return;

      const lines = fresh.map(
        (r) =>
          `${r.type === "fortune" ? "占い" : "マッサージ"}　${r.desiredDate || ""} ${r.desiredTime || ""}　${r.name || ""}様`,
      );
      let muted = false;
      const newest = fresh.map((r) => r.createdAt || "").sort().pop();
      if (loadSoundSetting().on && newest > readCookie(CHIMED_COOKIE)) {
        writeCookie(CHIMED_COOKIE, newest);
        muted = !(await playChime());
      }
      setNotice((prev) => ({ lines: [...(prev?.lines || []), ...lines], muted }));
      // タイムボードの予約申請も、お知らせと同時に表示させる
      window.dispatchEvent(new Event("relax:new-booking"));
    };
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        await fetchNew();
      } finally {
        checking = false;
      }
    };

    window.addEventListener("pointerdown", unlockSound);
    window.addEventListener("keydown", unlockSound);
    check();
    const timer = setInterval(check, CHECK_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("pointerdown", unlockSound);
      window.removeEventListener("keydown", unlockSound);
    };
  }, []);

  if (!notice) return null;
  return (
    <div className="booking-toast" role="alert">
      <strong>🔔 新しい予約申請があります</strong>
      {notice.lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
      {notice.muted && (
        <div className="booking-toast-muted">
          音を出せませんでした。画面を一度クリックすると、次から鳴ります。
        </div>
      )}
      <button className="btn" onClick={() => setNotice(null)}>
        確認した
      </button>
    </div>
  );
}
