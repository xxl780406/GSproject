import { state, SPORT_NAMES, isMatchLocked, hasFinalScore } from "./state.js";

function copyTextToClipboard(text, okMsg) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => alert(okMsg)).catch(() => fallbackCopy(text, okMsg));
  } else {
    fallbackCopy(text, okMsg);
  }
}

function fallbackCopy(text, okMsg) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    alert(okMsg);
  } catch {
    alert("複製失敗，請手動選取複製。");
  }
  document.body.removeChild(ta);
}

export function renderRecordsView(frame, rerender) {
  document.getElementById("sport-tabs")?.classList.remove("tabs-hidden", "tabs-disabled");
  const isAdmin = state.role === "admin";
  const currentSportName = SPORT_NAMES[state.sport] || state.sport;
  const sportMatches = state.matches.filter(m => m.sport === state.sport);
  const matchIds = new Set(sportMatches.map(m => m.id));

  // 篩選此分類下的注單（賭客只看自己的，莊家看全部）
  const relevantBets = state.bets.filter(b =>
    matchIds.has(b.matchId) && (isAdmin || b.bettor === state.bettorName)
  );

  const totalAmount = relevantBets.reduce((s, b) => s + (Number(b.amount) || 0), 0);
  const totalCount = relevantBets.length;
  const openCount = sportMatches.filter(m => !isMatchLocked(m).locked).length;

  let html = `
    <div class="page-header">
      <div>
        <div class="page-title">${currentSportName} — ${isAdmin ? "紀錄統整與分析" : "我的投注紀錄"}</div>
        <div class="page-desc">
          ${isAdmin
            ? "點擊各場比賽卡片展開該場的盤口分布與所有玩家下注單明細。"
            : `目前顯示「${state.bettorName || "訪客"}」的個人投注紀錄，點擊卡片可展開明細。`}
        </div>
      </div>
      <button type="button" class="btn-secondary" id="btn-copy-records">
        📋 ${isAdmin ? "複製 LINE 對帳單" : "複製我的注單"}
      </button>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${isAdmin ? "總投注金額" : "我的總投注"}</div>
        <div class="kpi-val">$${totalAmount.toLocaleString()}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${isAdmin ? "總注單筆數" : "我的注單筆數"}</div>
        <div class="kpi-val">${totalCount} 筆</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">開放投注場次</div>
        <div class="kpi-val">${openCount} 場</div>
      </div>
    </div>
  `;

  if (sportMatches.length === 0) {
    html += `<div class="panel-box" style="color:var(--text-muted);">目前「${currentSportName}」分類尚無賽事。</div>`;
    frame.innerHTML = html;
    return;
  }

  sportMatches.forEach(m => {
    const recKey = `rec_${m.id}`;
    const isOpen = state.openMatchIds.has(recKey);
    const lock = isMatchLocked(m);
    const ended = hasFinalScore(m);

    const badgeClass = ended ? "badge-ended" : (lock.locked ? "badge-closed" : "badge-open");
    const badgeText = ended ? "比賽結束" : (lock.locked ? "已鎖盤" : "開放中");
    const scoreHtml = ended
      ? `<div class="final-score-pill"><span class="fs-label">最終比數</span><span class="fs-val">${m.finalScore.p1} : ${m.finalScore.p2}</span></div>`
      : `<div class="final-score-pill pending"><span class="fs-label">最終比數</span><span class="fs-val">待開出</span></div>`;

    const mBets = relevantBets
      .filter(b => b.matchId === m.id)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    const mTotal = mBets.reduce((s, b) => s + (Number(b.amount) || 0), 0);

    // 莊家模式：選項下注金額分析長條圖
    let analysisHtml = "";
    if (isAdmin && mBets.length > 0) {
      const grouped = {};
      mBets.forEach(b => {
        const key = `${b.market} / ${b.selection}`;
        grouped[key] = (grouped[key] || 0) + (Number(b.amount) || 0);
      });
      const sortedBars = Object.entries(grouped).sort((a, b) => b[1] - a[1]);

      analysisHtml = `
        <div class="panel-box" style="margin-bottom:14px;background:#0e131d;">
          <div style="font-size:0.9rem;font-weight:700;margin-bottom:12px;">選項下注金額分析</div>
          ${sortedBars.map(([label, amt]) => {
            const pct = mTotal > 0 ? Math.round((amt / mTotal) * 100) : 0;
            return `
              <div class="bar-row">
                <div class="bar-label">
                  <span>${label}</span>
                  <strong>$${amt.toLocaleString()} (${pct}%)</strong>
                </div>
                <div class="bar-track">
                  <div class="bar-fill" style="width:${pct}%;"></div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `;
    }

    // 注單明細表格
    let detailHtml = "";
    if (mBets.length === 0) {
      detailHtml = `<div style="color:var(--text-muted);font-size:0.86rem;padding:8px 0;">未投注</div>`;
    } else {
      detailHtml = `
        <div style="overflow-x:auto;">
          <table>
            <thead>
              <tr>
                ${isAdmin ? "<th>玩家</th>" : ""}
                <th>盤口 / 選項</th>
                <th>賠率</th>
                <th>金額</th>
                <th>預估派彩</th>
              </tr>
            </thead>
            <tbody>
              ${mBets.map(b => `
                <tr>
                  ${isAdmin ? `<td>${b.bettor}</td>` : ""}
                  <td>${b.market} / ${b.selection}</td>
                  <td>@${Number(b.odd).toFixed(2)}</td>
                  <td>$${Number(b.amount).toLocaleString()}</td>
                  <td>$${Number(b.payout).toLocaleString()}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    html += `
      <div class="match-card ${isOpen ? "open" : ""}">
        <div class="match-header" data-rec-toggle="${recKey}">
          <div class="match-info-left">
            <div class="match-title-row">
              <span class="badge badge-sport">${SPORT_NAMES[m.sport] || m.sport}</span>
              <span class="match-title">${m.title}</span>
              <span class="badge ${badgeClass}">${badgeText}</span>
            </div>
            <div class="match-meta">
              ${mBets.length === 0
                ? `<span>未投注</span>`
                : `<span>總注額：<strong style="color:var(--gold);">$${mTotal.toLocaleString()}</strong></span><span>注單數：${mBets.length} 筆</span>`
              }
            </div>
          </div>
          <div class="match-header-right">
            ${scoreHtml}
            <div class="chevron">▼</div>
          </div>
        </div>
        <div class="match-body">
          ${analysisHtml}
          ${detailHtml}
        </div>
      </div>
    `;
  });

  frame.innerHTML = html;

  // 手風琴展開/收合
  frame.querySelectorAll("[data-rec-toggle]").forEach(el => {
    el.addEventListener("click", () => {
      const k = el.dataset.recToggle;
      if (state.openMatchIds.has(k)) state.openMatchIds.delete(k);
      else state.openMatchIds.add(k);
      rerender();
    });
  });

  // 複製對帳單 / 我的注單
  document.getElementById("btn-copy-records")?.addEventListener("click", () => {
    const lines = [
      `【${currentSportName} ${isAdmin ? "LINE 對帳單" : `${state.bettorName} 個人注單`}】`,
      `總金額：$${totalAmount.toLocaleString()}｜總筆數：${totalCount} 筆`,
      "------------------------------"
    ];
    sportMatches.forEach(m => {
      const mBets = relevantBets.filter(b => b.matchId === m.id);
      if (mBets.length === 0) return;
      lines.push(`▸ ${m.title}`);
      mBets.forEach(b => {
        lines.push(`  - ${isAdmin ? `[${b.bettor}] ` : ""}${b.market}/${b.selection} (@${Number(b.odd).toFixed(2)}) $${Number(b.amount).toLocaleString()}`);
      });
    });
    copyTextToClipboard(lines.join("\n"), isAdmin ? "已複製 LINE 對帳單！" : "已複製我的注單！");
  });
}