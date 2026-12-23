import { doc, updateDoc, addDoc, deleteDoc, collection } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { state, SPORT_NAMES, isMatchLocked, hasFinalScore } from "./state.js";

// ===== 莊家後台局部 UI 狀態 =====
let adminSubTab = "control"; // "control" | "report"
let reportPeriod = "all";    // "all" | "day" | "week" | "month" | "quarter"
let reportSport = "all";     // "all" | sportKey
let reportStatus = "all";    // "all" | "settled" | "pending"
let reportSort = "time_desc"; // "time_desc" | "time_asc" | "amt_desc" | "amt_asc" | "bettor" | "match" | "pnl_desc"

// ===== 控盤輔助函式 =====
function parseTags(str) {
  if (!str || !str.trim()) return [];
  const validColors = new Set(["purple", "blue", "green", "white", "red"]);
  return str
    .split(",")
    .map(item => item.trim())
    .filter(Boolean)
    .map(item => {
      const idx = item.lastIndexOf(":");
      if (idx === -1) return { text: item, color: "white" };
      const text = item.slice(0, idx).trim();
      const rawColor = item.slice(idx + 1).trim().toLowerCase();
      return { text, color: validColors.has(rawColor) ? rawColor : "white" };
    })
    .filter(t => t.text);
}

function formatTags(tags) {
  if (!Array.isArray(tags) || tags.length === 0) return "";
  return tags.map(t => `${t.text}:${t.color || "white"}`).join(", ");
}

function getRoleLabel(selfOdd, otherOdd) {
  const a = Number(selfOdd);
  const b = Number(otherOdd);
  if (a < b) return "熱門方";
  if (a > b) return "受讓方";
  return "均勢盤";
}

// ===== 營收報表輔助函式 =====
function isInPeriod(tsMs, period) {
  if (period === "all") return true;
  if (!tsMs) return false;
  const now = new Date();
  const d = new Date(tsMs);

  if (period === "day") {
    return d.getFullYear() === now.getFullYear() &&
           d.getMonth() === now.getMonth() &&
           d.getDate() === now.getDate();
  }
  if (period === "week") {
    const startOfWeek = new Date(now);
    const day = now.getDay() || 7; // 週一為一週開始
    startOfWeek.setHours(0, 0, 0, 0);
    startOfWeek.setDate(now.getDate() - (day - 1));
    return d >= startOfWeek;
  }
  if (period === "month") {
    return d.getFullYear() === now.getFullYear() &&
           d.getMonth() === now.getMonth();
  }
  if (period === "quarter") {
    const nowQ = Math.floor(now.getMonth() / 3);
    const dQ = Math.floor(d.getMonth() / 3);
    return d.getFullYear() === now.getFullYear() && dQ === nowQ;
  }
  return true;
}

function calcHousePnL(bet, m) {
  if (!m || !hasFinalScore(m)) {
    return { status: "pending", pnl: 0, text: "未結算", color: "var(--text-muted)" };
  }
  const s1 = Number(m.finalScore.p1);
  const s2 = Number(m.finalScore.p2);
  const totalScore = s1 + s2;
  let playerWon = null;

  if (bet.market === "獨贏") {
    if (s1 === s2) return { status: "push", pnl: 0, text: "平手退本", color: "var(--text-muted)" };
    const winner = s1 > s2 ? m.p1.name : m.p2.name;
    playerWon = bet.selection === winner;
  } else if (bet.market === "大小分") {
    const line = Number(m.ouLine);
    if (totalScore === line) return { status: "push", pnl: 0, text: "走盤退本", color: "var(--text-muted)" };
    const isOver = bet.selection.includes("大分");
    playerWon = isOver ? totalScore > line : totalScore < line;
  } else if (bet.market === "單雙") {
    const isOdd = totalScore % 2 === 1;
    playerWon = bet.selection.includes("單") ? isOdd : !isOdd;
  }

  if (playerWon === null) {
    return { status: "pending", pnl: 0, text: "無法判定", color: "var(--text-muted)" };
  }

  const amt = Number(bet.amount) || 0;
  const payout = Number(bet.payout) || Math.round(amt * Number(bet.odd));
  const pnl = playerWon ? -(payout - amt) : amt;

  return playerWon
    ? { status: "lose", pnl, text: `-$${(payout - amt).toLocaleString()} (輸)`, color: "#f87171" }
    : { status: "win", pnl, text: `+$${amt.toLocaleString()} (贏)`, color: "#34d399" };
}

