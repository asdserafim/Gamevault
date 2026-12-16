// Клиентская логика: каталог, фильтры, сортировка, загрузка обложки, личный кабинет и CRUD в Firestore
import { auth, db, ADMIN_EMAIL } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

function buildCoverDataUri(title, genre, baseHex, accentHex) {
  const safeTitle = String(title || "Game").replace(/[<>&"']/g, "");
  const safeGenre = String(genre || "Catalog").replace(/[<>&"']/g, "").toUpperCase();
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
      <rect width="640" height="360" fill="${baseHex}"/>
      <circle cx="540" cy="70" r="140" fill="${accentHex}" fill-opacity="0.18"/>
      <rect x="36" y="210" width="56" height="4" rx="2" fill="${accentHex}"/>
      <text x="36" y="195" fill="${accentHex}" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="2">${safeGenre}</text>
      <text x="36" y="252" fill="#f0f6fc" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="700">${safeTitle}</text>
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

// Сжатие загруженного файла изображения до компактного Data URL для хранения в Firestore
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

const SEED_GAMES = [
  {
    title: "The Witcher 3: Wild Hunt",
    genre: "RPG",
    category: "PC",
    tags: ["одиночная", "открытый мир", "сюжет"],
    rating: 9.6,
    imageUrl: buildCoverDataUri("The Witcher 3: Wild Hunt", "RPG", "#16202c", "#3b82f6"),
    description: "Ролевая игра в открытом мире с разветвленным сюжетом и системой охоты на чудовищ."
  },
  {
    title: "Civilization VI",
    genre: "Strategy",
    category: "PC",
    tags: ["одиночная", "кооператив"],
    rating: 8.8,
    imageUrl: buildCoverDataUri("Civilization VI", "Strategy", "#18242b", "#10b981"),
    description: "Пошаговая глобальная стратегия о развитии государства от древности до современности."
  },
  {
    title: "It Takes Two",
    genre: "Adventure",
    category: "PlayStation",
    tags: ["кооператив", "сюжет"],
    rating: 9.1,
    imageUrl: buildCoverDataUri("It Takes Two", "Adventure", "#1d1e2c", "#60a5fa"),
    description: "Приключенческая игра, созданная специально для совместного прохождения вдвоем."
  },
  {
    title: "Counter-Strike 2",
    genre: "Shooter",
    category: "PC",
    tags: ["соревновательная", "кооператив"],
    rating: 8.2,
    imageUrl: buildCoverDataUri("Counter-Strike 2", "Shooter", "#1f242d", "#f59e0b"),
    description: "Командный тактический шутер с соревновательными режимами и регулярными обновлениями."
  },
  {
    title: "Hades",
    genre: "Action",
    category: "Nintendo Switch",
    tags: ["одиночная", "сюжет"],
    rating: 9.3,
    imageUrl: buildCoverDataUri("Hades", "Action", "#231b24", "#ef4444"),
    description: "Динамичный ролевой экшен с элементами рогалика и проработанными диалогами."
  },
  {
    title: "Hollow Knight",
    genre: "Indie",
    category: "Xbox",
    tags: ["одиночная", "открытый мир", "сюжет"],
    rating: 9.2,
    imageUrl: buildCoverDataUri("Hollow Knight", "Indie", "#151d28", "#38bdf8"),
    description: "Атмосферный инди-платформер с исследованием взаимосвязанного подземного королевства."
  }
];

const state = {
  games: [],
  searchQuery: "",
  selectedGenre: "all",
  selectedCategory: "all",
  selectedTag: "all",
  sortBy: "title-asc",
  currentUser: null,
  uploadedCoverDataUrl: ""
};

// DOM-элементы
const gamesGrid = document.getElementById("gamesGrid");
const catalogMessage = document.getElementById("catalogMessage");
const catalogCounter = document.getElementById("catalogCounter");
const statTotalGames = document.getElementById("statTotalGames");
const statAvgRating = document.getElementById("statAvgRating");

const searchInput = document.getElementById("searchInput");
const genreSelect = document.getElementById("genreSelect");
const categorySelect = document.getElementById("categorySelect");
const sortSelect = document.getElementById("sortSelect");
const tagsFilterBar = document.getElementById("tagsFilterBar");

const userStatusText = document.getElementById("userStatusText");
const openAuthBtn = document.getElementById("openAuthBtn");
const logoutBtn = document.getElementById("logoutBtn");
const adminNavItem = document.getElementById("adminNavItem");
const cabinetNavItem = document.getElementById("cabinetNavItem");
const heroCabinetBtn = document.getElementById("heroCabinetBtn");
const openAddGameBtn = document.getElementById("openAddGameBtn");

const cabinetSection = document.getElementById("cabinet");
const cabinetUserEmail = document.getElementById("cabinetUserEmail");
const cabinetGamesCount = document.getElementById("cabinetGamesCount");
const cabinetGamesTableBody = document.getElementById("cabinetGamesTableBody");
const cabinetAddGameBtn = document.getElementById("cabinetAddGameBtn");
const cabinetMessage = document.getElementById("cabinetMessage");

const authModal = document.getElementById("authModal");
const closeAuthModalBtn = document.getElementById("closeAuthModalBtn");
const authForm = document.getElementById("authForm");
const registerBtn = document.getElementById("registerBtn");
const authMessage = document.getElementById("authMessage");

const gameFormModal = document.getElementById("gameFormModal");
const gameFormModalTitle = document.getElementById("gameFormModalTitle");
const closeGameFormModalBtn = document.getElementById("closeGameFormModalBtn");
const gameEditorForm = document.getElementById("gameEditorForm");
const gameFormMessage = document.getElementById("gameFormMessage");
const modalEditGameId = document.getElementById("modalEditGameId");
const gameCoverFileInput = document.getElementById("gameCoverFileInput");
const gameImageInput = document.getElementById("gameImageInput");
const coverPreviewImg = document.getElementById("coverPreviewImg");

const detailsModal = document.getElementById("detailsModal");
const closeDetailsModalBtn = document.getElementById("closeDetailsModalBtn");
const detailsTitle = document.getElementById("detailsTitle");
const detailsContent = document.getElementById("detailsContent");

function showMessage(element, text, isError = false) {
  element.textContent = text;
  element.className = `message-box ${isError ? "message-error" : "message-success"}`;
}

function hideMessage(element) {
  element.className = "message-box hidden";
  element.textContent = "";
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = String(value ?? "");
  return div.innerHTML;
}

function parseTags(rawTags) {
  return String(rawTags || "")
    .split(",")
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);
}

function updateHeroStats() {
  const total = state.games.length;
  statTotalGames.textContent = String(total);
  if (total === 0) {
    statAvgRating.textContent = "0.0";
    return;
  }
  const sum = state.games.reduce((acc, g) => acc + (Number(g.rating) || 0), 0);
  statAvgRating.textContent = (sum / total).toFixed(1);
}

function syncTagButtonsUI() {
  tagsFilterBar.querySelectorAll(".tag-btn").forEach((item) => {
    item.classList.toggle("active", item.dataset.tag === state.selectedTag);
  });
}

// Отрисовка личного кабинета текущего пользователя
function renderUserCabinet() {
  if (!state.currentUser) {
    cabinetSection.classList.add("hidden");
    cabinetNavItem.classList.add("hidden");
    heroCabinetBtn.classList.add("hidden");
    return;
  }

  cabinetSection.classList.remove("hidden");
  cabinetNavItem.classList.remove("hidden");
  heroCabinetBtn.classList.remove("hidden");
  cabinetUserEmail.textContent = state.currentUser.email || "Пользователь";

  const userEmailLower = String(state.currentUser.email || "").toLowerCase();
  const isAdmin = userEmailLower === ADMIN_EMAIL.toLowerCase();
  const myGames = isAdmin
    ? state.games
    : state.games.filter((g) => String(g.createdBy || "").toLowerCase() === userEmailLower);

  cabinetGamesCount.textContent = String(myGames.length);
  cabinetGamesTableBody.innerHTML = "";

  if (myGames.length === 0) {
    cabinetGamesTableBody.innerHTML = '<tr><td colspan="5">У вас пока нет добавленных игр. Нажмите "+ Добавить игру".</td></tr>';
    return;
  }

  for (const game of myGames) {
    const row = document.createElement("tr");

    const titleTd = document.createElement("td");
    titleTd.textContent = game.title || "";

    const genreTd = document.createElement("td");
    genreTd.textContent = game.genre || "";

    const catTd = document.createElement("td");
    catTd.textContent = game.category || "";

    const ratingTd = document.createElement("td");
    ratingTd.textContent = String(game.rating ?? "");

    const actionsTd = document.createElement("td");
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-sm";
    editBtn.textContent = "Редактировать";
    editBtn.style.marginRight = "6px";
    editBtn.addEventListener("click", () => openGameModalForEdit(game));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-sm btn-danger";
    delBtn.textContent = "Удалить";
    delBtn.addEventListener("click", () => deleteGameRecord(game.id));

    actionsTd.append(editBtn, delBtn);
    row.append(titleTd, genreTd, catTd, ratingTd, actionsTd);
    cabinetGamesTableBody.appendChild(row);
  }
}

async function loadGamesFromFirestore() {
  hideMessage(catalogMessage);
  try {
    const gamesRef = collection(db, "games");
    const snapshot = await getDocs(gamesRef);

    if (snapshot.empty) {
      if (state.currentUser) {
        for (const item of SEED_GAMES) {
          await addDoc(gamesRef, { ...item, createdBy: state.currentUser.email });
        }
        const seededSnapshot = await getDocs(gamesRef);
        state.games = seededSnapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        }));
      } else {
        state.games = SEED_GAMES.map((item, idx) => ({ id: `demo-${idx}`, ...item }));
      }
    } else {
      state.games = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data()
      }));
    }

    updateHeroStats();
    renderFilteredGames();
    renderUserCabinet();
  } catch (error) {
    console.error("Ошибка чтения каталога из Firestore:", error);
    state.games = SEED_GAMES.map((item, idx) => ({ id: `demo-${idx}`, ...item }));
    updateHeroStats();
    renderFilteredGames();
    renderUserCabinet();
    showMessage(
      catalogMessage,
      "Отображен локальный демонстрационный каталог. Проверьте ключи в js/firebase-config.js и правила Firestore.",
      true
    );
  }
}

