import { useState } from "react";
import { PAYMENTS, api, sortByOrder, staffDisplayName } from "../api.js";
import TimeInput10, { EARLY_HOURS } from "./TimeInput10.jsx";
import { overlayClose } from "../modalUtils.js";
import { sortStaff } from "../staffOrder.js";

function emptyForm(date, storeId) {
  return {
    id: "",
    date: date || "",
    storeId: storeId || "",
    bed: "",
    customerName: "",
    gender: "女",
    course: {
      menuId: "",
      name: "",
      displayName: "",
      minutes: "",
      color: "",
      intervalMin: 0,
      freeText: "",
      optionId: "",
      optionName: "",
      optionDisplayName: "",
      optionMinutes: "",
      optionColor: "",
      couponId: "",
      couponName: "",
      couponDiscount: 0,
      extensionId: "",
      extensionName: "",
      extensionDisplayName: "",
      extensionMinutes: "",
      extensionColor: "",
    },
    nominate: false,
    catchCheck: false,
    paid: false,
    pregnancy: false,
    femalePreferred: false,
    malePreferred: false,
    staffId: "",
    startTime: "",
    payment: "現金",
    paymentNote: "",
    receptionist: "",
    stayBuilding: "",
    room: "",
    phone: "",
    email: "",
    amount: 0,
    note: "",
  };
}

/**
 * 新規受付登録モーダル。
 * props: date, stores, staff, menus, options, coupons, extensions, workingStaffIds(Set), onClose(), onSaved(record)
 */
