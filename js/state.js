export const DEFAULT_MATCHES = [
  {
    id: "bball_001",
    sport: "basketball",
    title: "林森公園友誼賽 - 林森小楊董 VS 松山夏CEO",
    rule: "13分制 • 三分算2分 • 國際盤口",
    deadline: "2026-12-31T23:59",
    manualLock: false,
    ouLine: 19.5,
    p1: {
      name: "林森小楊董",
      age: "31歲 / 一年未出戰",
      sub: "受讓方 • 獨贏 2.10",
      tags: [
        { text: "⚡ 鬼之切入", color: "purple" },
        { text: "🦘 村田瘋狗", color: "purple" },
        { text: "💪 硬漢體質", color: "blue" },
        { text: "🎯 街球王", color: "green" },
        { text: "🏀 平凡控球", color: "white" },
        { text: "❄️ 遠距投射", color: "red" }
      ]
    },
    p2: {
      name: "松山夏CEO",
      age: "33歲 / 一年未出戰",
      sub: "前麗山高中校隊 • 半導體設備採購天才新秀 • 熱門方",
      tags: [
        { text: "🛡️ 鐵之防守", color: "purple" },
        { text: "🧠 OSU校內冠軍", color: "purple" },
        { text: "⚡ 控衛之鬼", color: "blue" },
        { text: "👟 麗山校隊", color: "green" },
        { text: "🚫 投球失憶症", color: "red" }
      ]
    },
    odds: { ml1: 2.10, ml2: 1.80, oeOdd: 1.90, oeEven: 1.90, over: 1.90, under: 1.90 }
  },
  {
    id: "pb_001",
    sport: "pickleball",
    title: "匹克球友誼單打 - 待定選手 A VS 待定選手 B",
    rule: "11分制 • 贏兩分",
    deadline: "2026-12-31T23:59",
    manualLock: false,
    ouLine: 18.5,
    p1: { name: "選手 A", age: "-", sub: "熱身準備中", tags: [{ text: "🏓 穩定抽球", color: "blue" }] },
    p2: { name: "選手 B", age: "-", sub: "熱身準備中", tags: [{ text: "🛡️ 網前截擊", color: "green" }] },
    odds: { ml1: 1.90, ml2: 1.90, oeOdd: 1.90, oeEven: 1.90, over: 1.90, under: 1.90 }
  },
  {
    id: "tn_001",
    sport: "tennis",
    title: "網球友誼賽 - 待定選手 A VS 待定選手 B",
    rule: "一盤六局 • 搶七制",
    deadline: "2026-12-31T23:59",
    manualLock: false,
    ouLine: 9.5,
    p1: { name: "選手 A", age: "-", sub: "待開賽", tags: [{ text: "🎾 底線強攻", color: "purple" }] },
    p2: { name: "選手 B", age: "-", sub: "待開賽", tags: [{ text: "⚡ 發球上網", color: "blue" }] },
    odds: { ml1: 1.95, ml2: 1.85, oeOdd: 1.90, oeEven: 1.90, over: 1.90, under: 1.90 }
  },
  {
    id: "bm_001",
    sport: "badminton",
    title: "羽球友誼賽 - 待定選手 A VS 待定選手 B",
    rule: "21分制 • 三戰兩勝",
    deadline: "2026-12-31T23:59",
    manualLock: false,
    ouLine: 36.5,
    p1: { name: "選手 A", age: "-", sub: "待開賽", tags: [{ text: "🏸 殺球重砲", color: "purple" }] },
    p2: { name: "選手 B", age: "-", sub: "待開賽", tags: [{ text: "👟 全場跑動", color: "green" }] },
    odds: { ml1: 1.90, ml2: 1.90, oeOdd: 1.90, oeEven: 1.90, over: 1.90, under: 1.90 }
  }
];

export const SPORT_NAMES = {
  basketball: "🏀 籃球",
  pickleball: "🏓 匹克球",
  tennis: "🎾 網球",
  badminton: "🏸 羽球"
};

export const ADMIN_PASSWORD = "gs8888"; // 在這裡修改你的莊家密碼

export const state = {
  role: null, // "guest" | "admin" | null
  nav: "bet",
  sport: "basketball",
  matches: [...DEFAULT_MATCHES],
  bets: [],
  openMatchIds: new Set(),
  selectedBet: null,
  bettorName: "",
  betAmount: 0,
  isSubmitting: false
};

export function isMatchLocked(m) {
  if (m.manualLock) return { locked: true, reason: "莊家已手動暫停下注" };
  if (m.deadline && new Date() > new Date(m.deadline)) {
    return { locked: true, reason: "已超過截止時間，系統自動鎖盤" };
  }
  return { locked: false, reason: "" };
}