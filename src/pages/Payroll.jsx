import { useEffect, useMemo, useState } from "react";
import { useApp } from "../App.jsx";
import { api, dateOfMonth, daysInMonth, recordBrand, thisMonthStr } from "../api.js";
import { printSheets } from "../printUtil.js";

// 請求先は全店舗共通のため固定（店舗ごとの設定は不要）
const BILLING_COMPANY = "株式会社 康佳";
const BILLING_ADDRESS = "大分県別府市海観寺1杉乃井ホテル内　康楽美ボディリセ";

export default function Payroll() {
  const { role, staffSession, isAdminUser, staff, stores, menus } = useApp();

  const isLockedToSelf = role === "staff" && !isAdminUser;
  const selfStaffId = staffSession?.id || "";

  // 請求書は2枚に分ける：①BODY RECESS ②Spa the Ceada
  // 振り分けは料金設定のコースごとの「売上の帰属先」で行う（未設定のコースは店舗から判定）。
  const isCeadaRecord = (r) => recordBrand(r, menus, stores) === "ceada";

  const [month, setMonth] = useState(thisMonthStr());
  const [staffId, setStaffId] = useState(isLockedToSelf ? selfStaffId : "");
  const [monthRecords, setMonthRecords] = useState({}); // date -> records[]
  const [monthAttendance, setMonthAttendance] = useState({}); // date -> attendance[]
  const [shifts, setShifts] = useState([]);
  const [rateOverrides, setRateOverrides] = useState([]); // payrollrate items
  const [commissionRates, setCommissionRates] = useState(null);
  const [loading, setLoading] = useState(false);
  const [savingDay, setSavingDay] = useState(null);

  useEffect(() => {
    if (!isLockedToSelf && staff.length && !staffId) setStaffId(staff[0].id);
  }, [staff, staffId, isLockedToSelf]);

  const load = async () => {
    setLoading(true);
    try {
      const days = daysInMonth(month);
      const dates = Array.from({ length: days }, (_, i) => dateOfMonth(month, i + 1));
      const [recArr, attArr, sh, rates, commRates] = await Promise.all([
        Promise.all(dates.map((d) => api.reception(d))),
        Promise.all(dates.map((d) => api.attendance(d))),
        api.shifts(),
        api.payrollRates(),
        api.commissionRates(),
      ]);
      const map = {};
      const attMap = {};
      dates.forEach((d, i) => {
        map[d] = recArr[i] || [];
        attMap[d] = attArr[i] || [];
      });
      setMonthRecords(map);
      setMonthAttendance(attMap);
      setShifts(sh);
      setRateOverrides(rates);
      setCommissionRates(commRates);
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line
  useEffect(() => {
    load();
  }, [month]);

  const selectedStaff = staff.find((s) => s.id === staffId);

  // 出勤補填（手入力）。表示中のスタッフ・月のぶんだけ持つ
  const extraScope = `${staffId}:${month}`;
  const [extraData, setExtraData] = useState({ scope: "", values: {} });
  const extras = extraData.scope === extraScope ? extraData.values : null; // nullは読み込み中

  useEffect(() => {
    if (!staffId) return;
    let alive = true;
    api
      .payrollExtras(staffId, month)
      .then((values) => alive && setExtraData({ scope: `${staffId}:${month}`, values }))
      .catch((e) => alert(`手入力の金額を読み込めませんでした: ${e.message}`));
    return () => {
      alive = false;
    };
  }, [staffId, month]);

  const extraOf = (group, day) => Number(extras?.[`${group}:${day}`] || 0);

  const saveExtra = async (group, day, input) => {
    const amount = Math.round(Number(input) || 0);
    if (amount === extraOf(group, day)) return;
    const put = (value) =>
      setExtraData((prev) =>
        prev.scope === extraScope
          ? { ...prev, values: { ...prev.values, [`${group}:${day}`]: value } }
          : prev,
      );
    const before = extraOf(group, day);
    put(amount);
    try {
      await api.savePayrollExtra({ staffId, month, group, day, amount });
    } catch (e) {
      put(before);
      alert(`金額を保存できませんでした: ${e.message}`);
    }
  };

  // BODY RECESS / Ceada は独立した表なので、上書きした歩合率も店舗グループごとに別物として扱う。
  // groupが保存されていない過去データ（この区別を導入する前のもの）は、
  // どちらの表からも見える状態のまま残し、次にどちらかで編集した時点で片方に確定する。
  const rateOf = (day, group) =>
    rateOverrides.find(
      (r) =>
        r.staffId === staffId &&
        r.month === month &&
        r.day === day &&
        (!r.group || r.group === group),
    );

  // "HH:MM" を分に変換
  const toMinutes = (hhmm) => {
    if (!hhmm) return null;
    const [h, m] = hhmm.split(":").map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  };
  const MIN_11_00 = 11 * 60;
  const MIN_15_00 = 15 * 60;
  const MIN_23_00 = 23 * 60;

  // 出勤時刻の時間帯バケットを判定
  const bucketOf = (checkInMin) => {
    if (checkInMin === null) return null;
    if (checkInMin <= MIN_11_00) return "until11";
    if (checkInMin <= MIN_15_00) return "from11to15";
    return "from15to23";
  };

  // 出勤時刻・退勤時刻（タイムボードの出勤／途中退勤記録）から、その日の自動歩合率を算出。
  // 出勤記録が無い日は null（空欄）を返す。
  const autoRateFor = (date, storeKey) => {
    if (!commissionRates) return null;
    const att = (monthAttendance[date] || []).find((a) => a.staffId === staffId);
    if (!att?.checkInTime) return null;

    const checkInMin = toMinutes(att.checkInTime);
    const bucket = bucketOf(checkInMin);
    if (!bucket) return null;

    const leaveMin = att.leaveTime ? toMinutes(att.leaveTime) : null;
    const isEarlyLeave = leaveMin !== null && leaveMin < MIN_23_00;

    // 切替日からは新しい歩合率を使う
    const rates = date >= commissionRates.switchDate ? commissionRates.after : commissionRates;
    const table = rates[storeKey];
    if (!table) return null;
    return isEarlyLeave ? table.earlyLeave[bucket] : table.base[bucket];
  };

  // 店舗グループ（パレス／宙館 or Ceada）ごとに、日別の受付を絞り込んで集計する。
  // 税込累計・歩合金額などはグループごとに独立して計算し直す。
  const buildRows = (recordFilter, commissionKey) => {
    const days = daysInMonth(month);
    let cumTaxIn = 0;
    const out = [];
    for (let day = 1; day <= days; day++) {
      const date = dateOfMonth(month, day);
      const dayRecords = (monthRecords[date] || []).filter(
        (r) => r.staffId === staffId && recordFilter(r),
      );
      const count = dayRecords.length;
      const taxIn = dayRecords.reduce((s, r) => s + Number(r.amount || 0), 0);
      const taxEx = Math.round(taxIn / 1.1);
      const nominateCount = dayRecords.filter((r) => r.nominate).length;
      // 指名歩合＝指名分の売上（税抜）の5%
      const nominateTaxIn = dayRecords
        .filter((r) => r.nominate)
        .reduce((s, r) => s + Number(r.amount || 0), 0);
      const nominateFee = Math.round(Math.round(nominateTaxIn / 1.1) * 0.05);
      cumTaxIn += taxIn;

      const override = rateOf(day, commissionKey);
      const autoRate = autoRateFor(date, commissionKey);
      const rate = override ? Number(override.rate) : autoRate;
      const commission = rate === null ? 0 : Math.round(taxEx * (rate / 100));
      const total = commission + nominateFee;

      const dayShift = shifts.find((s) => s.staffId === staffId && s.date === date);
      const startLabel = dayShift ? `${dayShift.start.slice(0, 2)}時〜` : "";

      out.push({
        day,
        date,
        count,
        taxIn,
        cumTaxIn,
        taxEx,
        nominateCount,
        nominateFee,
        rate,
        rateIsOverride: !!override,
        commission,
        total,
        startLabel,
      });
    }
    return out;
  };

  const rowsBodyRecess = useMemo(
    () => buildRows((r) => !isCeadaRecord(r), "bodyRecess"),
    // eslint-disable-next-line
    [month, monthRecords, monthAttendance, staffId, rateOverrides, commissionRates, shifts, menus, stores],
  );
  const rowsCeada = useMemo(
    () => buildRows((r) => isCeadaRecord(r), "ceada"),
    // eslint-disable-next-line
    [month, monthRecords, monthAttendance, staffId, rateOverrides, commissionRates, shifts, menus, stores],
  );

  const sumRows = (rows) =>
    rows.reduce(
      (acc, r) => ({
        count: acc.count + r.count,
        taxIn: acc.taxIn + r.taxIn,
        taxEx: acc.taxEx + r.taxEx,
        commission: acc.commission + r.commission,
        nominateFee: acc.nominateFee + r.nominateFee,
        total: acc.total + r.total,
      }),
      { count: 0, taxIn: 0, taxEx: 0, commission: 0, nominateFee: 0, total: 0 },
    );

  const totalsBodyRecess = useMemo(() => sumRows(rowsBodyRecess), [rowsBodyRecess]);
  const totalsCeada = useMemo(() => sumRows(rowsCeada), [rowsCeada]);

  const saveRate = async (day, newRate, group) => {
    setSavingDay(day);
    try {
      const existing = rateOf(day, group);
      await api.savePayrollRate({
        id: existing?.id || "",
        staffId,
        month,
        day,
        group,
        rate: Number(newRate),
      });
      const rates = await api.payrollRates();
      setRateOverrides(rates);
    } finally {
      setSavingDay(null);
    }
  };

  const [y, m] = month.split("-").map(Number);
  const reiwaYear = y - 2018;
  const lastDay = daysInMonth(month);

  return (
    <div>
      <div className="page-head">
        <h2>給料</h2>
      </div>

      <div className="toolbar">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        {!isLockedToSelf && (
          <select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <button className="btn sm ghost" onClick={() => printSheets({ selector: ".payroll-sheet", orientation: "portrait", fileName: `給料_${month}_${selectedStaff?.name || ""}.pdf` })}>
          🖨️ 印刷
        </button>
      </div>

      {loading ? (
        <div className="empty">読み込み中…</div>
      ) : (
        <>
          {renderSheet(
            "BODY RECESS",
            rowsBodyRecess,
            totalsBodyRecess,
            BILLING_COMPANY,
            "bodyRecess",
          )}
          {renderSheet("Spa the Ceada", rowsCeada, totalsCeada, "株式会社Spa the Ceada", "ceada")}
        </>
      )}
    </div>
  );

  // 手入力の欄（出勤補填・社内売上）。印刷では文字だけを出す
  function manualCell(slot, day, label) {
    const value = extraOf(slot, day);
    return (
      <td className="c-amount">
        <span className="print-only">{value ? value.toLocaleString("ja-JP") : ""}</span>
        <span className="no-print">
          <input
            key={`${extraScope}:${extras ? "ok" : "loading"}`}
            type="number"
            inputMode="numeric"
            className="rate-input extra-input"
            aria-label={`${day}日の${label}`}
            defaultValue={value || ""}
            disabled={!extras}
            onBlur={(e) => saveExtra(slot, day, e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
            onWheel={(e) => e.target.blur()}
          />
        </span>
      </td>
    );
  }

  function renderSheet(storeLabel, rows, totals, billingCompany, group) {
    // 月の途中で歩合率が変わる月は、前後の小計も出す
    const switchDate = commissionRates?.switchDate || "";
    const switchDay = switchDate.startsWith(`${month}-`) ? Number(switchDate.slice(8)) : 0;
    const periods =
      switchDay > 1
        ? [
            { from: 1, to: switchDay - 1 },
            { from: switchDay, to: lastDay },
          ].map((p) => {
            const list = rows.filter((r) => r.day >= p.from && r.day <= p.to);
            const sumOf = (slot) => list.reduce((sum, r) => sum + extraOf(slot, r.day), 0);
            const sums = sumRows(list);
            const extra = sumOf(group);
            const internal = sumOf(`${group}#internal`);
            return { ...p, ...sums, extra, internal };
          })
        : [];
    const extraTotal = rows.reduce((sum, r) => sum + extraOf(group, r.day), 0);
    const internalTotal = rows.reduce((sum, r) => sum + extraOf(`${group}#internal`, r.day), 0);
    const grandTotal = totals.commission + totals.nominateFee + extraTotal + internalTotal;
    return (
      <div className="sheet-scroll payroll-sheet" style={{ marginBottom: 24 }}>
        <div className="sheet">
          <div className="sheet-head">
            <span className="sheet-title">請求書</span>
            <span>{billingCompany} 御中</span>
            <span>{m}月分</span>
            <span>
              令和 <span>{reiwaYear}</span> 年 <span>{m}</span> 月 <span>{lastDay}</span> 日
            </span>
          </div>
          <div className="sheet-head" style={{ paddingTop: 0 }}>
            <span>
              氏名 <span>{selectedStaff?.name || "（未選択）"}</span>
            </span>
            <span>業務遂行地（住所）：{BILLING_ADDRESS}</span>
          </div>

          <div className="sheet-title" style={{ margin: "10px 0" }}>
            {storeLabel}　ボディ・フット・リフレ委託料金合計金額　¥
            {grandTotal.toLocaleString("ja-JP")}
          </div>

          <table className="sheet-table payroll-table">
            <thead>
              <tr>
                <th>日</th>
                <th>歩合率</th>
                <th>出勤時間</th>
                <th>件数</th>
                <th>税込売上</th>
                <th>税込累計</th>
                <th>税抜売上</th>
                <th>歩合金額</th>
                <th>指名歩合</th>
                <th>出勤補填</th>
                <th>社内売上</th>
                <th>指名件数</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.day} className={r.day === switchDay && switchDay > 1 ? "rate-switch" : ""}>
                  <td className="c-center">{r.day}日</td>
                  <td className="c-center">
                    <span className="print-only">{r.rate === null ? "" : `${r.rate}%`}</span>
                    <span className="no-print">
                      <input
                        type="number"
                        className="rate-input"
                        value={r.rate === null ? "" : r.rate}
                        placeholder="-"
                        disabled={savingDay === r.day}
                        onChange={(e) => saveRate(r.day, e.target.value, group)}
                      />
                      %
                    </span>
                  </td>
                  <td className="c-center">{r.startLabel}</td>
                  <td className="c-center">{r.count ? `${r.count}件` : "件"}</td>
                  <td className="c-amount">{r.taxIn ? r.taxIn.toLocaleString("ja-JP") : ""}</td>
                  <td className="c-amount">
                    {r.count || r.cumTaxIn ? r.cumTaxIn.toLocaleString("ja-JP") : ""}
                  </td>
                  <td className="c-amount">{r.taxIn ? r.taxEx.toLocaleString("ja-JP") : ""}</td>
                  <td className="c-amount">
                    {r.taxIn ? r.commission.toLocaleString("ja-JP") : ""}
                  </td>
                  <td className="c-amount">
                    {r.nominateFee ? r.nominateFee.toLocaleString("ja-JP") : ""}
                  </td>
                  {manualCell(group, r.day, "出勤補填")}
                  {manualCell(`${group}#internal`, r.day, "社内売上")}
                  <td className="c-center">{r.nominateCount ? `${r.nominateCount}件` : "件"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {periods.map((p) => (
                <tr key={p.from} className="period-sum">
                  <td className="c-center" colSpan={3}>
                    {m}/{p.from}〜{m}/{p.to} 小計
                  </td>
                  <td className="c-center">{p.count}件</td>
                  <td className="c-amount">{p.taxIn.toLocaleString("ja-JP")}円</td>
                  <td />
                  <td className="c-amount">{p.taxEx.toLocaleString("ja-JP")}円</td>
                  <td className="c-amount">{p.commission.toLocaleString("ja-JP")}円</td>
                  <td className="c-amount">{p.nominateFee.toLocaleString("ja-JP")}円</td>
                  <td className="c-amount">{p.extra.toLocaleString("ja-JP")}円</td>
                  <td className="c-amount">{p.internal.toLocaleString("ja-JP")}円</td>
                  <td />
                </tr>
              ))}
              <tr>
                <td className="c-center" colSpan={3}>
                  総合計
                </td>
                <td className="c-center">{totals.count}件</td>
                <td className="c-amount">{totals.taxIn.toLocaleString("ja-JP")}円</td>
                <td />
                <td className="c-amount">{totals.taxEx.toLocaleString("ja-JP")}円</td>
                <td className="c-amount">{totals.commission.toLocaleString("ja-JP")}円</td>
                <td className="c-amount">{totals.nominateFee.toLocaleString("ja-JP")}円</td>
                <td className="c-amount">{extraTotal.toLocaleString("ja-JP")}円</td>
                <td className="c-amount">{internalTotal.toLocaleString("ja-JP")}円</td>
                <td />
              </tr>
              <tr>
                <td className="c-center" colSpan={7}>
                  委託料請求 合計額（歩合金額＋指名歩合＋出勤補填＋社内売上）
                </td>
                <td className="c-amount" colSpan={4}>
                  {grandTotal.toLocaleString("ja-JP")}円
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  }
}
