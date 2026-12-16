// Логика админ-панели: проверка прав, добавление/редактирование/удаление игр и загрузка обложек
import { auth, db, ADMIN_EMAIL } from "./firebase-config.js";
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const adminUserBadge = document.getElementById("adminUserBadge");
const adminLogoutBtn = document.getElementById("adminLogoutBtn");
const accessDeniedBox = document.getElementById("accessDeniedBox");
const adminPanelContent = document.getElementById("adminPanelContent");
const adminMessage = document.getElementById("adminMessage");

const adminGameForm = document.getElementById("adminGameForm");
const formHeading = document.getElementById("formHeading");
const editGameIdInput = document.getElementById("editGameId");
const cancelEditBtn = document.getElementById("cancelEditBtn");
const adminCoverFile = document.getElementById("adminCoverFile");
const adminImageUrl = document.getElementById("adminImageUrl");
const adminGamesTableBody = document.getElementById("adminGamesTableBody");

let gamesCache = [];
let uploadedAdminCover = "";

function showAdminMessage(text, isError = false) {
  adminMessage.textContent = text;
  adminMessage.className = `message-box ${isError ? "message-error" : "message-success"}`;
}

function parseTags(rawTags) {
  return String(rawTags || "")
    .split(",")
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);
}

function readUploadedCoverAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 640;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.onerror = reject;
      img.src = String(reader.result || "");
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function resetAdminForm() {
  adminGameForm.reset();
  editGameIdInput.value = "";
  uploadedAdminCover = "";
  formHeading.textContent = "Добавить новую игру";
  cancelEditBtn.classList.add("hidden");
}

function startEditGame(game) {
  editGameIdInput.value = game.id;
  document.getElementById("adminTitle").value = game.title || "";
  document.getElementById("adminGenre").value = game.genre || "RPG";
  document.getElementById("adminCategory").value = game.category || "PC";
  document.getElementById("adminRating").value = game.rating ?? 8.0;
  document.getElementById("adminTags").value = Array.isArray(game.tags) ? game.tags.join(", ") : "";

  const isDataUrl = String(game.imageUrl || "").startsWith("data:image");
  uploadedAdminCover = isDataUrl ? game.imageUrl : "";
  adminImageUrl.value = isDataUrl ? "" : (game.imageUrl || "");
  document.getElementById("adminDescription").value = game.description || "";

  formHeading.textContent = "Редактировать игру";
  cancelEditBtn.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function loadAdminGames() {
  try {
    const snapshot = await getDocs(collection(db, "games"));
    gamesCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderAdminTable();
  } catch (error) {
    console.error("Ошибка загрузки списка игр в админ-панели:", error);
    showAdminMessage("Не удалось загрузить список игр из Firestore.", true);
  }
}

function renderAdminTable() {
  adminGamesTableBody.innerHTML = "";

  if (gamesCache.length === 0) {
    adminGamesTableBody.innerHTML = '<tr><td colspan="6">Записей в коллекции games пока нет.</td></tr>';
    return;
  }

  for (const game of gamesCache) {
    const row = document.createElement("tr");
    const tagsText = Array.isArray(game.tags) ? game.tags.join(", ") : "";

    const titleCell = document.createElement("td");
    titleCell.textContent = game.title || "";

    const genreCell = document.createElement("td");
    genreCell.textContent = game.genre || "";

    const categoryCell = document.createElement("td");
    categoryCell.textContent = game.category || "";

    const tagsCell = document.createElement("td");
    tagsCell.textContent = tagsText;

    const ratingCell = document.createElement("td");
    ratingCell.textContent = String(game.rating ?? "");

    const actionsCell = document.createElement("td");
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-sm";
    editBtn.textContent = "Изменить";
    editBtn.style.marginRight = "6px";
    editBtn.addEventListener("click", () => startEditGame(game));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-sm btn-danger";
    deleteBtn.textContent = "Удалить";
    deleteBtn.addEventListener("click", () => handleDeleteGame(game.id));

    actionsCell.append(editBtn, deleteBtn);
    row.append(titleCell, genreCell, categoryCell, tagsCell, ratingCell, actionsCell);
    adminGamesTableBody.appendChild(row);
  }
}

async function handleDeleteGame(gameId) {
  try {
    await deleteDoc(doc(db, "games", gameId));
    gamesCache = gamesCache.filter((item) => item.id !== gameId);
    renderAdminTable();
    showAdminMessage("Запись удалена из каталога.");
  } catch (error) {
    console.error("Ошибка удаления записи:", error);
    showAdminMessage("Не удалось удалить запись.", true);
  }
}

adminCoverFile.addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    uploadedAdminCover = await readUploadedCoverAsDataUrl(file);
  } catch (error) {
    console.error("Ошибка загрузки файла в админке:", error);
    showAdminMessage("Не удалось обработать файл обложки.", true);
  }
});

adminGameForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const gamePayload = {
    title: document.getElementById("adminTitle").value.trim(),
    genre: document.getElementById("adminGenre").value,
    category: document.getElementById("adminCategory").value,
    rating: Number(document.getElementById("adminRating").value),
    tags: parseTags(document.getElementById("adminTags").value),
    imageUrl: uploadedAdminCover || adminImageUrl.value.trim(),
    description: document.getElementById("adminDescription").value.trim()
  };

  const editingId = editGameIdInput.value;

  try {
    if (editingId) {
      await updateDoc(doc(db, "games", editingId), gamePayload);
      showAdminMessage("Данные игры обновлены.");
    } else {
      await addDoc(collection(db, "games"), gamePayload);
      showAdminMessage("Новая игра добавлена в каталог.");
    }
    resetAdminForm();
    await loadAdminGames();
  } catch (error) {
    console.error("Ошибка сохранения записи игры:", error);
    showAdminMessage("Ошибка при сохранении данных в Firestore.", true);
  }
});

cancelEditBtn.addEventListener("click", resetAdminForm);

adminLogoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});

onAuthStateChanged(auth, async (user) => {
  const isAdmin = Boolean(user && user.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase());

  if (!isAdmin) {
    adminUserBadge.textContent = "Доступ ограничен";
    adminLogoutBtn.classList.add("hidden");
    adminPanelContent.classList.add("hidden");
    accessDeniedBox.classList.remove("hidden");

    setTimeout(() => {
      window.location.href = "index.html";
    }, 2000);
    return;
  }

  adminUserBadge.textContent = `Администратор: ${user.email}`;
  adminLogoutBtn.classList.remove("hidden");
  accessDeniedBox.classList.add("hidden");
  adminPanelContent.classList.remove("hidden");
  await loadAdminGames();
});