function renderSubTabBar() {
  return `
    <div style="display:flex;gap:10px;margin-bottom:18px;flex-wrap:wrap;">
      <button type="button" class="sport-tab ${adminSubTab === "control" ? "active" : ""}" data-admin-subtab="control">
        🛠️ 盤口控盤
      </button>
      <button type="button" class="sport-tab ${adminSubTab === "report" ? "active" : ""}" data-admin-subtab="report">
        💰 營收報表
      </button>
    </div>
  `;
}

// ===== 主渲染函式 =====
export function renderAdminView(frame, rerender) {
  if (state.role !== "admin") {
    frame.innerHTML = `<div class="panel-box" style="color:var(--text-muted);">此頁面僅限莊家權限存取。</div>`;
    return;
  }

  // 控制上方運動分類列：在「營收報表」時隱藏（或改用 disabled class 反灰）
  const sportTabsEl = document.getElementById("sport-tabs");
  if (sportTabsEl) {
    if (adminSubTab === "report") {
      sportTabsEl.classList.add("tabs-hidden"); // 想改反灰就換成 "tabs-disabled"
    } else {
      sportTabsEl.classList.remove("tabs-hidden", "tabs-disabled");
    }
  }

  if (adminSubTab === "report") {
    renderReportSubView(frame, rerender);
  } else {
    renderControlSubView(frame, rerender);
  }

  // 綁定子分頁切換
  frame.querySelectorAll("[data-admin-subtab]").forEach(btn => {
    btn.addEventListener("click", () => {
      adminSubTab = btn.dataset.adminSubtab;
      rerender();
    });
  });
}

