import { collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { state, SPORT_NAMES, isMatchLocked } from "./state.js";

// ===== Telegram Bot 下注通知設定 =====
const TG_BOT_TOKEN = "9256438028:AAGUgkp8jjG6co6cV81R9yS2VDwSbhY8QVo";
const TG_CHAT_ID = "5086480973";

async function sendTelegramNotify(bet) {
  if (!TG_BOT_TOKEN || !TG_CHAT_ID || TG_BOT_TOKEN.includes("貼上")) return;
  const text = [
    "🎯 新注單通知！",
    `賽事：${bet.matchTitle}`,
    `玩家：${bet.bettor}`,
    `盤口：${bet.market} / ${bet.selection} (@${Number(bet.odd).toFixed(2)})`,
    `金額：$${Number(bet.amount).toLocaleString()}（預估派彩 $${Number(bet.payout).toLocaleString()}）`
  ].join("\n");

  try {
    await fetch(`https://api.telegram.org/bot${TG_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: TG_CHAT_ID,
        text
      })
    });
  } catch (err) {
    console.warn("Telegram 通知發送失敗：", err);
  }
}

function renderOddBtn(m, market, label, odd, locked, sel) {
  const isSelected = sel && sel.market === market && sel.label === label;
  return `
    <button class="odd-btn ${isSelected ? "selected" : ""}"
      data-mid="${m.id}" data-market="${market}" data-label="${label}" data-odd="${odd}"
      ${locked ? "disabled" : ""}>
      <span>${label}</span>
      <span class="odd-val">${Number(odd).toFixed(2)}</span>
    </button>
  `;
}

// 依據獨贏盤賠率自動判斷熱門方 / 受讓方 / 均勢盤
function getFavUnderdogText(oddSelf, oddOther, baseSub = "") {
  const a = Number(oddSelf);
  const b = Number(oddOther);
  let roleTag = "均勢盤";
  if (a < b) roleTag = "熱門方";
  else if (a > b) roleTag = "受讓方";

  // 清掉舊介紹裡可能殘留的「熱門方 / 受讓方 / 獨贏」字眼，避免重複
  const cleanSub = (baseSub || "")
    .replace(/(受讓方|熱門方|均勢盤)(\s*•\s*獨贏\s*[\d.]+)?/g, "")
    .replace(/^[\s•]+|[\s•]+$/g, "");

  const autoText = `${roleTag} • 獨贏 ${a.toFixed(2)}`;
  return cleanSub ? `${cleanSub} • ${autoText}` : autoText;
}

// 計算並繪製該場「獨贏盤」的下注熱門度（僅顯示 % 數，熱門方燃燒特效）
function renderMlHeatBar(m) {
  const mlBets = state.bets.filter(b => b.matchId === m.id && b.market === "獨贏");
  const amt1 = mlBets
    .filter(b => b.selection === m.p1.name)
    .reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  const amt2 = mlBets
    .filter(b => b.selection === m.p2.name)
    .reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  const total = amt1 + amt2;

  if (total === 0) {
    return `
      <div class="ml-heat-box">
        <div class="ml-heat-labels">
          <span class="ml-heat-side">${m.p1.name} 0%</span>
          <span style="font-size:0.75rem;color:var(--text-muted);">目前尚無獨贏下注</span>
          <span class="ml-heat-side">0% ${m.p2.name}</span>
        </div>
        <div class="ml-heat-bar">
          <div class="ml-heat-seg" style="width:50%;"></div>
          <div class="ml-heat-seg" style="width:50%;"></div>
        </div>
      </div>
    `;
  }

  const pct1 = Math.round((amt1 / total) * 100);
  const pct2 = 100 - pct1;
  const p1Hot = amt1 > amt2;
  const p2Hot = amt2 > amt1;

  return `
    <div class="ml-heat-box">
      <div class="ml-heat-labels">
        <span class="ml-heat-side ${p1Hot ? "hot" : ""}">
          ${p1Hot ? `<span class="flame-icon">🔥</span>` : ""}
          ${m.p1.name} ${pct1}%
        </span>
        <span class="ml-heat-side ${p2Hot ? "hot" : ""}">
          ${pct2}% ${m.p2.name}
          ${p2Hot ? `<span class="flame-icon">🔥</span>` : ""}
        </span>
      </div>
      <div class="ml-heat-bar">
        <div class="ml-heat-seg ${p1Hot ? "hot" : ""}" style="width:${pct1}%;"></div>
        <div class="ml-heat-seg ${p2Hot ? "hot" : ""}" style="width:${pct2}%;"></div>
      </div>
    </div>
  `;
}

export function renderBetView(frame, rerender) {
  const list = state.matches.filter(m => m.sport === state.sport);
  let html = `
    <div class="page-header">
      <div>
        <div class="page-title">${SPORT_NAMES[state.sport]} — 賽事盤口</div>
        <div class="page-desc">點擊賽事卡片展開對戰詳情與下注選項；超過截止時間自動暫停下注。</div>
      </div>
    </div>
  `;

  if (list.length === 0) {
    html += `<div class="panel-box" style="color:var(--text-muted);">目前此運動分類尚無賽事。</div>`;
    frame.innerHTML = html;
    return;
  }

  list.forEach(m => {
    const isOpen = state.openMatchIds.has(m.id);
    const lock = isMatchLocked(m);
    const markets = m.markets || { ml: true, ou: true, oe: true };
    const sel = state.selectedBet && state.selectedBet.matchId === m.id ? state.selectedBet : null;
    const estPayout = sel ? Math.round((Number(state.betAmount) || 0) * sel.odd) : 0;

    const p1SubText = markets.ml !== false
      ? getFavUnderdogText(m.odds.ml1, m.odds.ml2, m.p1.sub)
      : (m.p1.sub || "");
    const p2SubText = markets.ml !== false
      ? getFavUnderdogText(m.odds.ml2, m.odds.ml1, m.p2.sub)
      : (m.p2.sub || "");

    const hasAnyMarket = markets.ml !== false || markets.ou !== false || markets.oe !== false;

    html += `
      <div class="match-card ${isOpen ? "open" : ""}">
        <div class="match-header" data-toggle="${m.id}">
          <div class="match-info-left">
            <div class="match-title-row">
              <span class="badge badge-sport">${SPORT_NAMES[m.sport]}</span>
              <span class="match-title">${m.title}</span>
              <span class="badge ${lock.locked ? "badge-closed" : "badge-open"}">${lock.locked ? "已鎖盤" : "開放投注中"}</span>
            </div>
            <div class="match-meta">
              <span>規則：${m.rule}</span>
              <span>截止時間：${(m.deadline || "").replace("T", " ")}</span>
            </div>
          </div>
          <div class="chevron">▼</div>
        </div>

        <div class="match-body">
          ${lock.locked ? `<div class="lock-banner">⚠️ ${lock.reason}</div>` : ""}
          <div class="players-grid">
            <div class="player-card">
              <div class="player-name">${m.p1.name} <span style="font-size:0.78rem;color:var(--text-muted);">(${m.p1.age})</span></div>
              <div class="player-sub">${p1SubText}</div>
              <div class="tags-wrap">${(m.p1.tags || []).map(t => `<span class="tag tag-${t.color}">${t.text}</span>`).join("")}</div>
            </div>
            <div class="player-card">
              <div class="player-name">${m.p2.name} <span style="font-size:0.78rem;color:var(--text-muted);">(${m.p2.age})</span></div>
              <div class="player-sub">${p2SubText}</div>
              <div class="tags-wrap">${(m.p2.tags || []).map(t => `<span class="tag tag-${t.color}">${t.text}</span>`).join("")}</div>
            </div>
          </div>

          <div class="bet-layout">
            <div>
              ${!hasAnyMarket ? `<div class="panel-box" style="color:var(--text-muted);">莊家尚未開放任何盤口。</div>` : ""}
              ${markets.ml !== false ? `
              <div class="market-block">
                <div class="market-title">獨贏盤 (Moneyline)</div>
                <div class="odds-row">
                  ${renderOddBtn(m, "獨贏", m.p1.name, m.odds.ml1, lock.locked, sel)}
                  ${renderOddBtn(m, "獨贏", m.p2.name, m.odds.ml2, lock.locked, sel)}
                </div>
                ${renderMlHeatBar(m)}
              </div>` : ""}
              ${markets.ou !== false ? `
              <div class="market-block">
                <div class="market-title">大小分盤 (總分 ${m.ouLine})</div>
                <div class="odds-row">
                  ${renderOddBtn(m, "大小分", `大分 (> ${m.ouLine})`, m.odds.over, lock.locked, sel)}
                  ${renderOddBtn(m, "大小分", `小分 (< ${m.ouLine})`, m.odds.under, lock.locked, sel)}
                </div>
              </div>` : ""}
              ${markets.oe !== false ? `
              <div class="market-block">
                <div class="market-title">總分單雙</div>
                <div class="odds-row">
                  ${renderOddBtn(m, "單雙", "單數", m.odds.oeOdd, lock.locked, sel)}
                  ${renderOddBtn(m, "單雙", "雙數", m.odds.oeEven, lock.locked, sel)}
                </div>
              </div>` : ""}
            </div>

            <div class="slip-box">
              <div class="slip-title">純單注下注單 (Bet Slip)</div>
              ${sel ? `
                <div style="font-size:0.86rem;margin-bottom:12px;line-height:1.5;">
                  <div>項目：<strong>${sel.market}</strong></div>
                  <div>選項：<strong style="color:var(--gold);">${sel.label}</strong> (@ ${sel.odd})</div>
                </div>
                <div class="form-group">
                  <label class="form-label">你的暱稱</label>
                  <input type="text" class="form-input" id="input-name" value="${state.bettorName}" readonly
                    style="opacity:0.75;cursor:not-allowed;color:var(--text-muted);" />
                </div>
                <div class="form-group">
                  <label class="form-label">下注金額 (預設 0)</label>
                  <input type="number" min="0" class="form-input no-spinner" id="input-amount" value="${state.betAmount}" />
                  <div class="quick-amt-row">
                    <button type="button" class="quick-amt-btn" data-add-amt="100">+100</button>
                    <button type="button" class="quick-amt-btn" data-add-amt="500">+500</button>
                    <button type="button" class="quick-amt-btn" data-add-amt="1000">+1000</button>
                    <button type="button" class="quick-amt-btn" data-add-amt="2000">+2000</button>
                    <button type="button" class="quick-amt-btn clear" id="btn-clear-amt">清除</button>
                  </div>
                </div>
                <div class="payout-box">
                  <span>預估派彩：</span>
                  <strong style="color:#34d399;">$${estPayout}</strong>
                </div>
                <button class="btn-primary" id="btn-submit-bet" ${lock.locked || state.isSubmitting ? "disabled" : ""}>
                  ${state.isSubmitting ? "送出中..." : "確認送出注單"}
                </button>
              ` : `<div class="slip-empty">尚未選取盤口選項<br/>請點擊左側任一賠率進行試算與下注</div>`}
            </div>
          </div>
        </div>
      </div>
    `;
  });

  frame.innerHTML = html;

  // 展開/收合（手風琴模式：點開一場，自動收起其他場）
  frame.querySelectorAll("[data-toggle]").forEach(el => {
    el.addEventListener("click", () => {
      const id = el.dataset.toggle;
      const wasOpen = state.openMatchIds.has(id);
      for (const k of Array.from(state.openMatchIds)) {
        if (!k.startsWith("adm_") && !k.startsWith("rec_")) state.openMatchIds.delete(k);
      }
      if (!wasOpen) state.openMatchIds.add(id);
      rerender();
    });
  });

  frame.querySelectorAll(".odd-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      state.selectedBet = {
        matchId: btn.dataset.mid,
        market: btn.dataset.market,
        label: btn.dataset.label,
        odd: Number(btn.dataset.odd)
      };
      rerender();
    });
  });

  const amtInput = document.getElementById("input-amount");
  const updatePayoutUI = () => {
    const pBox = frame.querySelector(".payout-box strong");
    if (pBox && state.selectedBet) {
      pBox.textContent = "$" + Math.round(state.betAmount * state.selectedBet.odd);
    }
  };

  if (amtInput) {
    amtInput.addEventListener("input", e => {
      state.betAmount = Math.max(0, Number(e.target.value) || 0);
      updatePayoutUI();
    });
  }

  // 快速加碼按鈕（+100 / +500 / +1000 / +2000）
  frame.querySelectorAll("[data-add-amt]").forEach(btn => {
    btn.addEventListener("click", () => {
      const add = Number(btn.dataset.addAmt) || 0;
      state.betAmount = (Number(state.betAmount) || 0) + add;
      if (amtInput) amtInput.value = state.betAmount;
      updatePayoutUI();
    });
  });

  // 清除金額按鈕
  document.getElementById("btn-clear-amt")?.addEventListener("click", () => {
    state.betAmount = 0;
    if (amtInput) amtInput.value = 0;
    updatePayoutUI();
  });

  const submitBtn = document.getElementById("btn-submit-bet");
  if (submitBtn) {
    submitBtn.addEventListener("click", async () => {
      const name = (state.bettorName || "").trim();
      const amount = Number(state.betAmount) || 0;
      if (!name) return alert("找不到登入暱稱，請重新登入！");
      if (amount <= 0) return alert("下注金額必須大於 0！");
      const m = state.matches.find(x => x.id === state.selectedBet.matchId);
      if (!m || isMatchLocked(m).locked) return alert("該場比賽已鎖盤，無法下注。");

      state.isSubmitting = true;
      rerender();
      try {
        await addDoc(collection(db, "bets"), {
          userId: state.userId || null,
          matchId: m.id,
          matchTitle: m.title,
          sport: m.sport,
          bettor: name,
          market: state.selectedBet.market,
          selection: state.selectedBet.label,
          odd: state.selectedBet.odd,
          amount,
          payout: Math.round(amount * state.selectedBet.odd),
          createdAt: serverTimestamp(),
          createdAtMs: Date.now()
        });
        const betData = {
          userId: state.userId || null,
          matchId: m.id,
          matchTitle: m.title,
          sport: m.sport,
          bettor: name,
          market: state.selectedBet.market,
          selection: state.selectedBet.label,
          odd: state.selectedBet.odd,
          amount,
          payout: Math.round(amount * state.selectedBet.odd),
          createdAt: serverTimestamp(),
          createdAtMs: Date.now()
        };
        await addDoc(collection(db, "bets"), betData);
        sendTelegramNotify(betData); // ← 補上這行，送出後即時通知你
        alert(`下注成功！\n玩家：${name}\n選項：${state.selectedBet.label} @ ${state.selectedBet.odd}\n金額：$${amount}`);
        state.betAmount = 0;
        state.selectedBet = null;
      } catch (err) {
        console.error(err);
        alert("送出失敗，請確認 Firebase Firestore 權限設定！");
      } finally {
        state.isSubmitting = false;
        rerender();
      }
    });
  }
}
