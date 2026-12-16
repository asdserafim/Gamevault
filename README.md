# GameVault

Веб-приложение «Библиотека игр» с каталогом, фильтрацией, авторизацией пользователей и личным кабинетом / панелью управления.

## Состав проекта

- `index.html` — основная страница каталога игр, авторизации и личного кабинета пользователя
- `admin.html` — страница административного управления
- `css/style.css` — стили оформления интерфейса
- `js/script.js` — клиентская логика каталога, фильтров и пользовательского интерфейса
- `js/admin.js` — логика административного раздела
- `js/firebase-config.js` — конфигурация подключения к Firebase
- `firestore.rules` — правила доступа для Cloud Firestore

## Технологии

- HTML5, CSS3, JavaScript
- Firebase Authentication (вход по Email / Password)
- Cloud Firestore

## Запуск и настройка

1. Откройте проект через локальный веб-сервер (например, Live Server в VS Code).
2. В файле `js/firebase-config.js` укажите параметры своего проекта из Firebase Console.
3. В Firebase Console включите провайдер **Email/Password** в разделе **Authentication** и создайте базу данных **Firestore Database**.
