import { redis } from "./_redis.js";

const KEY = "payroll:commissionRates";
// 新しい歩合率が始まる日（この日の受付から「切替後」の率を使う）
const DEFAULT_SWITCH_DATE = "2027-01-19";

function emptyConfig() {
  return {
    bodyRecess: {
      base: { until11: 55, from11to15: 50, from15to23: 45 },
      earlyLeave: { until11: 55, from11to15: 45, from15to23: 40 },
    },
    ceada: {
      base: { until11: 50, from11to15: 50, from15to23: 45 },
      earlyLeave: { until11: 50, from11to15: 45, from15to23: 40 },
    },
  };
}

// bodyRecess / ceada が「切替日の前」、after が「切替日から」の率。
// 切替後の率がまだ保存されていない間は、切替前と同じ値にする。
function normalize(data) {
  const empty = emptyConfig();
  const before = {
    bodyRecess: { ...empty.bodyRecess, ...data?.bodyRecess },
    ceada: { ...empty.ceada, ...data?.ceada },
  };
  return {
    switchDate: data?.switchDate || DEFAULT_SWITCH_DATE,
    ...before,
    after: {
      bodyRecess: { ...before.bodyRecess, ...data?.after?.bodyRecess },
      ceada: { ...before.ceada, ...data?.after?.ceada },
    },
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") return res.json(normalize(await redis.get(KEY)));
    if (req.method === "POST") {
      const saved = await redis.get(KEY);
      const body = req.body || {};
      // 古い画面からの保存で、切替日と切替後の率が消えないように引き継ぐ
      const data = normalize({
        ...body,
        switchDate: body.switchDate || saved?.switchDate,
        after: body.after || saved?.after,
      });
      await redis.set(KEY, data);
      return res.json(data);
    }
    return res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: String(e?.message || e) });
  }
}