// ===== 子分頁一：💰 營收報表（日/週/月/季 + 排序與分類）=====
function renderReportSubView(frame, rerender) {
  const periodLabels = { all: "全部時間", day: "今日", week: "本週", month: "本月", quarter: "本季" };

  // 先篩選注單（時間週期 + 運動分類 + 結算狀態）
  let filteredBets = state.bets.filter(b => {
    if (!isInPeriod(b.createdAtMs, reportPeriod)) return false;
    if (reportSport !== "all" && b.sport !== reportSport) return false;
    const m = state.matches.find(x => x.id === b.matchId);
    const ended = m && hasFinalScore(m);
    if (reportStatus === "settled" && !ended) return false;
    if (reportStatus === "pending" && ended) return false;
    return true;
  });

  // 附加盈虧計算結果
  const enrichedBets = filteredBets.map(b => {
    const m = state.matches.find(x => x.id === b.matchId);
    const res = calcHousePnL(b, m);
    return { bet: b, match: m, res };
  });

  // 排序注單明細
  enrichedBets.sort((a, b) => {
    if (reportSort === "time_desc") return (b.bet.createdAtMs || 0) - (a.bet.createdAtMs || 0);
    if (reportSort === "time_asc") return (a.bet.createdAtMs || 0) - (b.bet.createdAtMs || 0);
    if (reportSort === "amt_desc") return (Number(b.bet.amount) || 0) - (Number(a.bet.amount) || 0);
    if (reportSort === "amt_asc") return (Number(a.bet.amount) || 0) - (Number(b.bet.amount) || 0);
    if (reportSort === "bettor") return (a.bet.bettor || "").localeCompare(b.bet.bettor || "", "zh-Hant");
    if (reportSort === "match") return (a.bet.matchTitle || "").localeCompare(b.bet.matchTitle || "", "zh-Hant");
    if (reportSort === "pnl_desc") return b.res.pnl - a.res.pnl;
    return 0;
  });

  // 計算期間彙總 KPI
  const grandHandle = enrichedBets.reduce((s, x) => s + (Number(x.bet.amount) || 0), 0);
  const grandPnl = enrichedBets.reduce((s, x) => s + x.res.pnl, 0);
  const settledCount = enrichedBets.filter(x => x.res.status !== "pending").length;
  const grandColor = grandPnl > 0 ? "#34d399" : (grandPnl < 0 ? "#f87171" : "var(--text-muted)");
  const grandText = grandPnl >= 0 ? `+$${grandPnl.toLocaleString()}` : `-$${Math.abs(grandPnl).toLocaleString()}`;

  // 賽事盈虧結算總表（僅統計符合分類與時間的注單）
  const relevantMatches = state.matches.filter(m => reportSport === "all" || m.sport === reportSport);
  const summaryRows = relevantMatches.map(m => {
    const mItems = enrichedBets.filter(x => x.bet.matchId === m.id);
    if (reportPeriod !== "all" && mItems.length === 0) return "";
    const handle = mItems.reduce((s, x) => s + (Number(x.bet.amount) || 0), 0);
    const ended = hasFinalScore(m);
    const pnl = mItems.reduce((s, x) => s + x.res.pnl, 0);
    const pnlColor = !ended ? "var(--text-muted)" : (pnl > 0 ? "#34d399" : (pnl < 0 ? "#f87171" : "var(--text-muted)"));
    const pnlText = !ended ? "待開比數" : (pnl >= 0 ? `+$${pnl.toLocaleString()}` : `-$${Math.abs(pnl).toLocaleString()}`);
    return `
      <tr>
        <td>${SPORT_NAMES[m.sport] || m.sport}｜${m.title}</td>
        <td>${ended ? `${m.finalScore.p1} : ${m.finalScore.p2}` : "—"}</td>
        <td>${mItems.length} 筆</td>
        <td>$${handle.toLocaleString()}</td>
        <td style="font-weight:700;color:${pnlColor};">${pnlText}</td>
      </tr>
    `;
  }).join("");

  const detailRows = enrichedBets.map(({ bet, match, res }) => {
    const ended = match && hasFinalScore(match);
    const dateStr = bet.createdAtMs ? new Date(bet.createdAtMs).toLocaleString("zh-TW", { hour12: false }).slice(0, 16) : "—";
    return `
      <tr>
        <td style="color:var(--text-muted);font-size:0.78rem;">${dateStr}</td>
        <td>${bet.bettor}</td>
        <td>${SPORT_NAMES[bet.sport] || bet.sport}｜${bet.matchTitle}</td>
        <td>${ended ? `${match.finalScore.p1}:${match.finalScore.p2}` : "—"}</td>
        <td>${bet.market} / ${bet.selection} (@${Number(bet.odd).toFixed(2)})</td>
        <td>$${Number(bet.amount).toLocaleString()}</td>
        <td>$${Number(bet.payout).toLocaleString()}</td>
        <td style="font-weight:700;color:${res.color};">${res.text}</td>
      </tr>
    `;
  }).join("");

  frame.innerHTML = `
    ${renderSubTabBar()}
    <div class="page-header">
      <div>
        <div class="page-title">💰 莊家營收報表與盈虧結算</div>
        <div class="page-desc">支援依「日／週／月／季」統計營收，莊家贏注以綠色顯示，輸注以紅色顯示。</div>
      </div>
    </div>

    <!-- 時間週期切換 -->
    <div class="panel-box" style="margin-bottom:16px;">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${Object.entries(periodLabels).map(([k, label]) => `
            <button type="button" class="btn-secondary" data-period="${k}"
              style="${reportPeriod === k ? "border-color:var(--gold);color:var(--gold);background:rgba(245,185,66,0.14);" : ""}">
              ${label}
            </button>
          `).join("")}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <select class="form-input" id="rep-sport" style="width:auto;padding:7px 10px;font-size:0.84rem;">
            <option value="all" ${reportSport === "all" ? "selected" : ""}>全部分類</option>
            ${Object.entries(SPORT_NAMES).map(([k, v]) => `<option value="${k}" ${reportSport === k ? "selected" : ""}>${v}</option>`).join("")}
          </select>
          <select class="form-input" id="rep-status" style="width:auto;padding:7px 10px;font-size:0.84rem;">
            <option value="all" ${reportStatus === "all" ? "selected" : ""}>全部狀態</option>
            <option value="settled" ${reportStatus === "settled" ? "selected" : ""}>已結算</option>
            <option value="pending" ${reportStatus === "pending" ? "selected" : ""}>未結算</option>
          </select>
          <select class="form-input" id="rep-sort" style="width:auto;padding:7px 10px;font-size:0.84rem;">
            <option value="time_desc" ${reportSort === "time_desc" ? "selected" : ""}>排序：時間最新</option>
            <option value="time_asc" ${reportSort === "time_asc" ? "selected" : ""}>排序：時間最舊</option>
            <option value="amt_desc" ${reportSort === "amt_desc" ? "selected" : ""}>排序：金額高到低</option>
            <option value="amt_asc" ${reportSort === "amt_asc" ? "selected" : ""}>排序：金額低到高</option>
            <option value="bettor" ${reportSort === "bettor" ? "selected" : ""}>排序：依玩家名稱</option>
            <option value="match" ${reportSort === "match" ? "selected" : ""}>排序：依賽事名稱</option>
            <option value="pnl_desc" ${reportSort === "pnl_desc" ? "selected" : ""}>排序：盈虧高到低</option>
          </select>
        </div>
      </div>
    </div>

    <!-- 彙總 KPI -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${periodLabels[reportPeriod]} 總收注額</div>
        <div class="kpi-val">$${grandHandle.toLocaleString()}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${periodLabels[reportPeriod]} 已結算淨盈虧</div>
        <div class="kpi-val" style="color:${grandColor};">${grandText}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">篩選注單筆數（已結算）</div>
        <div class="kpi-val">${enrichedBets.length} 筆 <span style="font-size:0.9rem;color:var(--text-muted);">(${settledCount})</span></div>
      </div>
    </div>

    <!-- 賽事盈虧結算總表 -->
    <div class="panel-box">
      <div style="font-size:1rem;font-weight:700;margin-bottom:12px;">🏆 賽事盈虧結算總表</div>
      <table>
        <thead>
          <tr>
            <th>賽事名稱</th>
            <th>最終比數</th>
            <th>注單數</th>
            <th>總收注額</th>
            <th>莊家淨盈虧</th>
          </tr>
        </thead>
        <tbody>
          ${summaryRows || `<tr><td colspan="5" style="color:var(--text-muted);">此區間尚無符合條件的賽事注單</td></tr>`}
        </tbody>
      </table>
    </div>

    <!-- 可排序、可分類注單明細 -->
    <div class="panel-box">
      <div style="font-size:1rem;font-weight:700;margin-bottom:12px;">🧾 注單明細（共 ${enrichedBets.length} 筆）</div>
      <table>
        <thead>
          <tr>
            <th>時間</th>
            <th>玩家</th>
            <th>賽事</th>
            <th>比數</th>
            <th>盤口 / 選項</th>
            <th>金額</th>
            <th>預估派彩</th>
            <th>莊家盈虧</th>
          </tr>
        </thead>
        <tbody>
          ${detailRows || `<tr><td colspan="8" style="color:var(--text-muted);">此篩選條件下無注單明細</td></tr>`}
        </tbody>
      </table>
    </div>
  `;

  frame.querySelectorAll("[data-period]").forEach(btn => {
    btn.addEventListener("click", () => {
      reportPeriod = btn.dataset.period;
      rerender();
    });
  });
  document.getElementById("rep-sport")?.addEventListener("change", e => { reportSport = e.target.value; rerender(); });
  document.getElementById("rep-status")?.addEventListener("change", e => { reportStatus = e.target.value; rerender(); });
  document.getElementById("rep-sort")?.addEventListener("change", e => { reportSort = e.target.value; rerender(); });
}

