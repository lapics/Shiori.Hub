<p align="center">
  <img src="docs/icon.png" width="88" alt="Логотип Shiori.Hub">
</p>

<h1 align="center">SHIORI.HUB</h1>

<p align="center">
  Аниме-закладка для Windows: смотрите, ведите списки, ищите по кадру.<br>
  Без рекламы, без аккаунтов, вся библиотека на вашем компьютере.
</p>

<p align="center">
  <a href="https://github.com/lapics/Shiori.Hub/releases/latest"><img src="https://img.shields.io/github/v/release/lapics/Shiori.Hub?color=e76f5f&label=%D1%80%D0%B5%D0%BB%D0%B8%D0%B7" alt="Последний релиз"></a>
  <a href="https://github.com/lapics/Shiori.Hub/releases"><img src="https://img.shields.io/github/downloads/lapics/Shiori.Hub/total?color=e76f5f&label=%D0%B7%D0%B0%D0%B3%D1%80%D1%83%D0%B7%D0%BA%D0%B8" alt="Загрузки"></a>
  <img src="https://img.shields.io/badge/%D0%BF%D0%BB%D0%B0%D1%82%D1%84%D0%BE%D1%80%D0%BC%D0%B0-Windows%2011-555" alt="Windows 11">
  <img src="https://img.shields.io/badge/Tauri-2-555" alt="Tauri 2">
</p>

<p align="center">
  <a href="https://github.com/lapics/Shiori.Hub/releases/latest"><b>Скачать</b></a>
</p>

<p align="center">
  <img src="docs/screenshots/home.png" alt="Главный экран Shiori.Hub с закладкой на серии">
</p>

## Зачем Shiori.Hub

Аниме разбросано по сайтам, и на каждом своя реклама, свой аккаунт и своя память о том, где вы остановились. Shiori.Hub собирает всё в одном спокойном окне: находит серии с разными озвучками, помнит секунду, на которой вы закрыли плеер, и хранит списки и статистику только у вас.

## Возможности

**Просмотр**
- Онлайн-серии с выбором озвучки и субтитров, в том числе у длинных сериалов.
- Свои файлы: папка с видео (mp4, mkv, webm) и субтитры srt, ass, vtt.
- Плавающее окно, режим «клик сквозь», пропуск опенингов и эндингов, скриншоты.
- Продолжение с той же секунды и виджет на рабочем столе.

**Поиск**
- Каталог с жанрами, годами, сезоном, Топ 100 и кнопкой «Случайное».
- По кадру: вставьте скриншот через `Ctrl+V`.
- По ссылке из TikTok, Shorts или Reels: программа берёт кадры из ролика и подпись с хештегами.

**Библиотека и оформление**
- Списки «Смотрю», «В планах», «Завершено», «Брошено», избранное и оценки.
- Статистика: часы, серии, дни подряд и тепловая карта активности.
- Календарь: какие серии из ваших списков выходят на этой неделе.
- Обновление в один клик: установленная программа сама скачивает новый релиз и перезапускается.
- Два дизайна, палитры, живые фоны и персонаж на экране.
- Русский, украинский и английский интерфейс.

<table>
  <tr>
    <td><img src="docs/screenshots/catalog.png" alt="Каталог"></td>
    <td><img src="docs/screenshots/lists.png" alt="Мои списки"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/stats.png" alt="Статистика"></td>
    <td><img src="docs/screenshots/settings.png" alt="Настройки"></td>
  </tr>
</table>

## Установка

Скачайте из [последнего релиза](https://github.com/lapics/Shiori.Hub/releases/latest) один из файлов:

| Файл | Что это |
| --- | --- |
| `Shiori.Hub-setup.exe` | обычный установщик: ярлык, удаление через параметры Windows, права администратора не нужны |
| `Shiori.Hub-portable.zip` | без установки: распакуйте **целиком** и запустите `Shiori.Hub.exe` |

Python и другие программы ставить не нужно.

Программа не подписана сертификатом, поэтому SmartScreen может спросить подтверждение: нажмите **Подробнее**, затем **Выполнить в любом случае**.

Крестик прячет окно в трей. Полный выход — через меню значка в трее.

## Горячие клавиши плеера

| Действие | Клавиши |
| --- | --- |
| Пауза / воспроизведение | `Space` |
| Перемотка | `←` / `→` |
| Громкость | `↑` / `↓` |
| Пропустить / следующая серия | `S` / `N` |
| Плавающее окно / клик сквозь | `P` / `X` |
| Скриншот / на весь экран | `C` / `F` |
| Назад | `Esc` |

Все клавиши меняются в настройках.

## Как устроено

| Часть | Реализация |
| --- | --- |
| Оболочка | [Tauri 2](https://tauri.app), бэкенд на Rust |
| Интерфейс | HTML, CSS и чистый JavaScript |
| Библиотека | SQLite через [rusqlite](https://github.com/rusqlite/rusqlite), `%APPDATA%\local.animehub.app` |
| Онлайн-видео | помощник на встроенном Python (только `127.0.0.1`), [anime_parsers_ru](https://pypi.org/project/anime-parsers-ru/): Kodik и AnimeGO |
| Ссылки на ролики | [yt-dlp](https://github.com/yt-dlp/yt-dlp) |
| Каталог и названия | [AniList](https://anilist.co), [Shikimori](https://shikimori.one), [Hikka](https://hikka.io) |
| Поиск по кадру | [trace.moe](https://trace.moe) (100 запросов в сутки), запасной — [AnimeTrace](https://ai.animedb.cn/en/) |
| Опенинги | [AniSkip](https://aniskip.com) |

Картинка, которую вы ищете, отправляется на trace.moe, а когда он недоступен — на AnimeTrace.

## Ограничения

- HEVC, Hi10P и AC3 встроенный движок Windows может не воспроизвести.
- Онлайн-видео зависит от сторонних сайтов и иногда может не работать.
- Сильно смонтированные эдиты распознаются не всегда: надёжнее чистый скриншот.

## Сборка из исходников

Нужны [Rust](https://rustup.rs), MSVC Build Tools и Python 3 с `pip`. Node.js не нужен.

```powershell
.\setup.ps1                # встроенный Python для онлайн-функций
cd src-tauri
cargo build --release      # программа
cargo tauri build          # установщик (нужен tauri-cli)
```

## Связь

Вопросы и идеи: откройте [issue](https://github.com/lapics/Shiori.Hub/issues).

Telegram: [@LapicsHgt](https://t.me/LapicsHgt)

## Отказ от ответственности

Shiori.Hub — некоммерческий личный проект, он не связан с упомянутыми сервисами. Программа не хранит и не распространяет видео: все материалы принадлежат правообладателям и воспроизводятся со сторонних сервисов. Используйте её в соответствии с условиями сервисов и законами вашей страны.