function getFilteredAndSortedGames() {
  const query = state.searchQuery.trim().toLowerCase();

  const filtered = state.games.filter((game) => {
    const titleMatch = !query || String(game.title || "").toLowerCase().includes(query);
    const genreMatch = state.selectedGenre === "all" || game.genre === state.selectedGenre;
    const categoryMatch = state.selectedCategory === "all" || game.category === state.selectedCategory;
    const gameTags = Array.isArray(game.tags) ? game.tags.map((t) => String(t).toLowerCase()) : [];
    const tagMatch = state.selectedTag === "all" || gameTags.includes(state.selectedTag.toLowerCase());
    return titleMatch && genreMatch && categoryMatch && tagMatch;
  });

  filtered.sort((a, b) => {
    if (state.sortBy === "rating-desc") {
      return (Number(b.rating) || 0) - (Number(a.rating) || 0);
    }
    if (state.sortBy === "rating-asc") {
      return (Number(a.rating) || 0) - (Number(b.rating) || 0);
    }
    return String(a.title || "").localeCompare(String(b.title || ""), "ru");
  });

  return filtered;
}

function renderFilteredGames() {
  const list = getFilteredAndSortedGames();
  gamesGrid.innerHTML = "";
  catalogCounter.textContent = `Показано игр: ${list.length} из ${state.games.length}`;

  if (list.length === 0) {
    gamesGrid.innerHTML = '<div class="info-card"><p>По заданным фильтрам игры не найдены.</p></div>';
    return;
  }

  for (const game of list) {
    const card = document.createElement("article");
    card.className = "game-card";

    const coverUrl = game.imageUrl || buildCoverDataUri(game.title, game.genre, "#16202c", "#3b82f6");
    const ratingVal = Number(game.rating || 0);
    const ratingClass = ratingVal >= 9.0 ? "rating-high" : "rating-mid";
    const tagsList = Array.isArray(game.tags) ? game.tags : [];
    const tagsHtml = tagsList
      .map((tag) => `<button type="button" class="tag-chip" data-chip-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`)
      .join("");

    card.innerHTML = `
      <div class="game-cover-wrap">
        <img src="${escapeHtml(coverUrl)}" alt="${escapeHtml(game.title)}" class="game-cover" />
        <span class="game-platform-badge">${escapeHtml(game.category)}</span>
      </div>
      <div class="game-body">
        <div class="game-top">
          <h3 class="game-title">${escapeHtml(game.title)}</h3>
          <span class="game-rating ${ratingClass}">${ratingVal.toFixed(1)}</span>
        </div>
        <p class="game-meta">Жанр: ${escapeHtml(game.genre)}</p>
        <p class="game-excerpt">${escapeHtml(game.description || "Описание отсутствует.")}</p>
        <div class="game-tags">${tagsHtml}</div>
        <div class="game-actions">
          <button type="button" class="btn btn-sm details-btn" data-id="${escapeHtml(game.id)}">Подробнее</button>
        </div>
      </div>
    `;

    card.querySelectorAll(".tag-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.selectedTag = chip.dataset.chipTag || "all";
        syncTagButtonsUI();
        renderFilteredGames();
      });
    });

    card.querySelector(".details-btn").addEventListener("click", () => openGameDetails(game));
    gamesGrid.appendChild(card);
  }
}

