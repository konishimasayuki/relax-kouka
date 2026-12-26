import { useEffect, useState } from "react";
import { useApp } from "../App.jsx";
import { api, sortByOrder, STAFF_COLOR_PALETTE, staffColor } from "../api.js";
import BookingNoticePanel from "../components/BookingNoticePanel.jsx";
import BookingStopPanel from "../components/BookingStopPanel.jsx";
import NotificationBell from "../components/NotificationBell.jsx";
import { overlayClose } from "../modalUtils.js";

const emptyStore = {
  id: "",
  name: "",
  building: "",
  floor: "",
  beds: 3,
  active: true,
  isHome: false,
};
const emptyStaff = {
  id: "",
  name: "",
  nickname: "",
  loginId: "",
  password: "",
  gender: "女",
  birthday: "",
  color: "",
  facial: false,
  pregnancyFoot: false,
  pregnancyHead: false,
  pregnancyMassage: false,
  isAdmin: false,
  active: true,
  commissionRate: 45,
  order: 0,
};
const emptyFortuneStaff = { id: "", name: "", loginId: "", password: "", order: 0 };
const emptyMaterial = { id: "", name: "", unit: "個", order: 0, genreId: "" };
const emptyGenre = { id: "", name: "" };
const emptyCoupon = { id: "", name: "", discountAmount: 0 };

// orderで並び替え。未設定（既存データ）は元の配列順を維持しつつ末尾扱いにする
function sortMaterials(list) {
  return [...list]
    .map((m, i) => ({ ...m, _idx: i }))
    .sort((a, b) => {
      const ao = a.order ?? a._idx;
      const bo = b.order ?? b._idx;
      return ao - bo;
    });
}