export default function NewReceptionModal({
  date,
  stores,
  staff,
  menus,
  options,
  coupons = [],
  extensions = [],
  workingStaffIds,
  staffOrder,
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(() => emptyForm(date, stores[0]?.id));
  const [busy, setBusy] = useState(false);

  const menusFor = () => sortByOrder(menus.filter((m) => m.storeId === form.storeId));
  const optionsFor = () => sortByOrder(options.filter((o) => o.storeId === form.storeId));
  const extensionsFor = () => sortByOrder(extensions.filter((e) => e.storeId === form.storeId));
  const assignable = sortStaff(staff, staffOrder).filter((s) => s.active && workingStaffIds.has(s.id));

  // コース料金＋オプション料金－クーポン割引額（0円未満にはしない）
  const computeAmount = (menuId, optionId, couponId, extensionId) => {
    const menuPrice = menus.find((m) => m.id === menuId)?.price || 0;
    const optionPrice = options.find((o) => o.id === optionId)?.price || 0;
    const extensionPrice = extensions.find((e) => e.id === extensionId)?.price || 0;
    const discount = coupons.find((c) => c.id === couponId)?.discountAmount || 0;
    return Math.max(0, menuPrice + optionPrice + extensionPrice - discount);
  };

  const changeStore = (storeId) => {
    setForm({
      ...form,
      storeId,
      course: {
        menuId: "",
        name: "",
        displayName: "",
        minutes: "",
        color: "",
        freeText: "",
        optionId: "",
        optionName: "",
        optionDisplayName: "",
        optionMinutes: "",
        optionColor: "",
        couponId: "",
        couponName: "",
        couponDiscount: 0,
        extensionId: "",
        extensionName: "",
        extensionDisplayName: "",
        extensionMinutes: "",
        extensionColor: "",
      },
    });
  };

  const selectMenu = (menuId) => {
    const m = menusFor().find((x) => x.id === menuId);
    if (!m) {
      setForm({
        ...form,
        course: {
          ...form.course,
          menuId: "",
          name: "",
          displayName: "",
          minutes: "",
          color: "",
          intervalMin: 0,
        },
        amount: computeAmount("", form.course.optionId, form.course.couponId, form.course.extensionId),
      });
      return;
    }
    setForm({
      ...form,
      course: {
        ...form.course,
        menuId: m.id,
        name: m.name,
        displayName: m.displayName,
        minutes: m.minutes,
        color: m.color,
        intervalMin: m.interval ?? 0,
      },
      amount: computeAmount(m.id, form.course.optionId, form.course.couponId, form.course.extensionId),
    });
  };

  const selectOption = (optionId) => {
    const o = optionsFor().find((x) => x.id === optionId);
    if (!o) {
      setForm({
        ...form,
        course: {
          ...form.course,
          optionId: "",
          optionName: "",
          optionDisplayName: "",
          optionMinutes: "",
          optionColor: "",
        },
        amount: computeAmount(form.course.menuId, "", form.course.couponId, form.course.extensionId),
      });
      return;
    }
    setForm({
      ...form,
      course: {
        ...form.course,
        optionId: o.id,
        optionName: o.name,
        optionDisplayName: o.displayName,
        optionMinutes: o.minutes,
        optionColor: o.color,
      },
      amount: computeAmount(form.course.menuId, o.id, form.course.couponId, form.course.extensionId),
    });
  };

  const selectCoupon = (couponId) => {
    const c = coupons.find((x) => x.id === couponId);
    if (!c) {
      setForm({
        ...form,
        course: { ...form.course, couponId: "", couponName: "", couponDiscount: 0 },
        amount: computeAmount(form.course.menuId, form.course.optionId, "", form.course.extensionId),
      });
      return;
    }
    setForm({
      ...form,
      course: { ...form.course, couponId: c.id, couponName: c.name, couponDiscount: c.discountAmount },
      amount: computeAmount(form.course.menuId, form.course.optionId, c.id, form.course.extensionId),
    });
  };

  const selectExtension = (extensionId) => {
    const e = extensionsFor().find((x) => x.id === extensionId);
    if (!e) {
      setForm({
        ...form,
        course: {
          ...form.course,
          extensionId: "",
          extensionName: "",
          extensionDisplayName: "",
          extensionMinutes: "",
          extensionColor: "",
        },
        amount: computeAmount(form.course.menuId, form.course.optionId, form.course.couponId, ""),
      });
      return;
    }
    setForm({
      ...form,
      course: {
        ...form.course,
        extensionId: e.id,
        extensionName: e.name,
        extensionDisplayName: e.displayName,
        extensionMinutes: e.minutes,
        extensionColor: e.color,
      },
      amount: computeAmount(form.course.menuId, form.course.optionId, form.course.couponId, e.id),
    });
  };

  const save = async () => {
    if (!form.customerName.trim()) return alert("お客様名を入力してください");
    setBusy(true);
    try {
      const saved = await api.saveReception(form);
      onSaved(saved);
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const totalMin =
    Number(form.course.minutes || 0) +
    Number(form.course.optionMinutes || 0) +
    Number(form.course.extensionMinutes || 0);

  return (
    <div className="modal-overlay" onClick={overlayClose(onClose)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>新規受付</h3>

        <div className="row">
          <div className="field">
            <label>施術日</label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </div>
          <div className="field">
            <label>開始時間</label>
            <TimeInput10
              minHour={11}
              extraHours={EARLY_HOURS}
              value={form.startTime}
              onChange={(v) => setForm({ ...form, startTime: v })}
            />
          </div>
        </div>

        <div className="row">
          <div className="field" style={{ flex: 7 }}>
            <label>店舗</label>
            <select value={form.storeId} onChange={(e) => changeStore(e.target.value)}>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ flex: 3 }}>
            <label>ベッド</label>
            <input
              value={form.bed}
              onChange={(e) => setForm({ ...form, bed: e.target.value })}
              placeholder="例：1"
            />
          </div>
        </div>

        <div className="row">
          <div className="field">
            <label>お客様名</label>
            <input
              value={form.customerName}
              onChange={(e) => setForm({ ...form, customerName: e.target.value })}
            />
          </div>
          <div className="field">
            <label>性別</label>
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="女">女</option>
              <option value="男">男</option>
            </select>
          </div>
        </div>

        <div className="field">
          <label>コース</label>
          {menusFor().length === 0 ? (
            <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>
              この店舗のコースがまだ登録されていません（料金タブで登録してください）
            </div>
          ) : (
            <select value={form.course.menuId} onChange={(e) => selectMenu(e.target.value)}>
              <option value="">選択してください</option>
              {menusFor().map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
          <input
            style={{ marginTop: 8 }}
            value={form.course.freeText}
            onChange={(e) => setForm({ ...form, course: { ...form.course, freeText: e.target.value } })}
            placeholder="コース自由記述（入力するとこちらが優先表示されます）"
          />
        </div>

        <div className="field">
          <label>オプション</label>
          {optionsFor().length === 0 ? (
            <div className="muted" style={{ fontSize: 13 }}>
              この店舗のオプションは登録されていません
            </div>
          ) : (
            <select value={form.course.optionId} onChange={(e) => selectOption(e.target.value)}>
              <option value="">なし</option>
              {optionsFor().map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          )}
          {totalMin > 0 && (
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              合計施術時間：{totalMin}分
            </div>
          )}
        </div>

        <div className="field">
          <label>クーポン</label>
          {coupons.length === 0 ? (
            <div className="muted" style={{ fontSize: 13 }}>
              クーポンは登録されていません（設定タブで登録できます）
            </div>
          ) : (
            <select value={form.course.couponId} onChange={(e) => selectCoupon(e.target.value)}>
              <option value="">なし</option>
              {coupons.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}（-{Number(c.discountAmount || 0).toLocaleString("ja-JP")}円）
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="field">
          <label>延長</label>
          {extensionsFor().length === 0 ? (
            <div className="muted" style={{ fontSize: 13 }}>
              この店舗の延長料金は登録されていません
            </div>
          ) : (
            <select
              value={form.course.extensionId}
              onChange={(e) => selectExtension(e.target.value)}
            >
              <option value="">なし</option>
              {extensionsFor().map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="field">
          <div className="checks">
            <label className="check">
              <input
                type="checkbox"
                checked={form.nominate}
                onChange={(e) => setForm({ ...form, nominate: e.target.checked })}
              />
              指名
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.pregnancy}
                onChange={(e) => setForm({ ...form, pregnancy: e.target.checked })}
              />
              妊婦
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.femalePreferred}
                onChange={(e) => setForm({ ...form, femalePreferred: e.target.checked, ...(e.target.checked && { malePreferred: false }) })}
              />
              女性希望
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.malePreferred}
                onChange={(e) => setForm({ ...form, malePreferred: e.target.checked, ...(e.target.checked && { femalePreferred: false }) })}
              />
              男性希望
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={!!form.catchCheck}
                onChange={(e) => setForm({ ...form, catchCheck: e.target.checked })}
              />
              キャッチ
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={!!form.paid}
                onChange={(e) => setForm({ ...form, paid: e.target.checked })}
              />
              支払い済み
            </label>
          </div>
        </div>

        <div className="row">
          <div className="field">
            <label>担当スタッフ</label>
            <select value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })}>
              <option value="">未定</option>
              {assignable.map((s) => (
                <option key={s.id} value={s.id}>
                  {staffDisplayName(s)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>金額</label>
            <input
              type="number"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: Number(e.target.value) || 0 })}
            />
          </div>
        </div>

        <div className="row">
          <div className="field">
            <label>支払方法</label>
            <select value={form.payment} onChange={(e) => setForm({ ...form, payment: e.target.value })}>
              {PAYMENTS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          {form.payment === "その他" && (
            <div className="field">
              <label>支払方法（自由記述）</label>
              <input
                value={form.paymentNote}
                onChange={(e) => setForm({ ...form, paymentNote: e.target.value })}
              />
            </div>
          )}
        </div>

        <div className="field">
          <label>受付者</label>
          <input
            value={form.receptionist}
            onChange={(e) => setForm({ ...form, receptionist: e.target.value })}
          />
        </div>

        <div className="row">
          <div className="field">
            <label>宿泊棟</label>
            <select
              value={form.stayBuilding}
              onChange={(e) => setForm({ ...form, stayBuilding: e.target.value })}
            >
              <option value="">未選択</option>
              <option value="宙館">宙館</option>
              <option value="星館">星館</option>
              <option value="虹館">虹館</option>
            </select>
          </div>
          <div className="field">
            <label>部屋番号</label>
            <input value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} />
          </div>
          <div className="field">
            <label>携帯番号</label>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
        </div>

        <div className="field">
          <label>メールアドレス</label>
          <input
            type="email"
            value={form.email}
            placeholder="お客様のメールアドレス（予約確定メールの送信先）"
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </div>

        <div className="field">
          <label>特記事項（タイムボードに「特」と表示されます）</label>
          <input
            value={form.note || ""}
            placeholder="例：常連様・アレルギーあり　等"
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
        </div>

        <div className="modal-actions">
          <button className="btn gray" onClick={onClose}>
            キャンセル
          </button>
          <button className="btn" onClick={save} disabled={busy}>
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