function openGameDetails(game) {
  detailsTitle.textContent = game.title || "Карточка игры";
  const coverUrl = game.imageUrl || buildCoverDataUri(game.title, game.genre, "#16202c", "#3b82f6");
  const tagsText = Array.isArray(game.tags) && game.tags.length > 0 ? game.tags.join(", ") : "не указаны";
  detailsContent.innerHTML = `
    <img src="${escapeHtml(coverUrl)}" alt="${escapeHtml(game.title)}" class="details-cover" />
    <p><strong>Жанр:</strong> ${escapeHtml(game.genre)}</p>
    <p><strong>Категория (платформа):</strong> ${escapeHtml(game.category)}</p>
    <p><strong>Теги:</strong> ${escapeHtml(tagsText)}</p>
    <p><strong>Рейтинг:</strong> ${Number(game.rating || 0).toFixed(1)} из 10</p>
    <p><strong>Описание:</strong> ${escapeHtml(game.description || "Описание отсутствует.")}</p>
  `;
  detailsModal.classList.remove("hidden");
}

function openGameModalForCreate() {
  if (!state.currentUser) return;
  hideMessage(gameFormMessage);
  gameEditorForm.reset();
  modalEditGameId.value = "";
  state.uploadedCoverDataUrl = "";
  coverPreviewImg.classList.add("hidden");
  coverPreviewImg.src = "";
  gameFormModalTitle.textContent = "Добавить игру в библиотеку";
  gameFormModal.classList.remove("hidden");
}