export default function Settings() {
  const { stores, staff, refreshMaster, isAdminUser } = useApp();
  const [tab, setTab] = useState("store");
  const [storeForm, setStoreForm] = useState(null);
  const [staffForm, setStaffForm] = useState(null);
  const [fortuneStaffList, setFortuneStaffList] = useState([]);
  const [fortuneStaffForm, setFortuneStaffForm] = useState(null);
  const [materialList, setMaterialList] = useState([]);
  const [materialForm, setMaterialForm] = useState(null);
  const [genreList, setGenreList] = useState([]);
  const [genreForm, setGenreForm] = useState(null);
  const [couponList, setCouponList] = useState([]);
  const [couponForm, setCouponForm] = useState(null);
  const [notifyConfig, setNotifyConfig] = useState({
    lineBookingEnabled: true,
    lineToken: "",
    massageGroupId: "",
    fortuneGroupId: "",
    resendApiKey: "",
    resendFromEmail: "",
    confirmEmailSubject: "",
    confirmEmailBody: "",
    doneEmailSubject: "",
    doneEmailBody: "",
    fortuneConfirmEmailSubject: "",
    fortuneConfirmEmailBody: "",
    fortuneDoneEmailSubject: "",
    fortuneDoneEmailBody: "",
  });
  const [mailTarget, setMailTarget] = useState("massage"); // 文面を編集する対象
  const [testEmailTo, setTestEmailTo] = useState("");
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [notifySaved, setNotifySaved] = useState(false);
  const [detectedGroups, setDetectedGroups] = useState([]);
  const [commissionRates, setCommissionRates] = useState(null); // 読み込むまでnull
  const [rateBusy, setRateBusy] = useState(false);
  const [rateSaved, setRateSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (tab === "fortuneStaff") api.fortuneStaff().then(setFortuneStaffList).catch(() => {});
    if (tab === "material") {
      api
        .materials()
        .then((list) => setMaterialList(sortMaterials(list)))
        .catch(() => {});
      api.materialGenres().then(setGenreList).catch(() => {});
    }
    if (tab === "materialGenre") {
      api.materialGenres().then(setGenreList).catch(() => {});
    }
    if (tab === "coupon") {
      api.coupons().then(setCouponList).catch(() => {});
    }
    if (tab === "notify") {
      api.notifyConfig().then(setNotifyConfig).catch(() => {});
      api.lineDetectedGroups().then(setDetectedGroups).catch(() => {});
    }
    if (tab === "commissionRate") {
      api.commissionRates().then(setCommissionRates).catch(() => {});
    }
  }, [tab]);

  const saveNotifyConfig = async () => {
    setNotifyBusy(true);
    setNotifySaved(false);
    try {
      const saved = await api.saveNotifyConfig(notifyConfig);
      setNotifyConfig(saved);
      setNotifySaved(true);
      setTimeout(() => setNotifySaved(false), 2000);
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setNotifyBusy(false);
    }
  };

  // オン・オフは押した時点で保存する（ほかの入力途中の内容は保存しない）
  const toggleLineBooking = async (enabled) => {
    setNotifyBusy(true);
    try {
      const current = await api.notifyConfig();
      await api.saveNotifyConfig({ ...current, lineBookingEnabled: enabled });
      setNotifyConfig((prev) => ({ ...prev, lineBookingEnabled: enabled }));
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setNotifyBusy(false);
    }
  };

  const sendTestNotify = async (target) => {
    setNotifyBusy(true);
    try {
      await api.testNotify(target);
      alert("テスト送信しました。LINEグループを確認してください。");
    } catch (e) {
      alert(`送信失敗: ${e.message}`);
    } finally {
      setNotifyBusy(false);
    }
  };

  // 占いを編集中は fortune〜 の項目を読み書きする
  const mailKey = (k) =>
    mailTarget === "fortune" ? `fortune${k[0].toUpperCase()}${k.slice(1)}` : k;

  const sendTestEmail = async (type) => {
    if (!testEmailTo.trim()) return alert("テスト送信先メールアドレスを入力してください");
    setNotifyBusy(true);
    try {
      await api.testEmail(testEmailTo.trim(), type);
      alert("テストメールを送信しました。受信箱を確認してください。");
    } catch (e) {
      alert(`送信失敗: ${e.message}`);
    } finally {
      setNotifyBusy(false);
    }
  };

  // period："before"＝切替日の前、"after"＝切替日から
  const updateRate = (period, store, kind, bucket, value) => {
    setCommissionRates((prev) => {
      const table = period === "after" ? prev.after : prev;
      const next = {
        ...table[store],
        [kind]: { ...table[store][kind], [bucket]: Number(value) },
      };
      return period === "after"
        ? { ...prev, after: { ...prev.after, [store]: next } }
        : { ...prev, [store]: next };
    });
  };

  // 切替日から「M/Dまで」「M/Dから」の見出しを作る
  const periodLabel = (period) => {
    const d = new Date(`${commissionRates?.switchDate}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return period === "after" ? "切替後の歩合" : "切替前の歩合";
    if (period === "before") d.setUTCDate(d.getUTCDate() - 1);
    const md = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
    return period === "after" ? `${md}からの歩合` : `${md}までの歩合`;
  };

  const saveCommissionRates = async () => {
    if (!commissionRates.switchDate) return alert("新しい歩合の開始日を入力してください");
    setRateBusy(true);
    setRateSaved(false);
    try {
      const saved = await api.saveCommissionRates(commissionRates);
      setCommissionRates(saved);
      setRateSaved(true);
      setTimeout(() => setRateSaved(false), 2000);
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setRateBusy(false);
    }
  };

  const saveStore = async () => {
    if (!storeForm.name.trim()) return alert("店舗名を入力してください");
    setBusy(true);
    try {
      await api.saveStore(storeForm);
      // 本店は常に1店舗のみ。ONにした場合は他店舗のフラグを解除する
      if (storeForm.isHome) {
        for (const s of stores) {
          if (s.id !== storeForm.id && s.isHome) {
            await api.saveStore({ ...s, isHome: false });
          }
        }
      }
      await refreshMaster();
      setStoreForm(null);
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const delStore = async (id) => {
    if (!confirm("この店舗を削除しますか？")) return;
    await api.deleteStore(id);
    await refreshMaster();
  };

  const saveStaff = async () => {
    if (!staffForm.name.trim()) return alert("氏名を入力してください");
    if (!staffForm.loginId.trim()) return alert("IDを入力してください");
    setBusy(true);
    try {
      await api.saveStaff(staffForm);
      await refreshMaster();
      setStaffForm(null);
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const delStaff = async (id) => {
    if (!confirm("このスタッフを削除しますか？")) return;
    await api.deleteStaff(id);
    await refreshMaster();
  };

  const reloadFortuneStaff = () => api.fortuneStaff().then(setFortuneStaffList);

  const sortedStaff = sortByOrder(staff);
  const sortedFortuneStaff = sortByOrder(fortuneStaffList);

  // 隣同士のorderを入れ替えて並び替える（マッサージ・占い共通のロジック）
  const moveStaffItem = async (list, index, direction, saveFn, reloadFn) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= list.length) return;
    const a = list[index];
    const b = list[targetIndex];
    const aOrder = a.order ?? index;
    const bOrder = b.order ?? targetIndex;
    setBusy(true);
    try {
      await Promise.all([saveFn({ ...a, order: bOrder }), saveFn({ ...b, order: aOrder })]);
      await reloadFn();
    } catch (e) {
      alert(`並び替え失敗: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const moveStaff = (index, direction) =>
    moveStaffItem(sortedStaff, index, direction, api.saveStaff, refreshMaster);
  const moveFortuneStaff = (index, direction) =>
    moveStaffItem(sortedFortuneStaff, index, direction, api.saveFortuneStaff, reloadFortuneStaff);

  const saveFortuneStaff = async () => {
    if (!fortuneStaffForm.name.trim()) return alert("氏名を入力してください");
    if (!fortuneStaffForm.loginId.trim()) return alert("IDを入力してください");
    setBusy(true);
    try {
      await api.saveFortuneStaff(fortuneStaffForm);
      await reloadFortuneStaff();
      setFortuneStaffForm(null);
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const delFortuneStaff = async (id) => {
    if (!confirm("この占いスタッフを削除しますか？")) return;
    await api.deleteFortuneStaff(id);
    await reloadFortuneStaff();
  };

  const reloadMaterials = () =>
    api.materials().then((list) => setMaterialList(sortMaterials(list)));

  const saveMaterial = async () => {
    if (!materialForm.name.trim()) return alert("資材名を入力してください");
    setBusy(true);
    try {
      // 新規追加時は末尾に並ぶよう、現在の最大orderの次の値を割り当てる
      const payload = materialForm.id
        ? materialForm
        : {
            ...materialForm,
            order: materialList.length
              ? Math.max(...materialList.map((m, i) => m.order ?? i)) + 1
              : 0,
          };
      await api.saveMaterial(payload);
      await reloadMaterials();
      setMaterialForm(null);
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const delMaterial = async (id) => {
    if (!confirm("この資材を削除しますか？（履歴は残ります）")) return;
    await api.deleteMaterial(id);
    await reloadMaterials();
  };

  // 隣同士のorderを入れ替えて並び替える
  const moveMaterial = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= materialList.length) return;
    const a = materialList[index];
    const b = materialList[targetIndex];
    const aOrder = a.order ?? index;
    const bOrder = b.order ?? targetIndex;
    setBusy(true);
    try {
      await Promise.all([
        api.saveMaterial({ ...a, order: bOrder }),
        api.saveMaterial({ ...b, order: aOrder }),
      ]);
      await reloadMaterials();
    } catch (e) {
      alert(`並び替え失敗: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const reloadGenres = () => api.materialGenres().then(setGenreList);

  const saveGenre = async () => {
    if (!genreForm.name.trim()) return alert("ジャンル名を入力してください");
    setBusy(true);
    try {
      await api.saveMaterialGenre(genreForm);
      await reloadGenres();
      setGenreForm(null);
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const delGenre = async (id) => {
    if (!confirm("このジャンルを削除しますか？（該当資材のジャンルは未設定に戻ります）")) return;
    await api.deleteMaterialGenre(id);
    await reloadGenres();
  };

  const genreName = (id) => genreList.find((g) => g.id === id)?.name || "";

  const reloadCoupons = () => api.coupons().then(setCouponList);

  const saveCoupon = async () => {
    if (!couponForm.name.trim()) return alert("クーポン名を入力してください");
    setBusy(true);
    try {
      await api.saveCoupon(couponForm);
      await reloadCoupons();
      setCouponForm(null);
    } catch (e) {
      alert(`保存失敗: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const delCoupon = async (id) => {
    if (!confirm("このクーポンを削除しますか？")) return;
    await api.deleteCoupon(id);
    await reloadCoupons();
  };

  return (
    <div>
      <div className="page-head">
        <h2>設定</h2>
      </div>

      <div className="toolbar">
        <button
          className={tab === "store" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("store")}
        >
          店舗登録
        </button>
        <button
          className={tab === "staff" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("staff")}
        >
          スタッフ登録
        </button>
        <button
          className={tab === "fortuneStaff" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("fortuneStaff")}
        >
          スタッフ登録（占い）
        </button>
        <button
          className={tab === "material" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("material")}
        >
          資材登録
        </button>
        <button
          className={tab === "materialGenre" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("materialGenre")}
        >
          資材ジャンル登録
        </button>
        <button
          className={tab === "coupon" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("coupon")}
        >
          クーポン登録
        </button>
        <button
          className={tab === "notify" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("notify")}
        >
          通知設定
        </button>
        <button
          className={tab === "commissionRate" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("commissionRate")}
        >
          歩合率設定
        </button>
        <button
          className={tab === "pushNotify" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("pushNotify")}
        >
          プッシュ通知設定
        </button>
        <button
          className={tab === "bookingStop" ? "btn sm" : "btn sm gray"}
          onClick={() => setTab("bookingStop")}
        >
          ネット予約設定
        </button>
      </div>

      {tab === "store" && (
        <div>
          <div className="toolbar">
            <button className="btn sm" onClick={() => setStoreForm({ ...emptyStore })}>
              ＋ 店舗を追加
            </button>
          </div>
          {stores.length === 0 && <div className="empty">店舗が登録されていません</div>}
          {stores.map((s) => (
            <div className="card" key={s.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <strong>{s.name}</strong>{" "}
                  {s.isHome && <span className="pill">本店</span>}
                  <div className="muted" style={{ fontSize: 13 }}>
                    {s.building} {s.floor} ／ ベッド {s.beds}台
                    {!s.active && <span className="pill gray" style={{ marginLeft: 6 }}>停止中</span>}
                  </div>
                </div>
                <button className="btn sm ghost" onClick={() => setStoreForm({ ...s })}>
                  編集
                </button>
                {isAdminUser && (
                  <button className="btn sm danger" onClick={() => delStore(s.id)}>
                    削除
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "staff" && (
        <div>
          <div className="toolbar">
            <button className="btn sm" onClick={() => setStaffForm({ ...emptyStaff })}>
              ＋ スタッフを追加
            </button>
          </div>
          {staff.length === 0 && <div className="empty">スタッフが登録されていません</div>}
          {sortedStaff.map((s, i) => (
            <div className="card" key={s.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <span
                    style={{
                      display: "inline-block",
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: staffColor(s.id, staff),
                      marginRight: 6,
                    }}
                  />
                  <strong>{s.name}</strong>{" "}
                  {s.nickname && <span className="muted">（{s.nickname}）</span>}{" "}
                  <span className="pill gray">{s.gender}</span>{" "}
                  {s.isAdmin && <span className="pill">管理者</span>}{" "}
                  {s.facial && <span className="pill">F可</span>}{" "}
                  {s.pregnancyFoot && <span className="pill green">妊婦：足つぼ可</span>}{" "}
                  {s.pregnancyHead && <span className="pill green">妊婦：ヘッド可</span>}{" "}
                  {s.pregnancyMassage && <span className="pill green">妊婦：もみほぐし可</span>}
                  <div className="muted" style={{ fontSize: 13 }}>
                    ID: {s.loginId} ／ PW: {s.password} ／ 生年月日: {s.birthday || "—"}
                  </div>
                </div>
                <button
                  className="btn sm gray"
                  style={{ padding: "2px 8px" }}
                  disabled={busy}
                  onClick={() => moveStaff(i, -1)}
                >
                  ▲
                </button>
                <button
                  className="btn sm gray"
                  style={{ padding: "2px 8px" }}
                  disabled={busy}
                  onClick={() => moveStaff(i, 1)}
                >
                  ▼
                </button>
                <button className="btn sm ghost" onClick={() => setStaffForm({ ...s })}>
                  編集
                </button>
                {isAdminUser && (
                  <button className="btn sm danger" onClick={() => delStaff(s.id)}>
                    削除
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "fortuneStaff" && (
        <div>
          <div className="toolbar">
            <button className="btn sm" onClick={() => setFortuneStaffForm({ ...emptyFortuneStaff })}>
              ＋ 占いスタッフを追加
            </button>
          </div>
          {fortuneStaffList.length === 0 && (
            <div className="empty">占いスタッフが登録されていません</div>
          )}
          {sortedFortuneStaff.map((s, i) => (
            <div className="card" key={s.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <strong>{s.name}</strong>
                  <div className="muted" style={{ fontSize: 13 }}>
                    ID: {s.loginId} ／ PW: {s.password}
                  </div>
                </div>
                <button
                  className="btn sm gray"
                  style={{ padding: "2px 8px" }}
                  disabled={busy}
                  onClick={() => moveFortuneStaff(i, -1)}
                >
                  ▲
                </button>
                <button
                  className="btn sm gray"
                  style={{ padding: "2px 8px" }}
                  disabled={busy}
                  onClick={() => moveFortuneStaff(i, 1)}
                >
                  ▼
                </button>
                <button className="btn sm ghost" onClick={() => setFortuneStaffForm({ ...s })}>
                  編集
                </button>
                {isAdminUser && (
                  <button className="btn sm danger" onClick={() => delFortuneStaff(s.id)}>
                    削除
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "material" && (
        <div>
          <div className="toolbar">
            <button className="btn sm" onClick={() => setMaterialForm({ ...emptyMaterial })}>
              ＋ 資材を追加
            </button>
          </div>
          {materialList.length === 0 && <div className="empty">資材が登録されていません</div>}
          {materialList.map((m, i) => (
            <div className="card" key={m.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <button
                    className="btn sm gray"
                    style={{ padding: "2px 8px" }}
                    onClick={() => moveMaterial(i, -1)}
                    disabled={i === 0 || busy}
                  >
                    ▲
                  </button>
                  <button
                    className="btn sm gray"
                    style={{ padding: "2px 8px" }}
                    onClick={() => moveMaterial(i, 1)}
                    disabled={i === materialList.length - 1 || busy}
                  >
                    ▼
                  </button>
                </div>
                <div style={{ flex: 1 }}>
                  <strong>{m.name}</strong>{" "}
                  {m.genreId && <span className="pill">{genreName(m.genreId)}</span>}
                  <div className="muted" style={{ fontSize: 13 }}>
                    単位: {m.unit}
                  </div>
                </div>
                <button className="btn sm ghost" onClick={() => setMaterialForm({ ...m })}>
                  編集
                </button>
                {isAdminUser && (
                  <button className="btn sm danger" onClick={() => delMaterial(m.id)}>
                    削除
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "materialGenre" && (
        <div>
          <div className="toolbar">
            <button className="btn sm" onClick={() => setGenreForm({ ...emptyGenre })}>
              ＋ ジャンルを追加
            </button>
          </div>
          {genreList.length === 0 && <div className="empty">ジャンルが登録されていません</div>}
          {genreList.map((g) => (
            <div className="card" key={g.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <strong>{g.name}</strong>
                </div>
                <button className="btn sm ghost" onClick={() => setGenreForm({ ...g })}>
                  編集
                </button>
                {isAdminUser && (
                  <button className="btn sm danger" onClick={() => delGenre(g.id)}>
                    削除
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "coupon" && (
        <div>
          <div className="toolbar">
            <button className="btn sm" onClick={() => setCouponForm({ ...emptyCoupon })}>
              ＋ クーポンを追加
            </button>
          </div>
          {couponList.length === 0 && <div className="empty">クーポンが登録されていません</div>}
          {couponList.map((c) => (
            <div className="card" key={c.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <strong>{c.name}</strong>
                  <div className="muted" style={{ fontSize: 13 }}>
                    割引額: {Number(c.discountAmount || 0).toLocaleString("ja-JP")}円
                  </div>
                </div>
                <button className="btn sm ghost" onClick={() => setCouponForm({ ...c })}>
                  編集
                </button>
                {isAdminUser && (
                  <button className="btn sm danger" onClick={() => delCoupon(c.id)}>
                    削除
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "notify" && (
        <div>
          <div className="card">
            <div className="field">
              <label>LINEの予約通知</label>
              <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                {[
                  { value: true, label: "送信する（オン）" },
                  { value: false, label: "送信しない（オフ）" },
                ].map((o) => (
                  <label key={o.label} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="radio"
                      name="lineBookingEnabled"
                      style={{ width: "auto" }}
                      checked={(notifyConfig.lineBookingEnabled !== false) === o.value}
                      disabled={notifyBusy}
                      onChange={() => toggleLineBooking(o.value)}
                    />
                    {o.label}
                  </label>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 12.5, margin: "6px 0 0" }}>
                押すとすぐに保存されます。オフの間も、予約の受付・メール・アプリ通知は今まで通りです。
              </p>
            </div>

            <div className="field">
              <label>LINEトークン（チャネルアクセストークン）</label>
              <input
                type="text"
                value={notifyConfig.lineToken}
                onChange={(e) =>
                  setNotifyConfig({ ...notifyConfig, lineToken: e.target.value })
                }
                placeholder="LINE Developersで発行したチャネルアクセストークン"
              />
            </div>

            <div className="card" style={{ background: "#f7f5f0", marginBottom: 14 }}>
              <strong style={{ fontSize: 13.5 }}>グループIDの調べ方</strong>
              <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.8, marginTop: 6 }}>
                1. LINE Developersのコンソールで、Webhook URLに
                <br />
                <code>https://relax-kouka.vercel.app/api/lineWebhook</code>
                <br />
                を設定し、「Webhookの利用」をオンにする
                <br />
                2. 通知を送りたいLINEグループで、何かひとこと発言する（「テスト」等でOK）
                <br />
                3. 数秒後、下に検出されたグループIDが表示されるのでコピーして使う
              </p>
              <button
                className="btn sm ghost"
                onClick={() => api.lineDetectedGroups().then(setDetectedGroups)}
              >
                🔄 検出結果を更新
              </button>
              {detectedGroups.length === 0 ? (
                <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
                  まだ検出されたグループはありません
                </p>
              ) : (
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                  {detectedGroups.map((g) => (
                    <div
                      key={g.groupId}
                      className="row"
                      style={{ alignItems: "center", fontSize: 12.5 }}
                    >
                      <code style={{ flex: 1, wordBreak: "break-all" }}>{g.groupId}</code>
                      <button
                        className="btn sm ghost"
                        onClick={() => navigator.clipboard?.writeText(g.groupId)}
                      >
                        コピー
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="field">
              <label>マッサージ予約通知先LINEグループ（グループID）</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  style={{ flex: 1 }}
                  value={notifyConfig.massageGroupId}
                  onChange={(e) =>
                    setNotifyConfig({ ...notifyConfig, massageGroupId: e.target.value })
                  }
                  placeholder="C から始まるグループID"
                />
                <button
                  className="btn sm ghost"
                  disabled={notifyBusy}
                  onClick={() => sendTestNotify("massage")}
                >
                  テスト送信
                </button>
              </div>
            </div>

            <div className="field">
              <label>占い予約通知先LINEグループ（グループID）</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  style={{ flex: 1 }}
                  value={notifyConfig.fortuneGroupId}
                  onChange={(e) =>
                    setNotifyConfig({ ...notifyConfig, fortuneGroupId: e.target.value })
                  }
                  placeholder="C から始まるグループID"
                />
                <button
                  className="btn sm ghost"
                  disabled={notifyBusy}
                  onClick={() => sendTestNotify("fortune")}
                >
                  テスト送信
                </button>
              </div>
            </div>

            <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.7 }}>
              マッサージの通知には「希望日時・お名前・お電話番号・お部屋番号・メニュー・オプション・金額」を含めます（テスト送信ではサンプル内容が届きます）。
              予約が入った際の自動送信は今後実装予定で、現時点では設定の保存とテスト送信のみです。
            </p>

            <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
              <button className="btn" disabled={notifyBusy} onClick={saveNotifyConfig}>
                保存
              </button>
              {notifySaved && <span className="muted">保存しました</span>}
            </div>
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <h3 style={{ fontSize: 15, margin: "0 0 14px" }}>メール通知（Resend）</h3>

            <div className="field">
              <label>Resend APIキー</label>
              <input
                type="text"
                value={notifyConfig.resendApiKey}
                onChange={(e) =>
                  setNotifyConfig({ ...notifyConfig, resendApiKey: e.target.value })
                }
                placeholder="re_xxxxxxxxxxxxxxxx"
              />
            </div>

            <div className="field">
              <label>送信元メールアドレス（空欄可）</label>
              <input
                type="text"
                value={notifyConfig.resendFromEmail}
                onChange={(e) =>
                  setNotifyConfig({ ...notifyConfig, resendFromEmail: e.target.value })
                }
                placeholder="no-reply@yourdomain.com（空欄ならResendの共有ドメインで送信）"
              />
            </div>

            <p className="muted" style={{ fontSize: 12, lineHeight: 1.7, background: "#fff4e0", padding: 8, borderRadius: 8 }}>
              ⚠ 送信元を空欄にすると、Resendの共有テストドメイン（onboarding@resend.dev）で送信されます。
              ただしこのドメインは<strong>Resendアカウント登録時のメールアドレス宛にしか送れません</strong>（お客様など他の宛先には届きません）。
              実際にお客様へ送るには、Resend側で<strong>独自ドメインの認証</strong>が必要です。
            </p>

            <div className="field">
              <label>テスト送信先メールアドレス</label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  type="text"
                  style={{ flex: 1, minWidth: 180 }}
                  value={testEmailTo}
                  onChange={(e) => setTestEmailTo(e.target.value)}
                  placeholder="test@example.com"
                />
                <button
                  className="btn sm ghost"
                  disabled={notifyBusy}
                  onClick={() => sendTestEmail("massage")}
                >
                  マッサージ文面で送信
                </button>
                <button
                  className="btn sm ghost"
                  disabled={notifyBusy}
                  onClick={() => sendTestEmail("fortune")}
                >
                  占い文面で送信
                </button>
              </div>
            </div>

            <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.7 }}>
              予約フォームでお客様が入力したメールアドレス宛に、「予約申請内容の確認メール」が自動送信されます。
              「予約確定メール」は、タイムボードや杉の泉の「確定メールを送る」ボタンで送ります。上のテスト送信は、保存済みの①の文面で届きます。
            </p>

            <hr style={{ margin: "18px 0", border: "none", borderTop: "1px solid var(--border)" }} />

            <h3 style={{ fontSize: 14, margin: "0 0 6px" }}>メール文面の編集</h3>
            <div style={{ display: "flex", gap: 8, margin: "0 0 10px" }}>
              {[
                ["massage", "マッサージ"],
                ["fortune", "占い（杉の泉）"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={mailTarget === key ? "btn sm" : "btn sm gray"}
                  onClick={() => setMailTarget(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="muted" style={{ fontSize: 12, lineHeight: 1.7, marginTop: 0 }}>
              以下の差し込み枠が使えます：
              <code>{"{name}"}</code>（お客様名）　
              <code>{"{store}"}</code>（店舗名。お客様が場所を間違えないように必ず入れることをおすすめします）　
              <code>{"{desiredDate}"}</code>（希望日）　
              <code>{"{desiredTime}"}</code>（希望時間）　
              <code>{"{details}"}</code>（メニュー・コース・金額などの内容）
            </p>

            <div className="field">
              <label>①申請内容の確認メール　件名</label>
              <input
                type="text"
                value={notifyConfig[mailKey("confirmEmailSubject")] || ""}
                onChange={(e) =>
                  setNotifyConfig({ ...notifyConfig, [mailKey("confirmEmailSubject")]: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label>①申請内容の確認メール　本文</label>
              <textarea
                rows={12}
                style={{ width: "100%", fontFamily: "inherit", fontSize: 13, lineHeight: 1.7 }}
                value={notifyConfig[mailKey("confirmEmailBody")] || ""}
                onChange={(e) =>
                  setNotifyConfig({ ...notifyConfig, [mailKey("confirmEmailBody")]: e.target.value })
                }
              />
            </div>

            <div className="field">
              <label>②予約確定メール　件名</label>
              <input
                type="text"
                value={notifyConfig[mailKey("doneEmailSubject")] || ""}
                onChange={(e) =>
                  setNotifyConfig({ ...notifyConfig, [mailKey("doneEmailSubject")]: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label>②予約確定メール　本文</label>
              <textarea
                rows={10}
                style={{ width: "100%", fontFamily: "inherit", fontSize: 13, lineHeight: 1.7 }}
                value={notifyConfig[mailKey("doneEmailBody")] || ""}
                onChange={(e) =>
                  setNotifyConfig({ ...notifyConfig, [mailKey("doneEmailBody")]: e.target.value })
                }
              />
            </div>

            <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
              <button className="btn" disabled={notifyBusy} onClick={saveNotifyConfig}>
                保存
              </button>
              {notifySaved && <span className="muted">保存しました</span>}
            </div>
          </div>
        </div>
      )}

      {tab === "commissionRate" && !commissionRates && <div className="empty">読み込み中…</div>}

      {tab === "commissionRate" && commissionRates && (
        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <label htmlFor="rate-switch-date" style={{ fontWeight: 700, marginRight: 8 }}>
              新しい歩合の開始日
            </label>
            <input
              id="rate-switch-date"
              type="date"
              value={commissionRates.switchDate}
              onChange={(e) =>
                setCommissionRates((prev) => ({ ...prev, switchDate: e.target.value }))
              }
            />
            <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>
              この日の受付から右側の歩合率で計算します。前の日までは左側の歩合率です。給料の請求書にも反映されます。
            </p>
          </div>
          {[
            { key: "bodyRecess", label: "BODY RECESS（パレス／宙館）" },
            { key: "ceada", label: "Spa the Ceada" },
          ].map(({ key: storeKey, label }) => (
            <div className="card" key={storeKey} style={{ marginBottom: 16 }}>
              <h3 style={{ fontSize: 15, margin: "0 0 4px" }}>{label}</h3>
              <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
                出勤時間帯ごとの歩合率です。23時より前に退勤した場合は「早退時」の率が適用されます（23時のラストまでいた場合は「通常」の率）。
              </p>
              <div className="rate-periods">
                {["before", "after"].map((period) => {
                  const table = (period === "after" ? commissionRates.after : commissionRates)[
                    storeKey
                  ];
                  return (
                    <div className={`rate-period ${period}`} key={period}>
                      <h4>{periodLabel(period)}</h4>
                      <table className="rate-table">
                        <thead>
                          <tr>
                            <th>出勤時間</th>
                            <th>通常（23時まで）</th>
                            <th>早退時</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[
                            { bucket: "until11", label: "〜11:00" },
                            { bucket: "from11to15", label: "11:01〜15:00" },
                            { bucket: "from15to23", label: "15:01〜23:00" },
                          ].map(({ bucket, label: bucketLabel }) => (
                            <tr key={bucket}>
                              <td>{bucketLabel}</td>
                              {["base", "earlyLeave"].map((kind) => (
                                <td key={kind}>
                                  <input
                                    type="number"
                                    className="rate-input"
                                    aria-label={`${label} ${periodLabel(period)} ${bucketLabel} ${kind === "base" ? "通常" : "早退時"}`}
                                    value={table[kind][bucket]}
                                    onChange={(e) =>
                                      updateRate(period, storeKey, kind, bucket, e.target.value)
                                    }
                                  />
                                  %
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
            <button className="btn" disabled={rateBusy} onClick={saveCommissionRates}>
              保存
            </button>
            {rateSaved && <span className="muted">保存しました</span>}
          </div>
        </div>
      )}

      {tab === "pushNotify" && (
        <div>
          <div className="card">
            <h3 style={{ fontSize: 15, margin: "0 0 4px" }}>プッシュ通知設定</h3>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
              予約申請が届いた際など、通知を有効にした端末へアプリ通知が届きます。
              この端末での通知を、下のボタンでオン・オフできます。
            </p>

            <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
              <NotificationBell variant="button" />
            </div>

            <p className="muted" style={{ fontSize: 12.5, marginTop: 14 }}>
              オン・オフはこの設定タブを開いた端末ごとに個別に切り替わります。他のスタッフの端末には影響しません。
              iPhoneの場合は「ホーム画面に追加」した状態（iOS16.4以降）でないと通知が届きません。
            </p>
          </div>
        </div>
      )}

      {tab === "bookingStop" && (
        <div>
          <BookingStopPanel />
          <BookingNoticePanel />
        </div>
      )}

      {storeForm && (
        <div className="modal-overlay" onClick={overlayClose(() => setStoreForm(null))}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{storeForm.id ? "店舗を編集" : "店舗を追加"}</h3>
            <div className="field">
              <label>店舗名</label>
              <input
                value={storeForm.name}
                onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })}
                placeholder="BODY RECESS（パレス2階）"
              />
            </div>
            <div className="row">
              <div className="field">
                <label>建物（移動判定に使用）</label>
                <input
                  value={storeForm.building}
                  onChange={(e) => setStoreForm({ ...storeForm, building: e.target.value })}
                  placeholder="パレス / 宙館 / Ceada"
                />
              </div>
              <div className="field">
                <label>フロア</label>
                <input
                  value={storeForm.floor}
                  onChange={(e) => setStoreForm({ ...storeForm, floor: e.target.value })}
                  placeholder="2F"
                />
              </div>
            </div>
            <div className="row">
              <div className="field">
                <label>ベッド台数</label>
                <input
                  type="number"
                  value={storeForm.beds}
                  onChange={(e) =>
                    setStoreForm({ ...storeForm, beds: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field">
                <label>状態</label>
                <select
                  value={storeForm.active ? "1" : "0"}
                  onChange={(e) =>
                    setStoreForm({ ...storeForm, active: e.target.value === "1" })
                  }
                >
                  <option value="1">稼働中</option>
                  <option value="0">停止中</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label className="check">
                <input
                  type="checkbox"
                  checked={storeForm.isHome}
                  onChange={(e) => setStoreForm({ ...storeForm, isHome: e.target.checked })}
                />
                本店にする（スタッフは基本この店舗にいる想定で移動時間を計算）
              </label>
            </div>
            <div className="muted" style={{ fontSize: 12, marginBottom: 12 }}>
              ※ 本店以外の建物への移動は前後20分を自動確保します（同じ建物が連続する場合、間の移動は不要）。
            </div>
            <div className="modal-actions">
              <button className="btn gray" onClick={() => setStoreForm(null)}>
                キャンセル
              </button>
              <button className="btn" onClick={saveStore} disabled={busy}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {staffForm && (
        <div className="modal-overlay" onClick={overlayClose(() => setStaffForm(null))}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{staffForm.id ? "スタッフを編集" : "スタッフを追加"}</h3>
            <div className="field">
              <label>氏名</label>
              <input
                value={staffForm.name}
                onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label>ニックネーム（タイムボード・受付一覧表での表示名。未設定なら氏名を表示）</label>
              <input
                value={staffForm.nickname}
                onChange={(e) => setStaffForm({ ...staffForm, nickname: e.target.value })}
              />
            </div>
            <div className="field">
              <label>スタッフカラー（タイムボードで名前の左に表示）</label>
              <div className="color-swatch-grid">
                {STAFF_COLOR_PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="color-swatch"
                    style={{
                      background: c,
                      outline: staffForm.color === c ? "3px solid #1c1c1c" : "none",
                      outlineOffset: 2,
                    }}
                    onClick={() => setStaffForm({ ...staffForm, color: c })}
                  />
                ))}
              </div>
              {staffForm.color && (
                <button
                  type="button"
                  className="btn sm ghost"
                  style={{ marginTop: 8 }}
                  onClick={() => setStaffForm({ ...staffForm, color: "" })}
                >
                  未設定に戻す（自動割り当て）
                </button>
              )}
            </div>
            <div className="row">
              <div className="field">
                <label>ID</label>
                <input
                  value={staffForm.loginId}
                  onChange={(e) => setStaffForm({ ...staffForm, loginId: e.target.value })}
                  autoCapitalize="none"
                />
              </div>
              <div className="field">
                <label>パスワード（表示）</label>
                <input
                  value={staffForm.password}
                  onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                />
              </div>
            </div>
            <div className="row">
              <div className="field">
                <label>性別</label>
                <select
                  value={staffForm.gender}
                  onChange={(e) => setStaffForm({ ...staffForm, gender: e.target.value })}
                >
                  <option value="女">女</option>
                  <option value="男">男</option>
                </select>
              </div>
              <div className="field">
                <label>生年月日</label>
                <input
                  type="date"
                  value={staffForm.birthday}
                  onChange={(e) => setStaffForm({ ...staffForm, birthday: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label>権限</label>
              <div className="checks">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={staffForm.isAdmin}
                    onChange={(e) => setStaffForm({ ...staffForm, isAdmin: e.target.checked })}
                  />
                  管理者権限（ダッシュボード・料金・顧客名簿・設定が閲覧可能）
                </label>
              </div>
            </div>
            <div className="field">
              <label>基本歩合率（％）</label>
              <input
                type="number"
                value={staffForm.commissionRate}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, commissionRate: Number(e.target.value) })
                }
                placeholder="45"
              />
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                ※ 給料タブの初期値です。実際の率は日ごとに変わる場合があるため、給料タブ側で日別に変更できます。
              </div>
            </div>
            <div className="field">
              <label>対応可否</label>
              <div className="checks">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={staffForm.facial}
                    onChange={(e) => setStaffForm({ ...staffForm, facial: e.target.checked })}
                  />
                  フェイシャル可
                </label>
              </div>
            </div>
            <div className="field">
              <label>妊婦対応可能な施術</label>
              <div className="checks">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={staffForm.pregnancyFoot}
                    onChange={(e) =>
                      setStaffForm({ ...staffForm, pregnancyFoot: e.target.checked })
                    }
                  />
                  足つぼ
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={staffForm.pregnancyHead}
                    onChange={(e) =>
                      setStaffForm({ ...staffForm, pregnancyHead: e.target.checked })
                    }
                  />
                  ヘッド
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={staffForm.pregnancyMassage}
                    onChange={(e) =>
                      setStaffForm({ ...staffForm, pregnancyMassage: e.target.checked })
                    }
                  />
                  もみほぐし
                </label>
              </div>
            </div>
            <div className="field">
              <label>状態</label>
              <select
                value={staffForm.active ? "1" : "0"}
                onChange={(e) => setStaffForm({ ...staffForm, active: e.target.value === "1" })}
              >
                <option value="1">在籍</option>
                <option value="0">退職・停止</option>
              </select>
            </div>
            <div className="modal-actions">
              <button className="btn gray" onClick={() => setStaffForm(null)}>
                キャンセル
              </button>
              <button className="btn" onClick={saveStaff} disabled={busy}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {fortuneStaffForm && (
        <div className="modal-overlay" onClick={overlayClose(() => setFortuneStaffForm(null))}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{fortuneStaffForm.id ? "占いスタッフを編集" : "占いスタッフを追加"}</h3>
            <div className="field">
              <label>氏名</label>
              <input
                value={fortuneStaffForm.name}
                onChange={(e) =>
                  setFortuneStaffForm({ ...fortuneStaffForm, name: e.target.value })
                }
              />
            </div>
            <div className="row">
              <div className="field">
                <label>ID</label>
                <input
                  value={fortuneStaffForm.loginId}
                  onChange={(e) =>
                    setFortuneStaffForm({ ...fortuneStaffForm, loginId: e.target.value })
                  }
                  autoCapitalize="none"
                />
              </div>
              <div className="field">
                <label>パスワード（表示）</label>
                <input
                  value={fortuneStaffForm.password}
                  onChange={(e) =>
                    setFortuneStaffForm({ ...fortuneStaffForm, password: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="modal-actions">
              <button className="btn gray" onClick={() => setFortuneStaffForm(null)}>
                キャンセル
              </button>
              <button className="btn" onClick={saveFortuneStaff} disabled={busy}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {materialForm && (
        <div className="modal-overlay" onClick={overlayClose(() => setMaterialForm(null))}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{materialForm.id ? "資材を編集" : "資材を追加"}</h3>
            <div className="field">
              <label>資材名</label>
              <input
                value={materialForm.name}
                onChange={(e) => setMaterialForm({ ...materialForm, name: e.target.value })}
                placeholder="例：オイル（大瓶）"
              />
            </div>
            <div className="field">
              <label>単位</label>
              <input
                value={materialForm.unit}
                onChange={(e) => setMaterialForm({ ...materialForm, unit: e.target.value })}
                placeholder="例：本 / 個 / 枚"
              />
            </div>
            <div className="field">
              <label>ジャンル</label>
              <select
                value={materialForm.genreId || ""}
                onChange={(e) => setMaterialForm({ ...materialForm, genreId: e.target.value })}
              >
                <option value="">未設定</option>
                {genreList.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              {genreList.length === 0 && (
                <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                  ※ ジャンルは「資材ジャンル登録」タブで先に登録してください
                </div>
              )}
            </div>
            <div className="modal-actions">
              <button className="btn gray" onClick={() => setMaterialForm(null)}>
                キャンセル
              </button>
              <button className="btn" onClick={saveMaterial} disabled={busy}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {genreForm && (
        <div className="modal-overlay" onClick={overlayClose(() => setGenreForm(null))}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{genreForm.id ? "ジャンルを編集" : "ジャンルを追加"}</h3>
            <div className="field">
              <label>ジャンル名</label>
              <input
                value={genreForm.name}
                onChange={(e) => setGenreForm({ ...genreForm, name: e.target.value })}
                placeholder="例：オイル類 / タオル類 / 消耗品"
              />
            </div>
            <div className="modal-actions">
              <button className="btn gray" onClick={() => setGenreForm(null)}>
                キャンセル
              </button>
              <button className="btn" onClick={saveGenre} disabled={busy}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {couponForm && (
        <div className="modal-overlay" onClick={overlayClose(() => setCouponForm(null))}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{couponForm.id ? "クーポンを編集" : "クーポンを追加"}</h3>
            <div className="field">
              <label>クーポン名</label>
              <input
                value={couponForm.name}
                onChange={(e) => setCouponForm({ ...couponForm, name: e.target.value })}
                placeholder="例：楽天トラベル"
              />
            </div>
            <div className="field">
              <label>割引金額</label>
              <input
                type="number"
                value={couponForm.discountAmount}
                onChange={(e) =>
                  setCouponForm({ ...couponForm, discountAmount: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="modal-actions">
              <button className="btn gray" onClick={() => setCouponForm(null)}>
                キャンセル
              </button>
              <button className="btn" onClick={saveCoupon} disabled={busy}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
