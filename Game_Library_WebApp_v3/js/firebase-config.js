// Подключение модулей Firebase v10.12.2 через CDN и настройка конфигурации
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Вставьте сюда свои ключи из Firebase Console -> Project Settings -> General -> Your apps
const firebaseConfig = {
  apiKey: "AIzaSyDTa3aJHXptVskVd658yywzNF6N5CTWqxc",
  authDomain: "gamevault-library.firebaseapp.com",
  projectId: "gamevault-library",
  storageBucket: "gamevault-library.firebasestorage.app",
  messagingSenderId: "332983634862",
  appId: "1:332983634862:web:cd6efb9886552b7cd0163f"
};

// Укажите email администратора для доступа к административной панели
export const ADMIN_EMAIL = "asdserafim@gmail.com";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
