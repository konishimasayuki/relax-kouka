import { redis } from "./_redis.js";

// 給料の「出勤補填」（手入力）。スタッフ×月ごとに、"表のグループ:日" => 金額 で保存する。
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const src = req.method === "GET" ? req.query : req.body || {};
    const { staffId, month } = src;
    if (!staffId || !/^\d{4}-\d{2}$/.test(month || "")) {
      return res.status(400).json({ error: "staffId と month が必要です" });
    }
    const key = `payrollextra:${staffId}:${month}`;
    if (req.method === "POST") {
      const { group, day, amount } = src;
      if (!group || !day) return res.status(400).json({ error: "group と day が必要です" });
      const field = `${group}:${day}`;
      const value = Math.round(Number(amount) || 0);
      if (value) await redis.hset(key, { [field]: value });
      else await redis.hdel(key, field);
    } else if (req.method !== "GET") {
      return res.status(405).end();
    }
    return res.json((await redis.hgetall(key)) || {});
  } catch (e) {
    return res.status(500).json({ error: String(e?.message || e) });
  }
}
