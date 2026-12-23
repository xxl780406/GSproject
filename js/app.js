import { collection, doc, setDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { DEFAULT_MATCHES, state } from "./state.js";
import { loginWithAccount } from "./auth.js";
import { renderBetView } from "./bet.js";
import { renderRecordsView } from "./records.js";
import { renderAdminView } from "./admin.js";

function render() {
  // 權限防呆：賭客無法停留在莊家頁面
  if (state.role !== "admin" && state.nav === "admin") {
    state.nav = "bet";
  }

  const adminBtn = document.getElementById("nav-admin");
  if (adminBtn) {
    adminBtn.style.display = state.role === "admin" ? "flex" : "none";
  }

  const roleBadge = document.getElementById("role-badge");
  if (roleBadge) {
    if (state.role === "admin") roleBadge.textContent = `🛠️ 身分：${state.bettorName || "莊家"}`;
    else if (state.role === "guest") roleBadge.textContent = `🎯 賭客：${state.bettorName}`;
    else roleBadge.textContent = "";
  }

  document.querySelectorAll(".nav-item").forEach(b => {
    b.classList.toggle("active", b.dataset.nav === state.nav);
  });

  const frame = document.getElementById("main-frame");
  if (state.nav === "bet") renderBetView(frame, render);
  else if (state.nav === "records") renderRecordsView(frame, render);
  else if (state.nav === "admin") renderAdminView(frame, render);
}

// 頁面切換輔助函數
const pageHome = document.getElementById("page-home");
const pageLogin = document.getElementById("page-login");
const pageApp = document.getElementById("page-app");

function enterApp(userInfo) {
  state.userId = userInfo.userId || null;
  state.role = userInfo.role;
  state.bettorName = userInfo.displayName;
  state.balance = userInfo.balance ?? null;
  state.nav = "bet";

  pageLogin.classList.add("hidden");
  pageApp.classList.add("active");
  render();
}

// 首頁 → 登入頁
document.getElementById("btn-enter")?.addEventListener("click", () => {
  pageHome.classList.add("hidden");
  pageLogin.classList.remove("hidden");
});

// 登入頁 → 返回首頁
document.getElementById("btn-login-back")?.addEventListener("click", () => {
  pageLogin.classList.add("hidden");
  pageHome.classList.remove("hidden");
});

// 主頁 → 回首頁（並登出重置身分）
document.getElementById("btn-home")?.addEventListener("click", () => {
  state.role = null;
  state.userId = null;
  pageApp.classList.remove("active");
  pageHome.classList.remove("hidden");
});

// 登入身分 Tab 切換
document.querySelectorAll(".login-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".login-tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    const isGuest = tab.dataset.role === "guest";
    document.getElementById("login-guest-panel").style.display = isGuest ? "block" : "none";
    document.getElementById("login-admin-panel").style.display = isGuest ? "none" : "block";
  });
});

// 賭客登入按鈕（免帳密，填暱稱直接進場）
document.getElementById("btn-login-guest")?.addEventListener("click", () => {
  const name = document.getElementById("login-guest-name").value.trim();
  if (!name) return alert("請先輸入你的暱稱！");
  enterApp({ role: "guest", displayName: name });
});

// 莊家登入按鈕（串接 Firebase Firestore users 集合驗證）
document.getElementById("btn-login-admin")?.addEventListener("click", async () => {
  const user = document.getElementById("login-admin-user").value.trim();
  const pwd = document.getElementById("login-admin-pwd").value;
  if (!user || !pwd) return alert("請輸入莊家帳號與密碼！");

  const btn = document.getElementById("btn-login-admin");
  btn.disabled = true;
  btn.textContent = "驗證中...";

  try {
    const res = await loginWithAccount(user, pwd, "admin");
    if (!res.ok) {
      alert(res.message);
    } else {
      document.getElementById("login-admin-user").value = "";
      document.getElementById("login-admin-pwd").value = "";
      enterApp(res.user);
    }
  } catch (err) {
    console.error(err);
    alert("驗證失敗，請確認 Firestore 資料庫與權限設定！");
  } finally {
    btn.disabled = false;
    btn.textContent = "驗證並進入後台";
  }
});

// 即時時鐘
function updateClock() {
  document.getElementById("live-clock").textContent =
    "現在時間：" + new Date().toLocaleString("zh-TW", { hour12: false });
}
updateClock();
setInterval(updateClock, 1000);

// 導覽列切換
document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => {
    state.nav = btn.dataset.nav;
    render();
  });
});

// 運動分類切換
document.querySelectorAll(".sport-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".sport-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.sport = btn.dataset.sport;
    state.selectedBet = null;
    render();
  });
});

// Firebase 雲端即時監聽
function setDbStatus(status, text) {
  document.getElementById("db-dot").className = "status-dot " + status;
  document.getElementById("db-text").textContent = text;
}

try {
  onSnapshot(collection(db, "matches"), async (snap) => {
    setDbStatus("online", "雲端已連線");
    if (snap.empty) {
      for (const m of DEFAULT_MATCHES) {
        await setDoc(doc(db, "matches", m.id), m);
      }
      return;
    }
    state.matches = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (state.role) render();
  }, (err) => {
    console.error(err);
    setDbStatus("error", "離線/權限受限");
  });

  onSnapshot(collection(db, "bets"), (snap) => {
    state.bets = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    if (state.role) render();
  }, (err) => console.error(err));
} catch (e) {
  setDbStatus("error", "連線失敗");
}
// ===== 分類列：支援滑鼠按住左右拖曳 & 滑鼠滾輪橫向滑動 =====
const sportTabsEl = document.getElementById("sport-tabs");
if (sportTabsEl) {
  let isDown = false;
  let startX = 0;
  let scrollLeft = 0;

  sportTabsEl.addEventListener("mousedown", (e) => {
    isDown = true;
    startX = e.pageX - sportTabsEl.offsetLeft;
    scrollLeft = sportTabsEl.scrollLeft;
  });

  window.addEventListener("mouseup", () => {
    isDown = false;
  });

  sportTabsEl.addEventListener("mousemove", (e) => {
    if (!isDown) return;
    e.preventDefault();
    const x = e.pageX - sportTabsEl.offsetLeft;
    const walk = (x - startX) * 1.5; // 拖曳靈敏度
    sportTabsEl.scrollLeft = scrollLeft - walk;
  });

  // 滑鼠滾輪上下滾動 -> 轉成橫向滑動
  sportTabsEl.addEventListener("wheel", (e) => {
    if (e.deltaY !== 0) {
      e.preventDefault();
      sportTabsEl.scrollLeft += e.deltaY;
    }
  }, { passive: false });
}