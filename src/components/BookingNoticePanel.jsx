import { useEffect, useState } from "react";
import { api } from "../api.js";

const TYPES = [
  { key: "massage", label: "マッサージ" },
  { key: "fortune", label: "占い（杉の泉）" },
];

/** 予約ページの完了画面に出す「電話のお願い」の編集欄 */
export default function BookingNoticePanel() {
  const [data, setData] = useState(null);
  const [type, setType] = useState("massage");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .bookingNotice()
      .then(setData)
      .catch((e) => setMessage(`読み込めませんでした: ${e.message}`));
  }, []);

  const current = data?.[type];
  const update = (patch) => {
    setData({ ...data, [type]: { ...current, ...patch } });
    setMessage("");
  };

  const save = async (fields, done) => {
    setBusy(true);
    try {
      const saved = await api.saveBookingNotice({ type, ...fields });
      // 保存していない方の入力中の内容は残す
      setData((prev) => ({ ...(prev || saved), [type]: saved[type] }));
      setMessage(done);
    } catch (e) {
      setMessage(`保存できませんでした: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h3 style={{ fontSize: 15, margin: "0 0 4px" }}>予約完了画面の「電話のお願い」</h3>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
        予約ページで予約を送った直後の画面に表示される文面です。
      </p>
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        {TYPES.map((t) => (
          <button
            key={t.key}
            className={type === t.key ? "btn sm" : "btn sm gray"}
            onClick={() => {
              setType(t.key);
              setMessage("");
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {current && (
        <>
          <div className="field">
            <label>見出し</label>
            <input value={current.title} onChange={(e) => update({ title: e.target.value })} />
          </div>
          <div className="field">
            <label>本文</label>
            <textarea
              rows={5}
              value={current.body}
              onChange={(e) => update({ body: e.target.value })}
            />
          </div>
          <div className="field">
            <label>電話番号（番号の部分は、お客様がタップすると電話できます）</label>
            <input value={current.phone} onChange={(e) => update({ phone: e.target.value })} />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn" disabled={busy} onClick={() => save(current, "保存しました")}>
              保存
            </button>
            <button
              className="btn gray"
              disabled={busy}
              onClick={() => {
                if (window.confirm("最初の文面に戻しますか？")) save({}, "最初の文面に戻しました");
              }}
            >
              最初の文面に戻す
            </button>
          </div>
        </>
      )}
      {message && <p style={{ fontSize: 12.5, fontWeight: 700 }}>{message}</p>}
    </div>
  );
}
