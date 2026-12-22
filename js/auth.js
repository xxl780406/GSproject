import { collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db } from "./firebase-config.js";

/**
 * 統一帳號密碼驗證（莊家與未來賭客都共用同一個 users 集合）
 * @param {string} username
 * @param {string} password
 * @param {string|null} requiredRole - 指定角色 ("admin" | "guest" | null)
 */
export async function loginWithAccount(username, password, requiredRole = null) {
  const q = query(
    collection(db, "users"),
    where("username", "==", username),
    where("password", "==", password)
  );
  const snap = await getDocs(q);

  if (snap.empty) {
    return { ok: false, message: "帳號或密碼錯誤！" };
  }

  const docSnap = snap.docs[0];
  const data = docSnap.data();

  if (requiredRole && data.role !== requiredRole) {
    return { ok: false, message: "此帳號沒有權限進入該身分！" };
  }

  return {
    ok: true,
    user: {
      userId: docSnap.id,
      role: data.role || "guest",
      displayName: data.displayName || data.username,
      balance: data.balance ?? null
    }
  };
}