import { useState } from "react";
import { VOLUMES, isPC, loadSoundSetting, playChime, saveSoundSetting } from "../sound.js";

/** 通知設定ページの「予約の通知音」欄（パソコンのみ表示） */
export default function SoundSettingCard() {
  const [setting, setSetting] = useState(loadSoundSetting);
  const [result, setResult] = useState("");
  if (!isPC()) return null;

  const update = (patch) => {
    const next = { ...setting, ...patch };
    setSetting(next);
    saveSoundSetting(next);
  };
  const test = async () => {
    const ok = await playChime();
    setResult(
      ok
        ? "音を鳴らしました。聞こえない場合は、パソコンの音量とスピーカーを確認してください。"
        : "このブラウザでは音を出せませんでした。",
    );
  };

  return (
    <div className="card">
      <h3 style={{ fontSize: 15, margin: "0 0 4px" }}>予約の通知音（パソコン）</h3>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
        ネット予約が入ると、チャイムと画面右上の表示でお知らせします。
      </p>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700 }}>
        <input
          type="checkbox"
          style={{ width: "auto" }}
          checked={setting.on}
          onChange={(e) => update({ on: e.target.checked })}
        />
        通知音を鳴らす
      </label>
      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0" }}>
        <span>音量</span>
        {VOLUMES.map((v) => (
          <button
            key={v.key}
            className={`btn ${setting.volume === v.key ? "" : "gray"}`}
            onClick={() => update({ volume: v.key })}
          >
            {v.label}
          </button>
        ))}
      </div>
      <button className="btn" onClick={test}>
        🔊 通知音テスト
      </button>
      {result && <p style={{ fontSize: 12.5 }}>{result}</p>}
      <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>
        このシステムの画面を開いている間だけ鳴ります（最大1分ほど遅れることがあります）。
        パソコンの起動や画面の再読み込みのあとは、画面を一度クリックしてください。
      </p>
    </div>
  );
}
