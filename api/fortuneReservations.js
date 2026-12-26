import { deleteItem, listAll, redis, saveItem } from "./_redis.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const date = req.query.date || (req.body && req.body.date);
    if (!date) return res.status(400).json({ error: "date required" });
    const ns = `fortunereservation:${date}`;

    if (req.method === "GET") return res.json(await listAll(ns));
    if (req.method === "POST") {
      const { movedFrom, ...body } = req.body || {};
      const saved = await saveItem(ns, { ...body, date });
      // 施術日を変えた時：予約は日付ごとに保存しているので、新しい日の一覧に登録してから元の日の分を消す
      // （saveItemは新規の時しか一覧に登録しないため、ここで登録する）
      if (movedFrom && movedFrom !== date) {
        const ids = (await redis.lrange(`${ns}:ids`, 0, -1)) || [];
        if (!ids.includes(saved.id)) await redis.rpush(`${ns}:ids`, saved.id);
        await deleteItem(`fortunereservation:${movedFrom}`, saved.id);
      }
      return res.json(saved);
    }
    if (req.method === "DELETE") {
      await deleteItem(ns, req.query.id);
      return res.status(204).end();
    }
    return res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: String(e?.message || e) });
  }
}
