import { redis } from "./_redis.js";

// 予約ページの完了画面に出す「電話のお願い」。マッサージと占いで別々に持つ。
const KEY = "booking:notice";
const DEFAULT = {
  title: "メールが届かない時はお電話を",
  body: "ご予約完了後すぐに、確認メールをお送りします。迷惑メールに振り分けられるなどで届かないことがあります。迷惑メールフォルダもご確認のうえ、届いていない場合はお手数ですがお電話にてご連絡ください。",
  phone: "内線 5791 ／ 外線 0977-23-7718",
};
const TYPES = ["massage", "fortune"];

// 空欄の項目は最初の文面に戻す
const clean = (v = {}) =>
  Object.fromEntries(
    Object.entries(DEFAULT).map(([k, def]) => [k, String(v[k] || "").trim().slice(0, 500) || def]),
  );

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const data = (await redis.get(KEY)) || {};
    if (req.method === "POST") {
      const { type, ...fields } = req.body || {};
      if (!TYPES.includes(type)) return res.status(400).json({ error: "type が不正です" });
      data[type] = clean(fields);
      await redis.set(KEY, data);
    } else if (req.method !== "GET") {
      return res.status(405).end();
    }
    return res.json(Object.fromEntries(TYPES.map((t) => [t, clean(data[t])])));
  } catch (e) {
    return res.status(500).json({ error: String(e?.message || e) });
  }
}