function openGameModalForEdit(game) {
  if (!state.currentUser) return;
  hideMessage(gameFormMessage);
  modalEditGameId.value = game.id;
  document.getElementById("gameTitleInput").value = game.title || "";
  document.getElementById("gameGenreInput").value = game.genre || "RPG";
  document.getElementById("gameCategoryInput").value = game.category || "PC";
  document.getElementById("gameTagsInput").value = Array.isArray(game.tags) ? game.tags.join(", ") : "";
  document.getElementById("gameRatingInput").value = game.rating ?? 8.5;

  const isDataUrl = String(game.imageUrl || "").startsWith("data:image");
  state.uploadedCoverDataUrl = isDataUrl ? game.imageUrl : "";
  gameImageInput.value = isDataUrl ? "" : (game.imageUrl || "");

  if (game.imageUrl) {
    coverPreviewImg.src = game.imageUrl;
    coverPreviewImg.classList.remove("hidden");
  } else {
    coverPreviewImg.classList.add("hidden");
  }

  document.getElementById("gameDescInput").value = game.description || "";
  gameFormModalTitle.textContent = "Редактировать игру";
  gameFormModal.classList.remove("hidden");
}

async function deleteGameRecord(gameId) {
  hideMessage(cabinetMessage);
  try {
    if (!String(gameId).startsWith("demo-")) {
      await deleteDoc(doc(db, "games", gameId));
    }
    state.games = state.games.filter((g) => g.id !== gameId);
    updateHeroStats();
    renderFilteredGames();
    renderUserCabinet();
    showMessage(cabinetMessage, "Игра удалена из библиотеки.");
  } catch (error) {
    console.error("Ошибка удаления игры:", error);
    showMessage(cabinetMessage, "Не удалось удалить игру.", true);
  }
}

// Обработчики фильтров и сортировки
searchInput.addEventListener("input", (e) => {
  state.searchQuery = e.target.value;
  renderFilteredGames();
});

genreSelect.addEventListener("change", (e) => {
  state.selectedGenre = e.target.value;
  renderFilteredGames();
});

categorySelect.addEventListener("change", (e) => {
  state.selectedCategory = e.target.value;
  renderFilteredGames();
});

sortSelect.addEventListener("change", (e) => {
  state.sortBy = e.target.value;
  renderFilteredGames();
});

tagsFilterBar.addEventListener("click", (e) => {
  const btn = e.target.closest(".tag-btn");
  if (!btn) return;
  state.selectedTag = btn.dataset.tag || "all";
  syncTagButtonsUI();
  renderFilteredGames();
});

// Обработка загрузки файла обложки
gameCoverFileInput.addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const compressedDataUrl = await readUploadedCoverAsDataUrl(file);
    state.uploadedCoverDataUrl = compressedDataUrl;
    coverPreviewImg.src = compressedDataUrl;
    coverPreviewImg.classList.remove("hidden");
  } catch (error) {
    console.error("Ошибка обработки файла обложки:", error);
    showMessage(gameFormMessage, "Не удалось загрузить выбранное изображение.", true);
  }
});

