import { doc, setDoc, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { state, SPORT_NAMES, isMatchLocked } from "./state.js";

// 把 tags 陣列轉成好編輯的字串格式： "文字:顏色, 文字:顏色"
function tagsToText(tags = []) {
  return tags.map(t => `${t.text}:${t.color || "white"}`).join(", ");
}

// 把編輯好的字串轉回 tags 陣列
function textToTags(str = "") {
  const validColors = ["purple", "blue", "green", "white", "red"];
  return str
    .split(/[,，]/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(item => {
      const idx = item.lastIndexOf(":");
      if (idx === -1) return { text: item, color: "white" };
      const text = item.slice(0, idx).trim();
      const color = item.slice(idx + 1).trim().toLowerCase();
      return { text, color: validColors.includes(color) ? color : "white" };
    });
}

// 計算自動判定預覽文字
function getRolePreview(ml1, ml2) {
  const a = Number(ml1), b = Number(ml2);
  if (a < b) return { p1: "熱門方", p2: "受讓方" };
  if (a > b) return { p1: "受讓方", p2: "熱門方" };
  return { p1: "均勢盤", p2: "均勢盤" };
}

export function renderAdminView(frame, rerender) {
  const list = state.matches.filter(m => m.sport === state.sport);

  let html = `
    <div class="page-header">
      <div>
        <div class="page-title">${SPORT_NAMES[state.sport]} — 莊家控盤後台</div>
        <div class="page-desc">可新增比賽、勾選要開放的盤口、編輯雙方選手資訊與能力值；熱門方／受讓方由獨贏賠率自動判斷。</div>
      </div>
      <button class="btn-primary" id="btn-add-match" style="width:auto;padding:10px 18px;">➕ 新增${SPORT_NAMES[state.sport]}比賽</button>
    </div>
    <div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:14px;">
      💡 能力值標籤輸入格式：<code>標籤文字:顏色</code>，多組用逗號隔開。可用顏色：<code>purple</code>、<code>blue</code>、<code>green</code>、<code>white</code>、<code>red</code>
    </div>
  `;

  list.forEach(m => {
    const isOpen = state.openMatchIds.has("adm_" + m.id);
    const lock = isMatchLocked(m);
    const markets = m.markets || { ml: true, ou: true, oe: true };
    const rolePreview = getRolePreview(m.odds.ml1, m.odds.ml2);

    html += `
      <div class="match-card ${isOpen ? "open" : ""}">
        <div class="match-header" data-adm-toggle="${m.id}">
          <div class="match-info-left">
            <div class="match-title-row">
              <span class="match-title">${m.title}</span>
              <span class="badge ${lock.locked ? "badge-closed" : "badge-open"}">${lock.locked ? "已鎖盤" : "開放中"}</span>
            </div>
            <div class="match-meta"><span>截止：${(m.deadline || "").replace("T", " ")}</span></div>
          </div>
          <div class="chevron">▼</div>
        </div>

        <div class="match-body">
          <!-- 基本資訊 -->
          <div class="admin-grid">
            <div class="form-group">
              <label class="form-label">賽事標題</label>
              <input type="text" class="form-input" id="adm-title-${m.id}" value="${m.title}" />
            </div>
            <div class="form-group">
              <label class="form-label">規則說明</label>
              <input type="text" class="form-input" id="adm-rule-${m.id}" value="${m.rule || ""}" />
            </div>
            <div class="form-group">
              <label class="form-label">截止日期時間</label>
              <input type="datetime-local" class="form-input" id="adm-dl-${m.id}" value="${m.deadline || ""}" />
            </div>
          </div>

          <!-- 盤口開關與賠率（分組排版） -->
          <div style="border-top:1px solid var(--border);margin:14px 0;padding-top:14px;">
            <div class="market-title" style="margin-bottom:12px;">盤口開關與賠率設定</div>

            <!-- 1. 獨贏盤 -->
            <div style="background:rgba(255,255,255,0.03);border:1px solid var(--border);border-radius:10px;padding:12px 14px;margin-bottom:10px;">
              <label style="display:flex;align-items:center;gap:8px;font-size:0.9rem;font-weight:700;cursor:pointer;margin-bottom:10px;">
                <input type="checkbox" id="adm-mkt-ml-${m.id}" ${markets.ml !== false ? "checked" : ""} />
                開放「獨贏盤」
              </label>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;">
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label">${m.p1.name} 獨贏 (${rolePreview.p1})</label>
                  <input type="number" step="0.01" class="form-input" id="adm-ml1-${m.id}" value="${m.odds.ml1}" />
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label">${m.p2.name} 獨贏 (${rolePreview.p2})</label>
                  <input type="number" step="0.01" class="form-input" id="adm-ml2-${m.id}" value="${m.odds.ml2}" />
                </div>
              </div>
            </div>

            <!-- 2. 大小分盤 -->
            <div style="background:rgba(255,255,255,0.03);border:1px solid var(--border);border-radius:10px;padding:12px 14px;margin-bottom:10px;">
              <label style="display:flex;align-items:center;gap:8px;font-size:0.9rem;font-weight:700;cursor:pointer;margin-bottom:10px;">
                <input type="checkbox" id="adm-mkt-ou-${m.id}" ${markets.ou !== false ? "checked" : ""} />
                開放「大小分盤」
              </label>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;">
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label">大小分總分線</label>
                  <input type="number" step="0.5" class="form-input" id="adm-ou-${m.id}" value="${m.ouLine}" />
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label">大分賠率</label>
                  <input type="number" step="0.01" class="form-input" id="adm-over-${m.id}" value="${m.odds.over}" />
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label">小分賠率</label>
                  <input type="number" step="0.01" class="form-input" id="adm-under-${m.id}" value="${m.odds.under}" />
                </div>
              </div>
            </div>

            <!-- 3. 總分單雙 -->
            <div style="background:rgba(255,255,255,0.03);border:1px solid var(--border);border-radius:10px;padding:12px 14px;">
              <label style="display:flex;align-items:center;gap:8px;font-size:0.9rem;font-weight:700;cursor:pointer;margin-bottom:10px;">
                <input type="checkbox" id="adm-mkt-oe-${m.id}" ${markets.oe !== false ? "checked" : ""} />
                開放「總分單雙」
              </label>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;">
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label">單數賠率</label>
                  <input type="number" step="0.01" class="form-input" id="adm-odd-${m.id}" value="${m.odds.oeOdd}" />
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label">雙數賠率</label>
                  <input type="number" step="0.01" class="form-input" id="adm-even-${m.id}" value="${m.odds.oeEven}" />
                </div>
              </div>
            </div>
          </div>

          <!-- 選手 1 資訊 -->
          <div style="border-top:1px solid var(--border);margin:14px 0;padding-top:14px;">
            <div class="market-title">選手 1 資訊（目前判定：${rolePreview.p1}）</div>
            <div class="admin-grid">
              <div class="form-group">
                <label class="form-label">名稱</label>
                <input type="text" class="form-input" id="adm-p1-name-${m.id}" value="${m.p1.name || ""}" />
              </div>
              <div class="form-group">
                <label class="form-label">年齡 / 近況</label>
                <input type="text" class="form-input" id="adm-p1-age-${m.id}" value="${m.p1.age || ""}" />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">介紹（不用寫熱門/受讓，系統會自動加上）</label>
              <input type="text" class="form-input" id="adm-p1-sub-${m.id}" value="${m.p1.sub || ""}" />
            </div>
            <div class="form-group">
              <label class="form-label">能力值標籤（格式：<code>文字:顏色</code>，逗號隔開）</label>
              <input type="text" class="form-input" id="adm-p1-tags-${m.id}" value="${tagsToText(m.p1.tags)}" />
            </div>
          </div>

          <!-- 選手 2 資訊 -->
          <div style="border-top:1px solid var(--border);margin:14px 0;padding-top:14px;">
            <div class="market-title">選手 2 資訊（目前判定：${rolePreview.p2}）</div>
            <div class="admin-grid">
              <div class="form-group">
                <label class="form-label">名稱</label>
                <input type="text" class="form-input" id="adm-p2-name-${m.id}" value="${m.p2.name || ""}" />
              </div>
              <div class="form-group">
                <label class="form-label">年齡 / 近況</label>
                <input type="text" class="form-input" id="adm-p2-age-${m.id}" value="${m.p2.age || ""}" />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">介紹（不用寫熱門/受讓，系統會自動加上）</label>
              <input type="text" class="form-input" id="adm-p2-sub-${m.id}" value="${m.p2.sub || ""}" />
            </div>
            <div class="form-group">
              <label class="form-label">能力值標籤（格式：<code>文字:顏色</code>，逗號隔開）</label>
              <input type="text" class="form-input" id="adm-p2-tags-${m.id}" value="${tagsToText(m.p2.tags)}" />
            </div>
          </div>

          <!-- 操作列 -->
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:space-between;border-top:1px solid var(--border);padding-top:14px;">
            <label style="font-size:0.88rem;display:flex;align-items:center;gap:6px;cursor:pointer;">
              <input type="checkbox" id="adm-lock-${m.id}" ${m.manualLock ? "checked" : ""} /> 手動暫停下注（鎖盤）
            </label>
            <div style="display:flex;gap:10px;">
              <button class="btn-secondary" style="color:#f87171;border-color:rgba(248,113,113,0.4);" data-del="${m.id}">刪除賽事</button>
              <button class="btn-primary" style="width:auto;padding:10px 22px;" data-save="${m.id}">儲存並同步到雲端</button>
            </div>
          </div>
        </div>
      </div>
    `;
  });

  frame.innerHTML = html;

  // 新增比賽（手風琴模式：順便收起其他場）
  document.getElementById("btn-add-match")?.addEventListener("click", async () => {
    const newId = `${state.sport}_${Date.now()}`;
    const newMatch = {
      id: newId,
      sport: state.sport,
      title: `新${SPORT_NAMES[state.sport]}友誼賽 - 選手A VS 選手B`,
      rule: "待設定規則",
      deadline: "2026-12-31T23:59",
      manualLock: false,
      ouLine: 18.5,
      markets: { ml: true, ou: true, oe: true },
      p1: { name: "選手A", age: "-", sub: "熱身準備中", tags: [{ text: "⚡ 新星", color: "blue" }] },
      p2: { name: "選手B", age: "-", sub: "熱身準備中", tags: [{ text: "🛡️ 穩健", color: "green" }] },
      odds: { ml1: 1.90, ml2: 1.90, oeOdd: 1.90, oeEven: 1.90, over: 1.90, under: 1.90 }
    };
    try {
      await setDoc(doc(db, "matches", newId), newMatch);
      for (const k of Array.from(state.openMatchIds)) {
        if (k.startsWith("adm_")) state.openMatchIds.delete(k);
      }
      state.openMatchIds.add("adm_" + newId);
      alert("已新增比賽！請展開卡片編輯詳細資訊。");
    } catch (err) {
      console.error(err);
      alert("新增失敗，請確認 Firebase Firestore 權限設定！");
    }
  });

  // 展開/收合（手風琴模式：點開一場，自動收起其他場）
  frame.querySelectorAll("[data-adm-toggle]").forEach(el => {
    el.addEventListener("click", () => {
      const key = "adm_" + el.dataset.admToggle;
      const wasOpen = state.openMatchIds.has(key);
      for (const k of Array.from(state.openMatchIds)) {
        if (k.startsWith("adm_")) state.openMatchIds.delete(k);
      }
      if (!wasOpen) state.openMatchIds.add(key);
      rerender();
    });
  });

  // 儲存修改
  frame.querySelectorAll("[data-save]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.save;
      try {
        await updateDoc(doc(db, "matches", id), {
          title: document.getElementById(`adm-title-${id}`).value.trim(),
          rule: document.getElementById(`adm-rule-${id}`).value.trim(),
          deadline: document.getElementById(`adm-dl-${id}`).value,
          manualLock: document.getElementById(`adm-lock-${id}`).checked,
          ouLine: Number(document.getElementById(`adm-ou-${id}`).value) || 0,
          markets: {
            ml: document.getElementById(`adm-mkt-ml-${id}`).checked,
            ou: document.getElementById(`adm-mkt-ou-${id}`).checked,
            oe: document.getElementById(`adm-mkt-oe-${id}`).checked
          },
          odds: {
            ml1: Number(document.getElementById(`adm-ml1-${id}`).value) || 1.90,
            ml2: Number(document.getElementById(`adm-ml2-${id}`).value) || 1.90,
            over: Number(document.getElementById(`adm-over-${id}`).value) || 1.90,
            under: Number(document.getElementById(`adm-under-${id}`).value) || 1.90,
            oeOdd: Number(document.getElementById(`adm-odd-${id}`).value) || 1.90,
            oeEven: Number(document.getElementById(`adm-even-${id}`).value) || 1.90
          },
          p1: {
            name: document.getElementById(`adm-p1-name-${id}`).value.trim(),
            age: document.getElementById(`adm-p1-age-${id}`).value.trim(),
            sub: document.getElementById(`adm-p1-sub-${id}`).value.trim(),
            tags: textToTags(document.getElementById(`adm-p1-tags-${id}`).value)
          },
          p2: {
            name: document.getElementById(`adm-p2-name-${id}`).value.trim(),
            age: document.getElementById(`adm-p2-age-${id}`).value.trim(),
            sub: document.getElementById(`adm-p2-sub-${id}`).value.trim(),
            tags: textToTags(document.getElementById(`adm-p2-tags-${id}`).value)
          }
        });
        alert("比賽與盤口更新成功，已即時同步至雲端！");
      } catch (err) {
        console.error(err);
        alert("更新失敗，請確認 Firebase Firestore 權限設定！");
      }
    });
  });

  // 刪除賽事
  frame.querySelectorAll("[data-del]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.del;
      if (!confirm("確定要刪除這場比賽嗎？此動作無法復原。")) return;
      try {
        await deleteDoc(doc(db, "matches", id));
        alert("已刪除比賽！");
      } catch (err) {
        console.error(err);
        alert("刪除失敗！");
      }
    });
  });
}