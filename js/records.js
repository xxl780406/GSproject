import { state, SPORT_NAMES, isMatchLocked } from "./state.js";

export function renderRecordsView(frame, rerender) {
  const isAdmin = state.role === "admin";
  const myName = (state.bettorName || "").trim();

  const sportMatches = state.matches.filter(m => m.sport === state.sport);
  // 權限過濾：莊家看全部，賭客只看自己的注單
  const sportBets = state.bets.filter(b => {
    if (b.sport !== state.sport) return false;
    if (isAdmin) return true;
    return (b.bettor || "").trim() === myName;
  });

  const totalAmount = sportBets.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  const totalCount = sportBets.length;
  const openCount = sportMatches.filter(m => !isMatchLocked(m).locked).length;

  let html = `
    <div class="page-header">
      <div>
        <div class="page-title">${SPORT_NAMES[state.sport]} — ${isAdmin ? "紀錄統整與分析" : "我的投注紀錄"}</div>
        <div class="page-desc">${isAdmin ? "點擊各場比賽卡片展開該場的盤口分布與所有玩家下注單明細。" : `目前顯示「${myName}」的個人投注紀錄，點擊卡片可展開明細。`}</div>
      </div>
      <button class="btn-secondary" id="btn-copy-line">${isAdmin ? "📋 複製 LINE 對帳單" : "📋 複製我的注單"}</button>
    </div>

    <!-- 整體摘要統計 -->
    <div class="stats-grid" style="margin-bottom:18px;">
      <div class="stat-card">
        <div class="stat-label">${isAdmin ? "總投注金額" : "我的總投注"}</div>
        <div class="stat-val">$${totalAmount.toLocaleString()}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">${isAdmin ? "總注單筆數" : "我的注單筆數"}</div>
        <div class="stat-val">${totalCount} 筆</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">開放投注場次</div>
        <div class="stat-val">${openCount} 場</div>
      </div>
    </div>
  `;

  if (sportMatches.length === 0) {
    html += `<div class="panel-box" style="color:var(--text-muted);">目前此運動分類尚無賽事。</div>`;
    frame.innerHTML = html;
    return;
  }

  // 逐場建立折疊卡片
  sportMatches.forEach(m => {
    const recKey = "rec_" + m.id;
    const isOpen = state.openMatchIds.has(recKey);
    const lock = isMatchLocked(m);

    const matchBets = sportBets.filter(b => b.matchId === m.id);
    const matchTotal = matchBets.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);

    // 統計該場各「盤口 / 選項」的金額分布
    const optMap = {};
    matchBets.forEach(b => {
      const k = `${b.market} / ${b.selection}`;
      optMap[k] = (optMap[k] || 0) + (Number(b.amount) || 0);
    });
    const optEntries = Object.entries(optMap).sort((a, b) => b[1] - a[1]);

    html += `
      <div class="match-card ${isOpen ? "open" : ""}">
        <div class="match-header" data-rec-toggle="${m.id}">
          <div class="match-info-left">
            <div class="match-title-row">
              <span class="badge badge-sport">${SPORT_NAMES[m.sport]}</span>
              <span class="match-title">${m.title}</span>
              <span class="badge ${lock.locked ? "badge-closed" : "badge-open"}">${lock.locked ? "已鎖盤" : "開放中"}</span>
            </div>
            <div class="match-meta">
              ${matchBets.length === 0 && !isAdmin
                ? `<span style="color:var(--text-muted);">未投注</span>`
                : `
                  <span>${isAdmin ? "總注額" : "我的注額"}：<strong style="color:var(--gold);">$${matchTotal.toLocaleString()}</strong></span>
                  <span>注單數：${matchBets.length} 筆</span>
                `}
            </div>
          </div>
          <div class="chevron">▼</div>
        </div>

        <div class="match-body">
          ${matchBets.length === 0 ? `
            <div style="color:var(--text-muted);font-size:0.9rem;padding:8px 0;">
              ${isAdmin ? "此場比賽目前尚無下注紀錄。" : "未投注"}
            </div>
          ` : `
            <!-- 該場選項分布 -->
            <div class="panel-box" style="margin-bottom:14px;">
              <div class="market-title" style="margin-bottom:10px;">${isAdmin ? "選項下注金額分析" : "我的下注分布"}</div>
              ${optEntries.map(([label, amt]) => {
                const pct = matchTotal > 0 ? Math.round((amt / matchTotal) * 100) : 0;
                return `
                  <div style="margin-bottom:10px;">
                    <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:4px;">
                      <span>${label}</span>
                      <strong>$${amt.toLocaleString()} (${pct}%)</strong>
                    </div>
                    <div style="height:8px;background:rgba(255,255,255,0.08);border-radius:4px;overflow:hidden;">
                      <div style="width:${pct}%;height:100%;background:linear-gradient(90deg,var(--gold),#f59e0b);"></div>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>

            <!-- 該場注單明細 -->
            <div class="panel-box">
              <div class="market-title" style="margin-bottom:10px;">下注單明細</div>
              <div style="overflow-x:auto;">
                <table class="records-table" style="width:100%;border-collapse:collapse;font-size:0.86rem;">
                  <thead>
                    <tr style="border-bottom:1px solid var(--border);text-align:left;color:var(--text-muted);">
                      <th style="padding:8px 6px;">玩家</th>
                      <th style="padding:8px 6px;">盤口 / 選項</th>
                      <th style="padding:8px 6px;">賠率</th>
                      <th style="padding:8px 6px;">金額</th>
                      <th style="padding:8px 6px;">預估派彩</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${matchBets.map(b => `
                      <tr style="border-bottom:1px solid rgba(255,255,255,0.05);">
                        <td style="padding:8px 6px;">${b.bettor || "-"}</td>
                        <td style="padding:8px 6px;">${b.market} / ${b.selection}</td>
                        <td style="padding:8px 6px;">${Number(b.odd || 0).toFixed(2)}</td>
                        <td style="padding:8px 6px;">$${Number(b.amount || 0).toLocaleString()}</td>
                        <td style="padding:8px 6px;color:#34d399;">$${Number(b.payout || 0).toLocaleString()}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
            </div>
          `}
        </div>
      </div>
    `;
  });

  frame.innerHTML = html;

  // 展開/收合（手風琴模式：點開一場，自動收起其他場）
  frame.querySelectorAll("[data-rec-toggle]").forEach(el => {
    el.addEventListener("click", () => {
      const key = "rec_" + el.dataset.recToggle;
      const wasOpen = state.openMatchIds.has(key);
      for (const k of Array.from(state.openMatchIds)) {
        if (k.startsWith("rec_")) state.openMatchIds.delete(k);
      }
      if (!wasOpen) state.openMatchIds.add(key);
      rerender();
    });
  });

  // 複製對帳單（莊家複製全部，賭客只複製自己的）
  document.getElementById("btn-copy-line")?.addEventListener("click", () => {
    const titlePrefix = isAdmin ? `【${SPORT_NAMES[state.sport]} 對帳單】` : `【${SPORT_NAMES[state.sport]} ${myName} 的注單】`;
    let text = `${titlePrefix}\n總投注：$${totalAmount.toLocaleString()} / 共 ${totalCount} 筆\n`;
    sportMatches.forEach(m => {
      const mb = sportBets.filter(b => b.matchId === m.id);
      if (mb.length === 0) return;
      const mt = mb.reduce((s, b) => s + (Number(b.amount) || 0), 0);
      text += `\n■ ${m.title}（$${mt.toLocaleString()}）\n`;
      mb.forEach(b => {
        text += `- ${b.bettor}｜${b.market}/${b.selection}｜$${Number(b.amount).toLocaleString()} (@${Number(b.odd).toFixed(2)})\n`;
      });
    });
    navigator.clipboard.writeText(text).then(
      () => alert(isAdmin ? "已複製 LINE 對帳單到剪貼簿！" : "已複製你的個人注單到剪貼簿！"),
      () => alert("複製失敗，請手動選取複製。")
    );
  });
}