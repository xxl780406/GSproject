import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-analytics.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDOo0KlnoQj3j7Am5dkBeH6DGfaYD7uwgY",
  authDomain: "gsprojectdb.firebaseapp.com",
  projectId: "gsprojectdb",
  storageBucket: "gsprojectdb.firebasestorage.app",
  messagingSenderId: "978928912575",
  appId: "1:978928912575:web:9cf6a1b32ab018d1e81e0a",
  measurementId: "G-ZC7MQFTF37"
};

const app = initializeApp(firebaseConfig);
getAnalytics(app);
export const db = getFirestore(app);