import { redis } from "./_redis.js";
import { deleteItem, listAll, saveItem } from "./_redis.js";
import { sendLineMessage } from "./_line.js";
import { sendEmail } from "./_email.js";
import { sendPushToAll } from "./_push.js";
import { fillTemplate, detailsBlockFor, emailTemplate } from "./_emailTemplates.js";

const NS = "bookingRequests";
const NOTIFY_KEY = "notify:config";
const BOOKING_STOP_KEY = "booking:stop";

// Vercelのサーバーは基本的にUTCで動作するため、日本時間での「今日」を明示的に計算する。
function todayStrJST() {
  const jst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return `${jst.getUTCFullYear()}-${String(jst.getUTCMonth() + 1).padStart(2, "0")}-${String(
    jst.getUTCDate(),
  ).padStart(2, "0")}`;
}

// ネット予約が一時停止されていないかをサーバー側でも必ず確認する。
// （画面側の表示切り替えだけだと、停止前に開いたままのページから送信されてしまう可能性があるため）
async function isBookingStoppedToday(key) {
  const data = (await redis.get(BOOKING_STOP_KEY)) || {};
  return data[key] === todayStrJST();
}
// 予約申請を「対応済み」にした際の確定メール自動送信は、誤操作事故防止のため一旦オフ。
// 確定メールはタイムボードの「確定メールを送る」ボタンからの人力送信のみに統一する。
const AUTO_DONE_EMAIL_ENABLED = false;

// マッサージは店舗が複数（パレス/宙館/Ceada）あるため実際の店舗名を引く。
// 占いは「杉の泉」の1拠点のみなので固定文字列でよい。
async function storeNameFor(r) {
  if (r.type !== "massage") return "杉の泉";
  if (!r.storeId) return "";
  try {
    const stores = await listAll("store");
    return stores.find((s) => s.id === r.storeId)?.name || "";
  } catch {
    return "";
  }
}

function lineTextFor(r, storeName) {
  if (r.type === "massage") {
    return [
      "【新規予約申請（マッサージ）】",
      `店舗: ${storeName || "-"}`,
      `希望日時: ${r.desiredDate || "-"} ${r.desiredTime || ""}`,
      `お名前: ${r.name || "-"}`,
      `お電話番号: ${r.phone || "-"}`,
      `メールアドレス: ${r.email || "-"}`,
      `宿泊棟: ${r.stayBuilding || "-"}`,
      `お部屋番号: ${r.room || "-"}`,
      `メニュー: ${r.menu || "-"}`,
      `オプション: ${r.option || "なし"}`,
      `金額: ${r.price || "-"}`,
    ].join("\n");
  }
  return [
    "【新規予約申請（占い）】",
    `店舗: ${storeName || "杉の泉"}`,
    `コース: ${r.course || "-"}`,
    `希望日時: ${r.desiredDate || "-"} ${r.desiredTime || ""}`,
    `お名前: ${r.name || "-"}`,
    `お電話番号: ${r.phone || "-"}`,
    `メールアドレス: ${r.email || "-"}`,
    `宿泊棟: ${r.stayBuilding || "-"}`,
    `お部屋番号: ${r.room || "-"}`,
    `人数: ${r.people || "-"}`,
  ].join("\n");
}

function confirmEmailSubject(r, config) {
  return emailTemplate(config, "confirm", r.type !== "massage").subject;
}
function confirmEmailText(r, config, storeName) {
  return fillTemplate(emailTemplate(config, "confirm", r.type !== "massage").body, {
    name: r.name || "お客様",
    store: storeName || "-",
    desiredDate: r.desiredDate || "-",
    desiredTime: r.desiredTime || "",
    details: detailsBlockFor(r),
  });
}

function doneEmailSubject(r, config) {
  return emailTemplate(config, "done", r.type !== "massage").subject;
}
function doneEmailText(r, config, storeName) {
  return fillTemplate(emailTemplate(config, "done", r.type !== "massage").body, {
    name: r.name || "お客様",
    store: storeName || "-",
    desiredDate: r.desiredDate || "-",
    desiredTime: r.desiredTime || "",
    details: detailsBlockFor(r),
  });
}

