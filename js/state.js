export const SPORT_NAMES = {
  basketball: "🏀 籃球",
  pickleball: "🏓 匹克球",
  tennis: "🎾 網球",
  badminton: "🏸 羽球",
  tabletennis: "🏓 桌球",
  golf: "⛳ 高爾夫",
  darts: "🎯 飛鏢",
  esports: "🎮 電競",
  minigame: "🎲 小遊戲"
};

export const DEFAULT_MATCHES = [];

export const state = {
  role: "guest",          // "guest" | "admin"
  userId: null,
  bettorName: "",
  sport: "basketball",
  view: "bet",            // "bet" | "records" | "admin"
  matches: [],
  bets: [],
  openMatchIds: new Set(),
  selectedBet: null,      // { matchId, market, label, odd }
  betAmount: 0,
  isSubmitting: false
};

// 判斷該場賽事是否已填入最終比數
export function hasFinalScore(m) {
  if (!m || !m.finalScore) return false;
  const s1 = m.finalScore.p1;
  const s2 = m.finalScore.p2;
  return (
    s1 !== null && s1 !== undefined && s1 !== "" &&
    s2 !== null && s2 !== undefined && s2 !== ""
  );
}

// 取得賽事狀態（填上比數顯示「比賽結束」，未填比數鎖盤後顯示「已鎖盤」）
export function isMatchLocked(m) {
  if (hasFinalScore(m)) {
    return { locked: true, ended: true, reason: "比賽已結束（最終比數已開出）" };
  }
  if (m.manualLock) {
    return { locked: true, ended: false, reason: "莊家已手動鎖盤" };
  }
  if (m.deadline && new Date(m.deadline).getTime() <= Date.now()) {
    return { locked: true, ended: false, reason: "已超過截止時間，自動鎖盤" };
  }
  return { locked: false, ended: false, reason: "" };
}