// ===== 子分頁二：🛠️ 盤口控盤（完整圖二版型）=====
function renderControlSubView(frame, rerender) {
  const currentSportName = SPORT_NAMES[state.sport] || state.sport;
  const list = state.matches.filter(m => m.sport === state.sport);

  let html = `
    ${renderSubTabBar()}
    <div class="page-header">
      <div>
        <div class="page-title">${currentSportName} — 莊家控盤後台</div>
        <div class="page-desc">
          可新增比賽、勾選要開放的盤口、編輯雙方選手資訊與能力值；熱門方／受讓方由獨贏賠率自動判斷。<br/>
          <span style="font-size:0.78rem;color:var(--gold);">💡 能力值標籤輸入格式：標籤文字:顏色，多組用逗號隔開，可用顏色：purple、blue、green、white、red</span>
        </div>
      </div>
      <button type="button" class="btn-primary" id="btn-create-match" style="width:auto;padding:10px 18px;">
        ➕ 新增 ${currentSportName} 比賽
      </button>
    </div>
  `;

  if (list.length === 0) {
    html += `<div class="panel-box" style="color:var(--text-muted);">目前「${currentSportName}」分類尚無賽事，請點擊右上角新增。</div>`;
    frame.innerHTML = html;
  } else {
    list.forEach(m => {
      const admKey = `adm_${m.id}`;
      const isOpen = state.openMatchIds.has(admKey);
      const lock = isMatchLocked(m);
      const ended = hasFinalScore(m);
      const markets = m.markets || { ml: true, ou: true, oe: true };
      const odds = m.odds || { ml1: 1.9, ml2: 1.9, over: 1.85, under: 1.85, oeOdd: 1.9, oeEven: 1.9 };
      const p1Role = getRoleLabel(odds.ml1, odds.ml2);
      const p2Role = getRoleLabel(odds.ml2, odds.ml1);

      const badgeClass = ended ? "badge-ended" : (lock.locked ? "badge-closed" : "badge-open");
      const badgeText = ended ? "比賽結束" : (lock.locked ? "已鎖盤" : "開放中");
      const scoreHtml = ended
        ? `<div class="final-score-pill"><span class="fs-label">最終比數</span><span class="fs-val">${m.finalScore.p1} : ${m.finalScore.p2}</span></div>`
        : `<div class="final-score-pill pending"><span class="fs-label">最終比數</span><span class="fs-val">待開出</span></div>`;

      html += `
        <div class="match-card ${isOpen ? "open" : ""}">
          <div class="match-header" data-adm-toggle="${admKey}">
            <div class="match-info-left">
              <div class="match-title-row">
                <span class="match-title">${m.title}</span>
                <span class="badge ${badgeClass}">${badgeText}</span>
              </div>
              <div class="match-meta">
                <span>截止：${(m.deadline || "").replace("T", " ") || "未設定"}</span>
              </div>
            </div>
            <div class="match-header-right">
              ${scoreHtml}
              <div class="chevron">▼</div>
            </div>
          </div>

          <div class="match-body">
            <div class="admin-grid" style="margin-bottom:16px;">
              <label style="font-size:0.8rem;color:var(--text-muted);">賽事標題
                <input type="text" class="form-input" id="title-${m.id}" value="${m.title || ""}" style="margin-top:4px;" />
              </label>
              <label style="font-size:0.8rem;color:var(--text-muted);">規則說明
                <input type="text" class="form-input" id="rule-${m.id}" value="${m.rule || ""}" style="margin-top:4px;" />
              </label>
              <label style="font-size:0.8rem;color:var(--text-muted);">截止日期時間
                <input type="datetime-local" class="form-input" id="deadline-${m.id}" value="${m.deadline || ""}" style="margin-top:4px;" />
              </label>
            </div>

            <div style="padding:12px 14px;border:1px dashed var(--gold);border-radius:10px;margin-bottom:16px;background:rgba(245,185,66,0.04);">
              <div style="font-size:0.84rem;font-weight:700;color:var(--gold);margin-bottom:8px;">
                🏁 最終比數設定（填寫後自動顯示「比賽結束」並鎖盤結算）
              </div>
              <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                <label style="font-size:0.82rem;">${m.p1?.name || "選手 1"} 分數：
                  <input type="number" class="form-input" style="width:84px;display:inline-block;" id="fs-p1-${m.id}" value="${m.finalScore?.p1 ?? ""}" placeholder="-" />
                </label>
                <span>:</span>
                <label style="font-size:0.82rem;">${m.p2?.name || "選手 2"} 分數：
                  <input type="number" class="form-input" style="width:84px;display:inline-block;" id="fs-p2-${m.id}" value="${m.finalScore?.p2 ?? ""}" placeholder="-" />
                </label>
                <button type="button" class="btn-primary" style="width:auto;padding:7px 14px;" data-save-score="${m.id}">儲存比數</button>
                <button type="button" class="quick-amt-btn clear" style="padding:7px 14px;" data-clear-score="${m.id}">清除比數</button>
              </div>
            </div>

            <div style="font-size:0.9rem;font-weight:700;margin-bottom:10px;color:#e2e8f0;">盤口開關與賠率設定</div>

            <div class="market-block" style="margin-bottom:10px;">
              <label style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.86rem;margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="mk-ml-${m.id}" ${markets.ml !== false ? "checked" : ""} /> 開放「獨贏盤」
              </label>
              <div class="admin-grid" style="margin-bottom:0;">
                <label style="font-size:0.78rem;color:var(--text-muted);">${m.p1?.name || "選手 1"} 獨贏（${p1Role}）
                  <input type="number" step="0.01" class="form-input" id="odd-ml1-${m.id}" value="${odds.ml1 ?? 1.9}" style="margin-top:4px;" />
                </label>
                <label style="font-size:0.78rem;color:var(--text-muted);">${m.p2?.name || "選手 2"} 獨贏（${p2Role}）
                  <input type="number" step="0.01" class="form-input" id="odd-ml2-${m.id}" value="${odds.ml2 ?? 1.9}" style="margin-top:4px;" />
                </label>
              </div>
            </div>

            <div class="market-block" style="margin-bottom:10px;">
              <label style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.86rem;margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="mk-ou-${m.id}" ${markets.ou !== false ? "checked" : ""} /> 開放「大小分盤」
              </label>
              <div class="admin-grid" style="margin-bottom:0;">
                <label style="font-size:0.78rem;color:var(--text-muted);">大小分總分線
                  <input type="number" step="0.5" class="form-input" id="ou-line-${m.id}" value="${m.ouLine ?? 20.5}" style="margin-top:4px;" />
                </label>
                <label style="font-size:0.78rem;color:var(--text-muted);">大分賠率
                  <input type="number" step="0.01" class="form-input" id="odd-over-${m.id}" value="${odds.over ?? 1.85}" style="margin-top:4px;" />
                </label>
                <label style="font-size:0.78rem;color:var(--text-muted);">小分賠率
                  <input type="number" step="0.01" class="form-input" id="odd-under-${m.id}" value="${odds.under ?? 1.85}" style="margin-top:4px;" />
                </label>
              </div>
            </div>

            <div class="market-block" style="margin-bottom:18px;">
              <label style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.86rem;margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="mk-oe-${m.id}" ${markets.oe !== false ? "checked" : ""} /> 開放「總分單雙」
              </label>
              <div class="admin-grid" style="margin-bottom:0;">
                <label style="font-size:0.78rem;color:var(--text-muted);">單數賠率
                  <input type="number" step="0.01" class="form-input" id="odd-oeodd-${m.id}" value="${odds.oeOdd ?? 1.9}" style="margin-top:4px;" />
                </label>
                <label style="font-size:0.78rem;color:var(--text-muted);">雙數賠率
                  <input type="number" step="0.01" class="form-input" id="odd-oeeven-${m.id}" value="${odds.oeEven ?? 1.9}" style="margin-top:4px;" />
                </label>
              </div>
            </div>

            <div style="border-top:1px solid var(--border);padding-top:14px;margin-bottom:16px;">
              <div style="font-size:0.88rem;font-weight:700;margin-bottom:10px;color:#e2e8f0;">選手 1 資訊（目前判定：${p1Role}）</div>
              <div class="admin-grid" style="margin-bottom:10px;">
                <label style="font-size:0.78rem;color:var(--text-muted);">名稱
                  <input type="text" class="form-input" id="p1-name-${m.id}" value="${m.p1?.name || ""}" style="margin-top:4px;" />
                </label>
                <label style="font-size:0.78rem;color:var(--text-muted);">年齡 / 近況
                  <input type="text" class="form-input" id="p1-age-${m.id}" value="${m.p1?.age || ""}" style="margin-top:4px;" />
                </label>
              </div>
              <div class="form-group">
                <label class="form-label">介紹（不用寫熱門／受讓，系統會自動加上）</label>
                <input type="text" class="form-input" id="p1-sub-${m.id}" value="${m.p1?.sub || ""}" />
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label class="form-label">能力值標籤（格式：文字:顏色，逗號隔開）</label>
                <input type="text" class="form-input" id="p1-tags-${m.id}" value="${formatTags(m.p1?.tags)}" />
              </div>
            </div>

            <div style="border-top:1px solid var(--border);padding-top:14px;margin-bottom:18px;">
              <div style="font-size:0.88rem;font-weight:700;margin-bottom:10px;color:#e2e8f0;">選手 2 資訊（目前判定：${p2Role}）</div>
              <div class="admin-grid" style="margin-bottom:10px;">
                <label style="font-size:0.78rem;color:var(--text-muted);">名稱
                  <input type="text" class="form-input" id="p2-name-${m.id}" value="${m.p2?.name || ""}" style="margin-top:4px;" />
                </label>
                <label style="font-size:0.78rem;color:var(--text-muted);">年齡 / 近況
                  <input type="text" class="form-input" id="p2-age-${m.id}" value="${m.p2?.age || ""}" style="margin-top:4px;" />
                </label>
              </div>
              <div class="form-group">
                <label class="form-label">介紹（不用寫熱門／受讓，系統會自動加上）</label>
                <input type="text" class="form-input" id="p2-sub-${m.id}" value="${m.p2?.sub || ""}" />
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label class="form-label">能力值標籤（格式：文字:顏色，逗號隔開）</label>
                <input type="text" class="form-input" id="p2-tags-${m.id}" value="${formatTags(m.p2?.tags)}" />
              </div>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;border-top:1px solid var(--border);padding-top:14px;">
              <label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;color:#fca5a5;cursor:pointer;">
                <input type="checkbox" id="lock-${m.id}" ${m.manualLock ? "checked" : ""} /> 手動暫停下注（鎖盤）
              </label>
              <div style="display:flex;gap:10px;">
                <button type="button" class="quick-amt-btn clear" style="padding:10px 16px;" data-del-match="${m.id}">刪除賽事</button>
                <button type="button" class="btn-primary" style="width:auto;padding:10px 20px;" data-save-match="${m.id}">儲存並同步到雲端</button>
              </div>
            </div>
          </div>
        </div>
      `;
    });

    frame.innerHTML = html;
  }

  frame.querySelectorAll("[data-adm-toggle]").forEach(el => {
    el.addEventListener("click", () => {
      const k = el.dataset.admToggle;
      if (state.openMatchIds.has(k)) state.openMatchIds.delete(k);
      else state.openMatchIds.add(k);
      rerender();
    });
  });

  document.getElementById("btn-create-match")?.addEventListener("click", async () => {
    const ref = await addDoc(collection(db, "matches"), {
      sport: state.sport,
      title: `新 ${currentSportName} 友誼賽 - 選手A VS 選手B`,
      rule: "待設定規則",
      deadline: "2026-12-31T23:59",
      manualLock: false,
      finalScore: null,
      ouLine: 20.5,
      markets: { ml: true, ou: true, oe: true },
      odds: { ml1: 1.9, ml2: 1.9, over: 1.85, under: 1.85, oeOdd: 1.9, oeEven: 1.9 },
      p1: { name: "選手 A", age: "不詳", sub: "", tags: [] },
      p2: { name: "選手 B", age: "不詳", sub: "", tags: [] }
    });
    state.openMatchIds.add(`adm_${ref.id}`);
    rerender();
  });

  frame.querySelectorAll("[data-save-score]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const mid = btn.dataset.saveScore;
      const v1 = document.getElementById(`fs-p1-${mid}`).value;
      const v2 = document.getElementById(`fs-p2-${mid}`).value;
      if (v1 === "" || v2 === "") return alert("請同時填入雙方的最終分數！");
      await updateDoc(doc(db, "matches", mid), { finalScore: { p1: Number(v1), p2: Number(v2) } });
      alert("最終比數已儲存！該場賽事已自動切換為「比賽結束」並完成盈虧結算。");
    });
  });

  frame.querySelectorAll("[data-clear-score]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const mid = btn.dataset.clearScore;
      await updateDoc(doc(db, "matches", mid), { finalScore: null });
      alert("已清除最終比數。");
    });
  });

  frame.querySelectorAll("[data-save-match]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const mid = btn.dataset.saveMatch;
      await updateDoc(doc(db, "matches", mid), {
        title: document.getElementById(`title-${mid}`).value.trim(),
        rule: document.getElementById(`rule-${mid}`).value.trim(),
        deadline: document.getElementById(`deadline-${mid}`).value,
        ouLine: Number(document.getElementById(`ou-line-${mid}`).value) || 0,
        manualLock: document.getElementById(`lock-${mid}`).checked,
        markets: {
          ml: document.getElementById(`mk-ml-${mid}`).checked,
          ou: document.getElementById(`mk-ou-${mid}`).checked,
          oe: document.getElementById(`mk-oe-${mid}`).checked
        },
        odds: {
          ml1: Number(document.getElementById(`odd-ml1-${mid}`).value) || 1.0,
          ml2: Number(document.getElementById(`odd-ml2-${mid}`).value) || 1.0,
          over: Number(document.getElementById(`odd-over-${mid}`).value) || 1.0,
          under: Number(document.getElementById(`odd-under-${mid}`).value) || 1.0,
          oeOdd: Number(document.getElementById(`odd-oeodd-${mid}`).value) || 1.0,
          oeEven: Number(document.getElementById(`odd-oeeven-${mid}`).value) || 1.0
        },
        p1: {
          name: document.getElementById(`p1-name-${mid}`).value.trim(),
          age: document.getElementById(`p1-age-${mid}`).value.trim(),
          sub: document.getElementById(`p1-sub-${mid}`).value.trim(),
          tags: parseTags(document.getElementById(`p1-tags-${mid}`).value)
        },
        p2: {
          name: document.getElementById(`p2-name-${mid}`).value.trim(),
          age: document.getElementById(`p2-age-${mid}`).value.trim(),
          sub: document.getElementById(`p2-sub-${mid}`).value.trim(),
          tags: parseTags(document.getElementById(`p2-tags-${mid}`).value)
        }
      });
      alert("已儲存並同步到雲端！");
    });
  });

  frame.querySelectorAll("[data-del-match]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const mid = btn.dataset.delMatch;
      if (!confirm("確定要刪除此賽事嗎？")) return;
      await deleteDoc(doc(db, "matches", mid));
    });
  });
}