gameImageInput.addEventListener("input", () => {
  const urlVal = gameImageInput.value.trim();
  if (urlVal) {
    state.uploadedCoverDataUrl = "";
    coverPreviewImg.src = urlVal;
    coverPreviewImg.classList.remove("hidden");
  } else if (!state.uploadedCoverDataUrl) {
    coverPreviewImg.classList.add("hidden");
  }
});

// Модальные окна
openAuthBtn.addEventListener("click", () => {
  hideMessage(authMessage);
  authModal.classList.remove("hidden");
});

closeAuthModalBtn.addEventListener("click", () => {
  authModal.classList.add("hidden");
});

openAddGameBtn.addEventListener("click", openGameModalForCreate);
cabinetAddGameBtn.addEventListener("click", openGameModalForCreate);

closeGameFormModalBtn.addEventListener("click", () => {
  gameFormModal.classList.add("hidden");
});

closeDetailsModalBtn.addEventListener("click", () => {
  detailsModal.classList.add("hidden");
});

// Регистрация и вход через Firebase Auth
authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideMessage(authMessage);
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;

  try {
    await signInWithEmailAndPassword(auth, email, password);
    authModal.classList.add("hidden");
    authForm.reset();
  } catch (error) {
    console.error("Ошибка входа:", error);
    showMessage(authMessage, "Не удалось войти. Проверьте email и пароль.", true);
  }
});

registerBtn.addEventListener("click", async () => {
  hideMessage(authMessage);
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;

  if (!email || password.length < 6) {
    showMessage(authMessage, "Введите email и пароль длиной не менее 6 символов.", true);
    return;
  }

  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    await setDoc(doc(db, "users", credential.user.uid), {
      email: credential.user.email,
      displayName: email.split("@")[0],
      createdAt: serverTimestamp()
    });
    authModal.classList.add("hidden");
    authForm.reset();
  } catch (error) {
    console.error("Ошибка регистрации:", error);
    showMessage(authMessage, "Ошибка регистрации пользователя.", true);
  }
});

logoutBtn.addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error("Ошибка выхода:", error);
  }
});

// Сохранение (добавление или редактирование) игры
gameEditorForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideMessage(gameFormMessage);

  if (!state.currentUser) {
    showMessage(gameFormMessage, "Сначала выполните вход в аккаунт.", true);
    return;
  }

  const title = document.getElementById("gameTitleInput").value.trim();
  const genre = document.getElementById("gameGenreInput").value;
  const category = document.getElementById("gameCategoryInput").value;
  const tags = parseTags(document.getElementById("gameTagsInput").value);
  const rating = Number(document.getElementById("gameRatingInput").value);
  const urlInput = gameImageInput.value.trim();
  const finalCover = state.uploadedCoverDataUrl || urlInput || buildCoverDataUri(title, genre, "#16202c", "#3b82f6");
  const description = document.getElementById("gameDescInput").value.trim();
  const editId = modalEditGameId.value;

  const payload = {
    title,
    genre,
    category,
    tags,
    rating,
    imageUrl: finalCover,
    description,
    createdBy: state.currentUser.email
  };

  try {
    if (editId && !String(editId).startsWith("demo-")) {
      await updateDoc(doc(db, "games", editId), payload);
      state.games = state.games.map((g) => (g.id === editId ? { id: editId, ...payload } : g));
    } else {
      const docRef = await addDoc(collection(db, "games"), payload);
      state.games.push({ id: docRef.id, ...payload });
    }

    updateHeroStats();
    renderFilteredGames();
    renderUserCabinet();
    gameFormModal.classList.add("hidden");
  } catch (error) {
    console.error("Ошибка сохранения игры:", error);
    showMessage(gameFormMessage, "Не удалось сохранить игру в Firestore.", true);
  }
});

onAuthStateChanged(auth, (user) => {
  state.currentUser = user;

  if (user) {
    userStatusText.textContent = user.email || "Авторизован";
    openAuthBtn.classList.add("hidden");
    logoutBtn.classList.remove("hidden");
    openAddGameBtn.classList.remove("hidden");

    const isAdmin = Boolean(user.email) && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
    adminNavItem.classList.toggle("hidden", !isAdmin);
  } else {
    userStatusText.textContent = "Гость";
    openAuthBtn.classList.remove("hidden");
    logoutBtn.classList.add("hidden");
    openAddGameBtn.classList.add("hidden");
    adminNavItem.classList.add("hidden");
  }

  loadGamesFromFirestore();
});