// LINE通知・メール送信は失敗しても予約申請の保存自体は成功させる（通知はベストエフォート）
async function notifyOnCreate(saved, config) {
  const storeName = await storeNameFor(saved);
  try {
    const groupId = saved.type === "massage" ? config.massageGroupId : config.fortuneGroupId;
    if (config.lineBookingEnabled !== false && config.lineToken && groupId) {
      await sendLineMessage(config.lineToken, groupId, lineTextFor(saved, storeName));
    }
  } catch (e) {
    console.error("LINE通知（新規申請）失敗", e);
  }
  try {
    const title =
      saved.type === "massage" ? "新規予約申請（マッサージ）" : "新規予約申請（占い）";
    const time = saved.desiredTime ? `${saved.desiredTime}〜` : "時間未定";
    const storePart = storeName ? `［${storeName}］` : "";
    const body = `${storePart}${saved.desiredDate || ""} ${time} ${saved.name || ""}様`;
    await sendPushToAll(title, body, "/");
  } catch (e) {
    console.error("アプリ通知（新規申請）失敗", e);
  }
  try {
    if (saved.email && config.resendApiKey) {
      await sendEmail(
        config.resendApiKey,
        config.resendFromEmail,
        saved.email,
        confirmEmailSubject(saved, config),
        confirmEmailText(saved, config, storeName),
      );
    }
  } catch (e) {
    console.error("確認メール送信失敗", e);
  }
}

async function notifyOnDone(saved, config) {
  const storeName = await storeNameFor(saved);
  try {
    if (saved.email && config.resendApiKey) {
      await sendEmail(
        config.resendApiKey,
        config.resendFromEmail,
        saved.email,
        doneEmailSubject(saved, config),
        doneEmailText(saved, config, storeName),
      );
    }
  } catch (e) {
    console.error("確定メール送信失敗", e);
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      // 通知用：一番新しい申請のIDだけを返す（数秒おきに確認するので、一覧は読まずに軽くする）
      if (req.query?.latest) {
        return res.json({ latest: (await redis.lindex(`${NS}:ids`, -1)) || "" });
      }
      const list = await listAll(NS);
      // 新しいものが上に来るよう作成日時の降順で返す
      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      return res.json(list);
    }
    if (req.method === "POST") {
      const body = req.body || {};
      const isNew = !body.id;

      if (isNew) {
        const stopKey = body.type === "fortune" ? "fortune" : body.storeId || "";
        if (stopKey && (await isBookingStoppedToday(stopKey))) {
          return res
            .status(409)
            .json({ error: "ただいまネット予約を一時停止しております。お電話にてお問い合わせください。" });
        }
      }

      const previous = isNew ? null : await redis.get(`${NS}:${body.id}`);

      const data = {
        ...body,
        status: body.status || "new",
        createdAt: body.createdAt || new Date().toISOString(),
      };
      const saved = await saveItem(NS, data);

      const config = (await redis.get(NOTIFY_KEY)) || {};
      if (isNew) {
        await notifyOnCreate(saved, config);
      } else if (AUTO_DONE_EMAIL_ENABLED && previous && previous.status !== "done" && saved.status === "done") {
        // 「対応済みにする」は受け入れ操作（ドラッグでの受入含む）でも自動的にtrueになるため、
        // 誤操作でお客様にメールが飛ぶ事故を防ぐ目的で、この自動送信は現在オフにしている。
        // 確定メールはタイムボードの「確定メールを送る」ボタンから人力で送る運用。
        await notifyOnDone(saved, config);
      }

      return res.json(saved);
    }
    if (req.method === "DELETE") {
      await deleteItem(NS, req.query.id);
      return res.status(204).end();
    }
    return res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: String(e?.message || e) });
  }
}
