// Interface languages. The code is written in Ukrainian; this file translates what appears on screen.
// Each entry: [Ukrainian, English, Russian]. {} stands for a changing part.
const TEXT = [
  // updates, calendar, Discord
  ['Оновити', 'Update', 'Обновить'], ['Пізніше', 'Later', 'Позже'], ['Завантажити', 'Download', 'Скачать'],
  ['Доступна версія {}', 'Version {} is available', 'Доступна версия {}'], ['У вас остання версія', 'You have the latest version', 'У вас последняя версия'],
  ['Оновлення', 'Updates', 'Обновления'], ['Перевірити', 'Check', 'Проверить'],
  ['Не вдалося перевірити оновлення: {}', 'Could not check for updates: {}', 'Не удалось проверить обновления: {}'],
  ['Не вдалося оновити: {}', 'Update failed: {}', 'Не удалось обновить: {}'],
  ['Календар', 'Calendar', 'Календарь'], ['Сьогодні', 'Today', 'Сегодня'], ['Завтра', 'Tomorrow', 'Завтра'],
  ['Виходи на тиждень для тайтлів із «Дивлюсь», «В планах» та улюблених. Час — показ у Японії за вашим годинником, озвучка з’являється пізніше.', 'This week for your Watching, Planned and favourite titles. Times are the Japanese broadcast on your clock; dubs come later.', 'Выходы на неделю для тайтлов из «Смотрю», «В планах» и любимых. Время — показ в Японии по вашим часам, озвучка появляется позже.'],
  ['Цього тижня з ваших списків нічого не виходить. Додайте онгоїнг із каталогу.', 'Nothing from your lists airs this week. Add an ongoing title from the catalog.', 'На этой неделе из ваших списков ничего не выходит. Добавьте онгоинг из каталога.'],
  ['Серія {} · {}', 'Episode {} · {}', 'Серия {} · {}'], ['пауза', 'paused', 'пауза'],
  ['Показувати, що я дивлюся', 'Show what I am watching', 'Показывать, что я смотрю'], ['Назва та номер серії у вашому статусі', 'Title and episode number in your status', 'Название и номер серии в вашем статусе'],
  // franchise, fillers, buffer
  ['Франшиза', 'Franchise', 'Франшиза'], ['Франшиза · {}', 'Franchise · {}', 'Франшиза · {}'], ['Сезон', 'Season', 'Сезон'], ['Короткі серії', 'Shorts', 'Короткие серии'], ['Фільм', 'Movie', 'Фильм'], ['Спешл', 'Special', 'Спешл'],
  ['Додатково', 'Extra', 'Дополнительно'], ['Анонс', 'Announced', 'Анонс'], ['✓ Переглянуто', '✓ Watched', '✓ Просмотрено'],
  ['Філер', 'Filler', 'Филлер'], ['Частково філер', 'Partly filler', 'Частично филлер'], ['Пропускати філери', 'Skip fillers', 'Пропускать филлеры'],
  ['Далі у франшизі:', 'Next in the franchise:', 'Дальше во франшизе:'], ['Відкрити', 'Open', 'Открыть'], ['Закрити', 'Close', 'Закрыть'],
  ['Завантажено наперед', 'Loaded ahead', 'Загружено наперёд'],
  // watching together
  ['Дивитися разом', 'Watch together', 'Смотреть вместе'],
  ['Пауза, перемотка та серія будуть спільними. Кожен дивиться зі свого інтернету.', 'Pause, seeking and the episode are shared. Everyone streams on their own connection.', 'Пауза, перемотка и серия будут общими. Каждый смотрит со своего интернета.'],
  ['Створити кімнату', 'Create a room', 'Создать комнату'], ['Код кімнати', 'Room code', 'Код комнаты'], ['Увійти', 'Join', 'Войти'],
  ['Надішліть код другу:', 'Send this code to your friend:', 'Отправьте код другу:'], ['Скопіювати', 'Copy', 'Скопировать'], ['Вийти з кімнати', 'Leave the room', 'Выйти из комнаты'],
  ['У кімнаті: {}', 'In the room: {}', 'В комнате: {}'], ['Глядач у кімнаті', 'A viewer is in the room', 'Зритель в комнате'], ['Глядач вийшов із кімнати', 'A viewer left the room', 'Зритель вышел из комнаты'],
  ['Код скопійовано', 'Code copied', 'Код скопирован'], ['Перевірте код кімнати', 'Check the room code', 'Проверьте код комнаты'],
  ['Не вдалося увійти: {}', 'Could not join: {}', 'Не удалось войти: {}'], ['Зв’язок із кімнатою втрачено', 'Lost the connection to the room', 'Связь с комнатой потеряна'],
  // phone
  ['Знайдіть аніме в каталозі, виберіть озвучку та дивіться.', 'Find an anime in the catalog, pick a dub and watch.', 'Найдите аниме в каталоге, выберите озвучку и смотрите.'],
  ['Своє посилання, видалити тайтл', 'Own link, remove title', 'Своя ссылка, удалить тайтл'],
  ['Онлайн-серій не знайдено', 'No episodes found online', 'Онлайн-серий не найдено'],
  ['Налаштування перегляду', 'Playback settings', 'Настройки просмотра'],
  ['Точного збігу немає. Варіанти нижче можуть бути хибними. Найкраще працює чіткий скріншот без тексту й фільтрів.', 'No exact match. The options below may be wrong. A clean screenshot without text or filters works best.', 'Точного совпадения нет. Варианты ниже могут быть ошибочными. Лучше всего работает чёткий скриншот без текста и фильтров.'],
  ['Нічого не знайшлося. Зробіть скріншот сцени й натисніть «Знайти за кадром».', 'Nothing found. Take a screenshot of the scene and press “Search by frame”.', 'Ничего не нашлось. Сделайте скриншот сцены и нажмите «Найти по кадру».'],
  ['Спробуйте скріншот із відео: кнопка «Знайти за кадром».', 'Try a screenshot from the video: the “Search by frame” button.', 'Попробуйте скриншот из видео: кнопка «Найти по кадру».'],
  // account
  ['Увійти через Google', 'Sign in with Google', 'Войти через Google'],
  ['Чекаю на браузер… Скасувати', 'Waiting for the browser… Cancel', 'Жду браузер… Отменить'],
  ['Google попросить увійти ще раз.', 'Google will ask you to sign in again.', 'Google попросит войти ещё раз.'],
  ['Готово. Можна повертатися до Shiori.Hub.', 'Done. You can go back to Shiori.Hub.', 'Готово. Можно возвращаться в Shiori.Hub.'],
  ['Увійти не вдалося. Поверніться до Shiori.Hub і спробуйте ще раз.', 'Sign-in failed. Go back to Shiori.Hub and try again.', 'Войти не удалось. Вернитесь в Shiori.Hub и попробуйте ещё раз.'],
  ['Увійти не вдалося, спробуйте ще раз', 'Sign-in failed, try again', 'Войти не удалось, попробуйте ещё раз'],
  ['Ця пошта вже зареєстрована. Увійдіть паролем.', 'This email is already registered. Sign in with the password.', 'Эта почта уже зарегистрирована. Войдите с паролем.'],
  ['Це інший акаунт Google', 'This is a different Google account', 'Это другой аккаунт Google'],
  ['час на вхід минув, спробуйте ще раз', 'the time to sign in ran out, try again', 'время на вход вышло, попробуйте ещё раз'],
  ['вхід через Google скасовано', 'signing in with Google was cancelled', 'вход через Google отменён'],
  ['порт для входу зайнятий іншою програмою', 'another program uses the port needed to sign in', 'порт для входа занят другой программой'],
  ['неправильні налаштування входу', 'the sign-in settings are wrong', 'неверные настройки входа'],
  ['Підтвердьте пошту', 'Confirm your email', 'Подтвердите почту'], ['Надіслати ще раз', 'Send again', 'Отправить ещё раз'], ['Лист надіслано', 'Letter sent', 'Письмо отправлено'],
  ['Відкрийте посилання з листа, гляньте й у спамі. Без цього не вийде відновити забутий пароль.', 'Open the link in the letter, and check your spam folder too. Without this a forgotten password cannot be restored.', 'Откройте ссылку из письма, проверьте и спам. Без этого не получится восстановить забытый пароль.'],
  ['Увійти в акаунт', 'Sign in', 'Войти'],
  ['Акаунт', 'Account', 'Аккаунт'],
  ['Ви увійшли', 'Signed in', 'Вы вошли'],
  ['Вийти з акаунта', 'Sign out', 'Выйти из аккаунта'],
  ['Синхронізація', 'Sync', 'Синхронизация'],
  ['Синхронізувати зараз', 'Sync now', 'Синхронизировать сейчас'],
  ['Синхронізація…', 'Syncing…', 'Синхронизация…'],
  ['Синхронізовано о {}', 'Synced at {}', 'Синхронизировано в {}'],
  ['Ще не синхронізовано', 'Not synced yet', 'Ещё не синхронизировано'],
  ['Синхронізуються списки, оцінки, улюблене, нотатки, вибрана озвучка та місце, де ви зупинилися. Файли, кадри, статистика годин і налаштування лишаються на цьому пристрої.', 'Lists, scores, favourites, notes, the chosen dub and where you stopped are synced. Files, frames, watch-time statistics and settings stay on this device.', 'Синхронизируются списки, оценки, избранное, заметки, выбранная озвучка и место, где вы остановились. Файлы, кадры, статистика часов и настройки остаются на этом устройстве.'],
  ['Видалити акаунт', 'Delete account', 'Удалить аккаунт'],
  ['Акаунт і все, що збережено в хмарі, буде видалено назавжди. Списки на цьому пристрої залишаться.', 'The account and everything stored in the cloud will be deleted forever. The lists on this device stay.', 'Аккаунт и всё, что сохранено в облаке, будет удалено навсегда. Списки на этом устройстве останутся.'],
  ['Видалити назавжди', 'Delete forever', 'Удалить навсегда'],
  ['Пароль', 'Password', 'Пароль'],
  ['Пошта', 'Email', 'Почта'],
  ['Пароль, від 6 символів', 'Password, 6+ characters', 'Пароль, от 6 символов'],
  ['Акаунт не обов’язковий. З ним списки та прогрес однакові на всіх ваших пристроях, без нього все зберігається лише тут.', 'An account is optional. With it your lists and progress are the same on all your devices; without it everything is kept only here.', 'Аккаунт не обязателен. С ним списки и прогресс одинаковы на всех ваших устройствах, без него всё хранится только здесь.'],
  ['Створити акаунт', 'Create account', 'Создать аккаунт'],
  ['Забули пароль?', 'Forgot password?', 'Забыли пароль?'],
  ['Якщо такий акаунт є, лист для зміни пароля вже в дорозі', 'If such an account exists, a password reset email is on its way', 'Если такой аккаунт есть, письмо для смены пароля уже в пути'],
  ['Акаунт видалено', 'Account deleted', 'Аккаунт удалён'],
  ['Ця пошта вже зареєстрована. Увійдіть.', 'This email is already registered. Sign in.', 'Эта почта уже зарегистрирована. Войдите.'],
  ['Невірна пошта або пароль', 'Wrong email or password', 'Неверная почта или пароль'],
  ['Перевірте адресу пошти', 'Check the email address', 'Проверьте адрес почты'],
  ['Введіть пароль', 'Enter the password', 'Введите пароль'],
  ['Пароль має бути не коротший за 6 символів', 'The password must have at least 6 characters', 'Пароль должен быть не короче 6 символов'],
  ['Пароль занадто простий', 'The password is too simple', 'Пароль слишком простой'],
  ['Цей акаунт вимкнено', 'This account is disabled', 'Этот аккаунт отключён'],
  ['Забагато спроб, спробуйте пізніше', 'Too many attempts, try later', 'Слишком много попыток, попробуйте позже'],
  ['Денний ліміт сервера вичерпано, синхронізація продовжиться завтра', 'The server\'s daily limit is reached, syncing continues tomorrow', 'Дневной лимит сервера исчерпан, синхронизация продолжится завтра'],
  ['Сервер акаунтів: {}', 'Account server: {}', 'Сервер аккаунтов: {}'],
  ['Немає зв’язку із сервером акаунтів', 'The account server cannot be reached', 'Нет связи с сервером аккаунтов'],
  ['Увійдіть в акаунт знову', 'Sign in again', 'Войдите в аккаунт снова'],
  // error messages
  ['AniList просить зачекати, повторю за {} с', 'AniList asks to wait, retrying in {} s', 'AniList просит подождать, повторю через {} с'],
  ['AniList не відповідає, спробуйте за хвилину', 'AniList is not responding, try again in a minute', 'AniList не отвечает, попробуйте через минуту'],
  ['Схоже на це', 'More like this', 'Похожее'], ['джерело описів недоступне', 'the description source is unavailable', 'источник описаний недоступен'],
  ['Озвучка. Відсоток — частка переглядів в Anixart', 'Dub. The percentage is its share of views in Anixart', 'Озвучка. Процент — доля просмотров в Anixart'],
  ['цієї серії немає в жодній озвучці', 'no dub has this episode', 'этой серии нет ни в одной озвучке'],
  ['Озвучка: {}', 'Dub: {}', 'Озвучка: {}'], ['У вашій озвучці цієї серії немає. Увімкнено: {}', 'Your dub has no such episode. Playing: {}', 'В вашей озвучке этой серии нет. Включено: {}'],
  ['{} с', '{} s', '{} с'],
  ['серія {}, {}', 'episode {}, {}', 'серия {}, {}'],
  // the site
  ['Shiori.Hub уже відкрито в іншій вкладці. Закрийте її, щоб продовжити тут.', 'Shiori.Hub is already open in another tab. Close it to continue here.', 'Shiori.Hub уже открыт в другой вкладке. Закройте её, чтобы продолжить здесь.'],
  ['Щоб відкривати як програму: «Поділитися», потім «На початковий екран».', 'To open it like an app: Share, then Add to Home Screen.', 'Чтобы открывать как программу: «Поделиться», затем «На экран „Домой“».'],
  ['Зрозуміло', 'Got it', 'Понятно'],
  ['немає з’єднання', 'no connection', 'нет соединения'],
  ['сервер не відповідає', 'the server does not answer', 'сервер не отвечает'],
  ['джерело не відповідає', 'the source does not answer', 'источник не отвечает'],
  ['https://…/episode.mp4 або .m3u8', 'https://…/episode.mp4 or .m3u8', 'https://…/episode.mp4 или .m3u8'],
  ['AnimeTrace не впізнав персонажа. {}', 'AnimeTrace recognised no character. {}', 'AnimeTrace не узнал персонажа. {}'],
  ['у релізі немає установника', 'the release has no installer', 'в релизе нет установщика'], ['немає контрольної суми', 'no checksum', 'нет контрольной суммы'],
  ['файл пошкоджений, спробуйте ще раз', 'the file is damaged, try again', 'файл повреждён, попробуйте ещё раз'],
  ['джерело назв недоступне', 'the title source is unavailable', 'источник названий недоступен'], ['не вдалося запустити sidecar: {}', 'could not start the sidecar: {}', 'не удалось запустить sidecar: {}'],
  ['немає теки', 'no folder', 'нет папки'], ['не файл субтитрів', 'not a subtitle file', 'не файл субтитров'],
  // navigation and home
  ['Головна', 'Home', 'Главная'], ['Каталог', 'Catalog', 'Каталог'], ['Мої списки', 'My lists', 'Мои списки'],
  ['Статистика', 'Statistics', 'Статистика'], ['Налаштування', 'Settings', 'Настройки'],
  ['Доброї ночі', 'Good night', 'Доброй ночи'], ['Доброго ранку', 'Good morning', 'Доброе утро'],
  ['Доброго дня', 'Good afternoon', 'Добрый день'], ['Доброго вечора', 'Good evening', 'Добрый вечер'],
  ['Доброї ночі, {}', 'Good night, {}', 'Доброй ночи, {}'], ['Доброго ранку, {}', 'Good morning, {}', 'Доброе утро, {}'],
  ['Доброго дня, {}', 'Good afternoon, {}', 'Добрый день, {}'], ['Доброго вечора, {}', 'Good evening, {}', 'Добрый вечер, {}'],
  ['{}. Ваша закладка тут', '{}. Your bookmark is here', '{}. Ваша закладка здесь'],
  ['Продовжити перегляд', 'Continue watching', 'Продолжить просмотр'], ['▶︎ Продовжити', '▶︎ Continue', '▶︎ Продолжить'],
  ['Про тайтл', 'Details', 'О тайтле'], ['Відкрити каталог', 'Open catalog', 'Открыть каталог'],
  ['Знайдіть аніме в каталозі й прикріпіть теку з серіями або посилання на відео.', 'Find an anime in the catalog and attach a folder with episodes or a video link.', 'Найдите аниме в каталоге и прикрепите папку с сериями или ссылку на видео.'],
  ['Серія {}', 'Episode {}', 'Серия {}'], ['Серія {} з {}', 'Episode {} of {}', 'Серия {} из {}'], ['▶︎ Серія {}', '▶︎ Episode {}', '▶︎ Серия {}'],
  ['Переглянуто {}', 'Watched {}', 'Просмотрено {}'], ['Переглянуто {} з {}', 'Watched {} of {}', 'Просмотрено {} из {}'],
  ['За 7 днів', 'Last 7 days', 'За 7 дней'], ['За 30 днів', 'Last 30 days', 'За 30 дней'], ['За весь час', 'All time', 'За всё время'],
  ['годин', 'hours', 'часов'], ['серій', 'episodes', 'серий'], ['серій,', 'episodes,', 'серий,'], ['год', 'h', 'ч'], ['год,', 'h,', 'ч,'],
  ['днів поспіль', 'day streak', 'дней подряд'], ['дн. поспіль', 'day streak', 'дн. подряд'], ['поспіль', 'streak', 'подряд'],
  ['За тиждень:', 'This week:', 'За неделю:'], ['Нещодавно', 'Recently', 'Недавно'], ['Полиця', 'Shelf', 'Полка'],
  // catalog and lists
  ['Назва аніме або посилання з TikTok / Shorts / Reels…', 'Anime title or a TikTok / Shorts / Reels link…', 'Название аниме или ссылка из TikTok / Shorts / Reels…'],
  ['Знайти за кадром', 'Search by frame', 'Найти по кадру'], ['Або вставте скріншот: Ctrl+V', 'Or paste a screenshot: Ctrl+V', 'Или вставьте скриншот: Ctrl+V'],
  ['Результати', 'Results', 'Результаты'], ['Зараз популярне', 'Trending now', 'Сейчас популярно'],
  ['Цей сезон', 'This season', 'Этот сезон'], ['Найпопулярніші', 'Most popular', 'Самые популярные'], ['Топ 100', 'Top 100', 'Топ 100'], ['Новинки', 'New', 'Новинки'],
  ['Будь-який жанр', 'Any genre', 'Любой жанр'], ['Будь-який рік', 'Any year', 'Любой год'], ['🎲 Випадкове', '🎲 Random', '🎲 Случайное'], ['#{}', '#{}', '#{}'],
  ['Завантаження…', 'Loading…', 'Загрузка…'], ['Нічого не знайдено', 'Nothing found', 'Ничего не найдено'],
  ['Немає з’єднання', 'No connection', 'Нет соединения'], ['{} сер.', '{} ep.', '{} сер.'],
  ['AniList не має картки цього тайтлу', 'AniList has no page for this title', 'На AniList нет карточки этого тайтла'],
  ['Не в списку', 'Not listed', 'Не в списке'], ['Дивлюсь', 'Watching', 'Смотрю'], ['В планах', 'Planned', 'В планах'],
  ['Завершено', 'Completed', 'Завершено'], ['Кинуто', 'Dropped', 'Брошено'], ['Улюблені', 'Favorites', 'Избранное'],
  ['Що подивитись?', 'What to watch?', 'Что посмотреть?'], ['Будь-який настрій', 'Any mood', 'Любое настроение'],
  ['Будь-яка тривалість', 'Any length', 'Любая длина'], ['До 2 годин', 'Up to 2 hours', 'До 2 часов'],
  ['До 5 годин', 'Up to 5 hours', 'До 5 часов'], ['До 10 годин', 'Up to 10 hours', 'До 10 часов'],
  ['Випадковий з «В планах»', 'Random from “Planned”', 'Случайный из «В планах»'], ['Тайтлів: {}', 'Titles: {}', 'Тайтлов: {}'],
  ['{} серій', '{} episodes', '{} серий'], ['моя {}', 'mine {}', 'моя {}'],
  ['У «В планах» немає підходящих тайтлів', 'Nothing in “Planned” matches', 'В «В планах» нет подходящих тайтлов'],
  ['Ще нічого продовжувати. Додайте аніме в каталозі.', 'Nothing to continue yet. Add an anime in the catalog.', 'Пока нечего продолжать. Добавьте аниме в каталоге.'],
  // title page
  ['{} хв', '{} min', '{} мин'], ['Моя оцінка', 'My score', 'Моя оценка'], ['♥︎ Улюблене', '♥︎ Favorite', '♥︎ Избранное'],
  ['♡ В улюблені', '♡ Add to favorites', '♡ В избранное'], ['Додати теку', 'Add folder', 'Добавить папку'],
  ['Додати посилання', 'Add link', 'Добавить ссылку'], ['Видалити', 'Delete', 'Удалить'], ['Додати', 'Add', 'Добавить'],
  ['https://…/episode.mp4 або .m3u8 (пряме посилання на відео)', 'https://…/episode.mp4 or .m3u8 (direct video link)', 'https://…/episode.mp4 или .m3u8 (прямая ссылка на видео)'],
  ['Серії', 'Episodes', 'Серии'], ['Додайте теку з відео', 'Add a folder with videos', 'Добавьте папку с видео'],
  ['Нотатки', 'Notes', 'Заметки'], ['Враження, на чому зупинився…', 'Thoughts, where you stopped…', 'Впечатления, где остановились…'],
  ['Кадри', 'Screenshots', 'Кадры'], ['Відкрити теку', 'Open folder', 'Открыть папку'],
  ['Натисніть C під час перегляду', 'Press C while watching', 'Нажмите C во время просмотра'],
  ['Тека з серіями', 'Folder with episodes', 'Папка с сериями'],
  ['У теці немає відеофайлів (mp4, mkv, webm)', 'No video files in this folder (mp4, mkv, webm)', 'В папке нет видеофайлов (mp4, mkv, webm)'],
  ['Додано серій: {}', 'Episodes added: {}', 'Добавлено серий: {}'],
  ['Вкажіть номер серії та посилання http(s)', 'Enter an episode number and an http(s) link', 'Укажите номер серии и ссылку http(s)'],
  ['Видалити «{}» зі списків? Відеофайли та статистика годин залишаться.', 'Remove “{}” from your lists? Video files and watch time stay.', 'Удалить «{}» из списков? Видеофайлы и статистика часов останутся.'],
  ['Видалення', 'Delete', 'Удаление'],
  // statistics
  ['днів з переглядом', 'days watched', 'дней с просмотром'], ['Активність', 'Activity', 'Активность'],
  ['стрік, днів', 'streak, days', 'серия, дней'], ['моя середня оцінка', 'my average score', 'моя средняя оценка'],
  ['Жанри', 'Genres', 'Жанры'], ['{} год', '{} h', '{} ч'], ['З’явиться після перегляду', 'Appears once you watch something', 'Появится после просмотра'],
  ['Позначте тайтл серцем', 'Mark a title with a heart', 'Отметьте тайтл сердцем'], ['Історія', 'History', 'История'],
  ['Видалений тайтл', 'Removed title', 'Удалённый тайтл'], ['Поки порожньо', 'Empty so far', 'Пока пусто'], ['{}: {} хв', '{}: {} min', '{}: {} мин'],
  // player
  ['Назад (Esc)', 'Back (Esc)', 'Назад (Esc)'], ['Плаваюче вікно (P)', 'Floating window (P)', 'Плавающее окно (P)'],
  ['Плаваюче вікно', 'Floating window', 'Плавающее окно'], ['Увімкнути', 'Play now', 'Включить'], ['Скасувати', 'Cancel', 'Отмена'],
  ['Наступна серія через', 'Next episode in', 'Следующая серия через'], ['с', 's', 'с'], ['+{} с', '+{} s', '+{} с'],
  ['Попередня серія', 'Previous episode', 'Предыдущая серия'], ['Наступна серія (N)', 'Next episode (N)', 'Следующая серия (N)'],
  ['Пропустити 85 с (S)', 'Skip forward (S)', 'Пропустить (S)'], ['Гучність', 'Volume', 'Громкость'], ['Озвучка', 'Audio', 'Озвучка'],
  ['Субтитри', 'Subtitles', 'Субтитры'], ['Швидкість', 'Speed', 'Скорость'], ['Таймер сну', 'Sleep timer', 'Таймер сна'],
  ['Якість', 'Quality', 'Качество'], ['Авто', 'Auto', 'Авто'],
  ['▶︎ Знайти та дивитись онлайн', '▶︎ Find and watch online', '▶︎ Найти и смотреть онлайн'],
  ['Грати локально (серія {})', 'Play locally (episode {})', 'Играть локально (серия {})'],
  ['Змінити джерело', 'Change source', 'Сменить источник'], ['Шукати інший варіант', 'Find another match', 'Искать другой вариант'],
  ['Серія {} онлайн', 'Episode {} online', 'Серия {} онлайн'], ['▶︎ Серія {} онлайн', '▶︎ Episode {} online', '▶︎ Серия {} онлайн'],
  ['Завантаження озвучок…', 'Loading dubs…', 'Загрузка озвучек…'],
  ['Локальні файли, посилання, видалити тайтл', 'Local files, links, remove title', 'Локальные файлы, ссылки, удалить тайтл'],
  ['Знайдіть тайтл онлайн або додайте теку з відео', 'Find the title online or add a folder with video', 'Найдите тайтл онлайн или добавьте папку с видео'],
  ['Спершу знайдіть тайтл онлайн і виберіть озвучку', 'Find the title online first and pick a dub', 'Сначала найдите тайтл онлайн и выберите озвучку'],
  ['Не вдалося отримати потік: {}', 'Could not get stream: {}', 'Не удалось получить поток: {}'],
  ['Онлайн-озвучок не знайдено', 'No online dubs found', 'Онлайн-озвучки не найдены'], ['Шукати ще раз', 'Try again', 'Искать ещё раз'],
  ['цієї серії немає в обраній озвучці', 'this dub has no such episode', 'в этой озвучке нет такой серии'],
  ['AnimeTrace не впізнав персонажа. Вичерпано ліміт trace.moe, спробуйте пізніше', 'AnimeTrace recognised no character. trace.moe limit reached, try later', 'AnimeTrace не узнал персонажа. Лимит trace.moe исчерпан, попробуйте позже'],
  ['Знайдено за персонажем: {}', 'Found by character: {}', 'Найдено по персонажу: {}'],
  ['Знайдено за хештегом: {}', 'Found by hashtag: {}', 'Найдено по хештегу: {}'],
  ['← Назад', '← Back', '← Назад'], ['Вперед →', 'Next →', 'Вперёд →'],
  ['немає відтворюваного потоку для цієї озвучки', 'no playable stream for this dub', 'нет воспроизводимого потока для этой озвучки'],
  ['Нічого не знайдено на AnimeGO', 'Nothing found on AnimeGO', 'Ничего не найдено на AnimeGO'],
  ['Для першої серії немає озвучок', 'No dubs for the first episode', 'Для первой серии нет озвучек'],
  ['Знайдено на AnimeGO: {}, озвучка {}', 'Found on AnimeGO: {}, dub {}', 'Найдено на AnimeGO: {}, озвучка {}'],
  ['Назва на AnimeGO:', 'Name on AnimeGO:', 'Название на AnimeGO:'],
  ['Після серії', 'After episode', 'После серии'], ['30 хв', '30 min', '30 мин'], ['60 хв', '60 min', '60 мин'],
  ['Прозорість', 'Opacity', 'Прозрачность'], ['Клік-крізь', 'Click-through', 'Клик насквозь'],
  ['Скріншот кадру (C)', 'Screenshot (C)', 'Скриншот кадра (C)'], ['Кадр', 'Shot', 'Кадр'], ['Повний екран (F)', 'Full screen (F)', 'Полный экран (F)'],
  ['Згорнути', 'Minimize', 'Свернуть'], ['Розгорнути', 'Maximize', 'Развернуть'], ['Сховати в трей', 'Hide to tray', 'Скрыть в трей'],
  ['{} — серія {}', '{} — episode {}', '{} — серия {}'], ['Без субтитрів', 'No subtitles', 'Без субтитров'], ['Доріжка {}', 'Track {}', 'Дорожка {}'],
  ['Для цієї серії немає файлу. Додайте теку або посилання.', 'This episode has no file. Add a folder or a link.', 'Для этой серии нет файла. Добавьте папку или ссылку.'],
  ['Продовжуємо з {}', 'Resuming from {}', 'Продолжаем с {}'],
  ['Не вдалося відтворити. Найімовірніше, кодек не підтримується (HEVC, Hi10P або AC3).', 'Playback failed. The codec is most likely unsupported (HEVC, Hi10P or AC3).', 'Не удалось воспроизвести. Скорее всего, кодек не поддерживается (HEVC, Hi10P или AC3).'],
  ['Таймер сну: пауза', 'Sleep timer: paused', 'Таймер сна: пауза'], ['Таймер сну: серію закінчено', 'Sleep timer: episode finished', 'Таймер сна: серия окончена'],
  ['Пропустити опенінг', 'Skip opening', 'Пропустить опенинг'], ['Пропустити ендінг', 'Skip ending', 'Пропустить эндинг'],
  ['Це остання доступна серія', 'This is the last available episode', 'Это последняя доступная серия'], ['Це перша серія', 'This is the first episode', 'Это первая серия'],
  ['Клік-крізь увімкнено. Вимкнути: Ctrl+Alt+X', 'Click-through is on. Turn off: Ctrl+Alt+X', 'Клик насквозь включён. Выключить: Ctrl+Alt+X'],
  ['Кадр збережено в Зображення\\Shiori.Hub', 'Saved to Pictures\\Shiori.Hub', 'Кадр сохранён в Изображения\\Shiori.Hub'],
  ['Для цього онлайн-джерела сервер забороняє знімати кадри.', 'This online source does not allow screenshots.', 'Этот онлайн-источник не разрешает снимать кадры.'],
  ['Гучність {}%', 'Volume {}%', 'Громкость {}%'],
  // search by video
  ['Шукаю…', 'Searching…', 'Ищу…'], ['серія {}, {}', 'episode {}, {}', 'серия {}, {}'],
  ['Знайдено: {} ({}), схожість {}', 'Found: {} ({}), similarity {}', 'Найдено: {} ({}), сходство {}'],
  ['Точного збігу немає. Варіанти нижче можуть бути хибними. Найкраще працює чіткий скріншот без тексту й фільтрів: натисніть Ctrl+V.', 'No exact match. The options below may be wrong. A clean screenshot without text or filters works best: press Ctrl+V.', 'Точного совпадения нет. Варианты ниже могут быть ошибочными. Лучше всего работает чёткий скриншот без текста и фильтров: нажмите Ctrl+V.'],
  ['За кадрами з відео нічого не знайшлося. Зробіть скріншот сцени (Win+Shift+S) і натисніть тут Ctrl+V.', 'Nothing found in the video frames. Take a screenshot of a scene (Win+Shift+S) and press Ctrl+V here.', 'По кадрам из видео ничего не нашлось. Сделайте скриншот сцены (Win+Shift+S) и нажмите здесь Ctrl+V.'],
  ['Підпис відео:', 'Video caption:', 'Подпись видео:'], ['Можна вставити скріншот із відео: Ctrl+V.', 'You can paste a screenshot from the video: Ctrl+V.', 'Можно вставить скриншот из видео: Ctrl+V.'],
  ['Забагато запитів, зачекайте хвилину', 'Too many requests, wait a minute', 'Слишком много запросов, подождите минуту'],
  ['AniList: помилка {}', 'AniList: error {}', 'AniList: ошибка {}'], ['trace.moe: помилка {}', 'trace.moe: error {}', 'trace.moe: ошибка {}'],
  ['Вичерпано ліміт trace.moe, спробуйте пізніше', 'trace.moe limit reached, try later', 'Лимит trace.moe исчерпан, попробуйте позже'],
  ['Не бачу ідентифікатора відео в посиланні', 'No video id in this link', 'Не вижу идентификатора видео в ссылке'],
  ['Підтримуються посилання https із TikTok, YouTube та Instagram', 'Only https links from TikTok, YouTube and Instagram are supported', 'Поддерживаются https-ссылки из TikTok, YouTube и Instagram'],
  // settings
  ['Вигляд', 'Look', 'Внешний вид'], ['Фон', 'Background', 'Фон'], ['Профіль', 'Profile', 'Профиль'], ['Віджет', 'Widget', 'Виджет'],
  ['Перегляд', 'Playback', 'Просмотр'], ['Клавіші', 'Keys', 'Клавиши'], ['Система', 'System', 'Система'],
  ['Мова', 'Language', 'Язык'], ['Інтерфейс і назви аніме', 'Interface and anime titles', 'Интерфейс и названия аниме'],
  ['Дизайн', 'Design', 'Дизайн'], ['Бокове меню, графіт, спокійно', 'Sidebar, graphite, calm', 'Боковое меню, графит, спокойно'],
  ['Як книжка, в якій ви лишили закладку', 'Like a book you left a bookmark in', 'Как книга, в которой вы оставили закладку'],
  ['Палітра', 'Palette', 'Палитра'], ['Графіт', 'Graphite', 'Графит'], ['Чорнильна ніч', 'Ink night', 'Чернильная ночь'], ['Сакура', 'Sakura', 'Сакура'],
  ['Матча', 'Matcha', 'Матча'], ['Чистий чорний', 'Pure black', 'Чистый чёрный'], ['Папір васі', 'Washi paper', 'Бумага васи'],
  ['Деталі', 'Details', 'Детали'], ['Колір акценту', 'Accent colour', 'Цвет акцента'], ['З палітри', 'From palette', 'Из палитры'],
  ['Шрифт', 'Font', 'Шрифт'], ['Сучасний', 'Modern', 'Современный'], ['Книжковий', 'Bookish', 'Книжный'], ['Японський', 'Japanese', 'Японский'],
  ['Строгий', 'Strict', 'Строгий'], ['Термінал', 'Terminal', 'Терминал'], ['Масштаб інтерфейсу', 'Interface scale', 'Масштаб интерфейса'],
  ['Заокруглення кутів', 'Corner rounding', 'Скругление углов'], ['Щільність панелей', 'Panel density', 'Плотность панелей'],
  ['Розмиття скла', 'Glass blur', 'Размытие стекла'], ['Видно, коли увімкнено фон', 'Visible when a background is on', 'Видно, когда включён фон'],
  ['Розмір постерів', 'Poster size', 'Размер постеров'],
  ['Бібліотека фонів', 'Background library', 'Библиотека фонов'], ['Без фону', 'No background', 'Без фона'],
  ['Пелюстки сакури', 'Sakura petals', 'Лепестки сакуры'], ['Синє сяйво', 'Blue glow', 'Синее сияние'], ['Зоряна ніч', 'Starry night', 'Звёздная ночь'],
  ['Місяць над морем', 'Moon over the sea', 'Луна над морем'], ['Дощ за вікном', 'Rain outside', 'Дождь за окном'], ['Перший сніг', 'First snow', 'Первый снег'],
  ['Світлячки', 'Fireflies', 'Светлячки'], ['Торії на заході сонця', 'Torii at sunset', 'Тории на закате'],
  ['Банер поточного аніме', 'Current anime banner', 'Баннер текущего аниме'], ['Свої шпалери', 'Your wallpaper', 'Свои обои'],
  ['Вибрати файл', 'Choose file', 'Выбрать файл'],
  ['Картинка, GIF або відео. Відеошпалери з Wallpaper Engine (mp4) теж підходять.', 'Image, GIF or video. Wallpaper Engine video wallpapers (mp4) work too.', 'Картинка, GIF или видео. Видеообои из Wallpaper Engine (mp4) тоже подходят.'],
  ['Затемнення', 'Dimming', 'Затемнение'], ['Розмиття фону', 'Background blur', 'Размытие фона'], ['Швидкість анімації', 'Animation speed', 'Скорость анимации'],
  ['Кількість частинок', 'Particle count', 'Количество частиц'], ['Пауза, коли вікно неактивне', 'Pause when the window is inactive', 'Пауза, когда окно неактивно'],
  ['Під час відео та в згорнутому вікні фон і так зупиняється', 'It already stops during video and while minimised', 'Во время видео и в свёрнутом окне фон и так останавливается'],
  ['Без імені', 'No name', 'Без имени'], ['{} год перегляду', '{} h watched', '{} ч просмотра'], ['До звання «{}» — {} год', '{} h more to reach “{}”', 'До звания «{}» — {} ч'],
  ['Новачок', 'Newcomer', 'Новичок'], ['Глядач', 'Viewer', 'Зритель'], ['Поціновувач', 'Enthusiast', 'Ценитель'], ['Отаку', 'Otaku', 'Отаку'],
  ['Сенсей', 'Sensei', 'Сенсей'], ['Легенда', 'Legend', 'Легенда'],
  ['Ви', 'You', 'Вы'], ['Нікнейм', 'Nickname', 'Никнейм'], ['Аватар', 'Avatar', 'Аватар'], ['Вибрати', 'Choose', 'Выбрать'], ['Прибрати', 'Remove', 'Убрать'],
  ['Персонаж на екрані', 'Character on screen', 'Персонаж на экране'], ['Показувати', 'Show', 'Показывать'],
  ['Натисніть на персонажа, і він щось скаже', 'Click the character to hear something', 'Нажмите на персонажа, и он что-нибудь скажет'],
  ['Своя картинка', 'Your own picture', 'Своя картинка'], ['Стандартний', 'Default', 'Стандартный'], ['Найкраще PNG з прозорим фоном', 'A transparent PNG works best', 'Лучше всего PNG с прозрачным фоном'],
  ['Сторона', 'Side', 'Сторона'], ['Праворуч', 'Right', 'Справа'], ['Ліворуч', 'Left', 'Слева'], ['Розмір', 'Size', 'Размер'], ['Видимість', 'Visibility', 'Видимость'],
  ['Віджет на робочому столі', 'Desktop widget', 'Виджет на рабочем столе'], ['Варіант', 'Variant', 'Вариант'], ['Картка', 'Card', 'Карточка'],
  ['Постер, серія, кнопка', 'Poster, episode, button', 'Постер, серия, кнопка'], ['Смужка', 'Strip', 'Полоска'], ['Найменший', 'The smallest', 'Самый маленький'],
  ['Постер', 'Poster', 'Постер'], ['Велика обкладинка', 'Large cover', 'Большая обложка'], ['Цифри та активність', 'Numbers and activity', 'Цифры и активность'],
  ['Розташування й вигляд', 'Position and look', 'Расположение и вид'], ['Кут екрана', 'Screen corner', 'Угол экрана'],
  ['Праворуч унизу', 'Bottom right', 'Справа внизу'], ['Ліворуч унизу', 'Bottom left', 'Слева внизу'], ['Праворуч угорі', 'Top right', 'Справа вверху'],
  ['Ліворуч угорі', 'Top left', 'Слева вверху'], ['Де перетягну', 'Where I drag it', 'Где перетащу'], ['Щільність фону', 'Background density', 'Плотность фона'],
  ['Коротка статистика внизу', 'Short stats at the bottom', 'Краткая статистика внизу'], ['Для варіантів «Картка» та «Постер»', 'For “Card” and “Poster”', 'Для вариантов «Карточка» и «Постер»'],
  ['Опенінги та ендінги', 'Openings and endings', 'Опенинги и эндинги'], ['Авто-скіп опенінгу', 'Auto-skip opening', 'Автопропуск опенинга'],
  ['Коли таймінги є в базі AniSkip', 'When AniSkip has the timings', 'Когда тайминги есть в базе AniSkip'], ['Авто-скіп ендінгу', 'Auto-skip ending', 'Автопропуск эндинга'],
  ['Ручний скіп', 'Manual skip', 'Ручной пропуск'], ['Вмикати наступну серію', 'Play the next episode', 'Включать следующую серию'],
  ['Таймер перед наступною', 'Countdown before next', 'Таймер перед следующей'], ['Крок перемотки', 'Seek step', 'Шаг перемотки'],
  ['5 с', '5 s', '5 с'], ['10 с', '10 s', '10 с'], ['15 с', '15 s', '15 с'], ['30 с', '30 s', '30 с'],
  ['Швидкість за замовчуванням', 'Default speed', 'Скорость по умолчанию'], ['Темна підкладка', 'Dark backing', 'Тёмная подложка'],
  ['Натисніть на клавішу в таблиці, а потім нову. Esc скасовує, Delete прибирає. Для «звідусіль» потрібен Ctrl або Alt.', 'Click a key in the table, then press the new one. Esc cancels, Delete clears. “Anywhere” keys need Ctrl or Alt.', 'Нажмите на клавишу в таблице, а затем новую. Esc отменяет, Delete убирает. Для «отовсюду» нужен Ctrl или Alt.'],
  ['Дія', 'Action', 'Действие'], ['У вікні', 'In the window', 'В окне'], ['Звідусіль', 'Anywhere', 'Отовсюду'], ['Повернути стандартні', 'Restore defaults', 'Вернуть стандартные'],
  ['Пауза / відтворення', 'Play / pause', 'Пауза / воспроизведение'], ['Назад на крок', 'Step back', 'Шаг назад'], ['Вперед на крок', 'Step forward', 'Шаг вперёд'],
  ['Гучніше', 'Louder', 'Громче'], ['Тихіше', 'Quieter', 'Тише'], ['Скріншот', 'Screenshot', 'Скриншот'], ['Повний екран', 'Full screen', 'Полный экран'],
  ['Наступна серія', 'Next episode', 'Следующая серия'], ['Назад / закрити', 'Back / close', 'Назад / закрыть'], ['натисніть…', 'press…', 'нажмите…'],
  ['Додайте Ctrl або Alt', 'Add Ctrl or Alt', 'Добавьте Ctrl или Alt'], ['Зайнято іншою програмою: {}', 'Taken by another program: {}', 'Занято другой программой: {}'],
  ['Запускати разом із Windows', 'Start with Windows', 'Запускать вместе с Windows'], ['Резервна копія профілю', 'Profile backup', 'Резервная копия профиля'],
  ['Зберегти копію', 'Save a copy', 'Сохранить копию'], ['Списки, статистика й налаштування одним файлом', 'Lists, statistics and settings in one file', 'Списки, статистика и настройки одним файлом'],
  ['Скинути вигляд', 'Reset appearance', 'Сбросить внешний вид'], ['Скинути', 'Reset', 'Сбросить'], ['Тайтли та статистика залишаться', 'Titles and statistics stay', 'Тайтлы и статистика останутся'],
  ['Копію збережено', 'Copy saved', 'Копия сохранена'], ['Не вдалося зберегти: виберіть нову назву файлу', 'Could not save: choose a new file name', 'Не удалось сохранить: выберите новое имя файла'],
  ['Вигляд скинуто', 'Appearance reset', 'Внешний вид сброшен'], ['Шпалери', 'Wallpaper', 'Обои'], ['Картинка', 'Picture', 'Картинка'], ['База', 'Database', 'База'],
  // character
  ['Ще одну серію? Я нікому не скажу.', 'One more episode? I won’t tell anyone.', 'Ещё одну серию? Я никому не скажу.'],
  ['Чай готовий? Тоді вмикаємо.', 'Tea ready? Then press play.', 'Чай готов? Тогда включаем.'],
  ['Закладку поставила там, де ви зупинились.', 'I left a bookmark where you stopped.', 'Закладку поставила там, где вы остановились.'],
  ['Опенінг можна пропустити. Але хороший краще послухати.', 'You can skip the opening. A good one deserves a listen.', 'Опенинг можно пропустить. Но хороший лучше послушать.'],
  ['Не забудьте моргати між серіями.', 'Remember to blink between episodes.', 'Не забывайте моргать между сериями.'],
  ['У «В планах» хтось чекає вже дуже давно.', 'Someone in “Planned” has been waiting a very long time.', 'В «В планах» кто-то ждёт уже очень давно.'],
  ['Третя ночі — теж вечір, якщо дуже хочеться.', '3 a.m. is still evening if you want it badly enough.', 'Три ночи — тоже вечер, если очень хочется.'],
  ['Філерна арка сама себе не подивиться.', 'That filler arc won’t watch itself.', 'Филлерная арка сама себя не посмотрит.'],
  ['Разом уже {} серій.', '{} episodes together so far.', 'Вместе уже {} серий.'], ['{} днів поспіль. Тримаємо!', '{} days in a row. Keep it up!', '{} дней подряд. Держим!'],
  ['Почнемо новий стрік?', 'Start a new streak?', 'Начнём новую серию дней?'],
  // widget and tray
  ['Ще нічого не дивились', 'Nothing watched yet', 'Пока ничего не смотрели'], ['Відкрити хаб', 'Open hub', 'Открыть хаб'],
  ['Показати / сховати віджет', 'Show / hide widget', 'Показать / скрыть виджет'], ['Вимкнути «клік-крізь»', 'Turn click-through off', 'Выключить «клик насквозь»'], ['Вийти', 'Quit', 'Выйти'],
  // genres
  ['Action', 'Action', 'Экшен', 'Бойовик'], ['Adventure', 'Adventure', 'Приключения', 'Пригоди'], ['Comedy', 'Comedy', 'Комедия', 'Комедія'],
  ['Drama', 'Drama', 'Драма', 'Драма'], ['Ecchi', 'Ecchi', 'Этти', 'Етті'], ['Fantasy', 'Fantasy', 'Фэнтези', 'Фентезі'], ['Horror', 'Horror', 'Ужасы', 'Жахи'],
  ['Mahou Shoujo', 'Mahou Shoujo', 'Махо-сёдзё', 'Махо-шьоджьо'], ['Mecha', 'Mecha', 'Меха', 'Меха'], ['Music', 'Music', 'Музыка', 'Музика'],
  ['Mystery', 'Mystery', 'Детектив', 'Детектив'], ['Psychological', 'Psychological', 'Психологическое', 'Психологія'], ['Romance', 'Romance', 'Романтика', 'Романтика'],
  ['Sci-Fi', 'Sci-Fi', 'Фантастика', 'Фантастика'], ['Slice of Life', 'Slice of Life', 'Повседневность', 'Буденність'], ['Sports', 'Sports', 'Спорт', 'Спорт'],
  ['Supernatural', 'Supernatural', 'Сверхъестественное', 'Надприродне'], ['Thriller', 'Thriller', 'Триллер', 'Трилер'],
];

const INDEX = { en: 1, ru: 2 };
const LOCALES = { uk: 'uk-UA', en: 'en-GB', ru: 'ru-RU' };
const exact = new Map();
const patterns = [];
for (const entry of TEXT) {
  exact.set(entry[0], entry);
  if (entry[0].includes('{}')) {
    const source = entry[0].split('{}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]+?)');
    patterns.push([new RegExp(`^${source}$`), entry]);
  }
}
// The more literal text a pattern has, the more specific it is.
patterns.sort((a, b) => b[1][0].length - a[1][0].length);

let lang = 'uk';
export const locale = () => LOCALES[lang];

/** Genres are written in English by AniList, so for Ukrainian they carry a fourth column. */
const column = (entry) => (lang === 'uk' ? entry[3] ?? entry[0] : entry[INDEX[lang]]);

function one(text) {
  const entry = exact.get(text);
  if (entry) return column(entry);
  if (text.includes(' · ')) return text.split(' · ').map(one).join(' · ');
  for (const [regex, found] of patterns) {
    const m = text.match(regex);
    if (!m) continue;
    const parts = m.slice(1).map(one);
    // This sentence puts the number first in English.
    if (lang === 'en' && found[0].startsWith('До звання')) parts.reverse();
    return column(found).split('{}').reduce((out, piece, i) => out + (i ? parts[i - 1] : '') + piece, '');
  }
  return text;
}

export function tr(text) {
  const clean = String(text).trim().replace(/\s+/g, ' ');
  if (!clean) return text;
  const out = one(clean);
  return out === clean ? text : String(text).replace(String(text).trim(), () => out);
}

// ---------- keep the page translated ----------

const SKIP = '[data-raw], textarea, script, style';
const ATTRIBUTES = ['title', 'placeholder'];

function text(node) {
  if (node.parentElement?.closest(SKIP)) return;
  if (node.data !== node.shown) node.source = node.data;   // new content from the app
  const next = tr(node.source);
  node.shown = next;
  if (node.data !== next) node.data = next;
}

function attribute(el, name) {
  const value = el.getAttribute(name);
  if (value == null) return;
  const memory = (el.i18n ??= {});
  if (value !== memory[`${name}Shown`]) memory[name] = value;
  const next = tr(memory[name]);
  memory[`${name}Shown`] = next;
  if (value !== next) el.setAttribute(name, next);
}

function walk(root) {
  if (root.nodeType === Node.TEXT_NODE) return text(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) text(texts.currentNode);
  for (const el of [root, ...root.querySelectorAll('[title], [placeholder]')]) {
    for (const name of ATTRIBUTES) attribute(el, name);
  }
}

new MutationObserver((changes) => {
  for (const change of changes) {
    if (change.type === 'characterData') text(change.target);
    else if (change.type === 'attributes') attribute(change.target, change.attributeName);
    else change.addedNodes.forEach(walk);
  }
}).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });

export function setLanguage(next) {
  lang = LOCALES[next] ? next : 'uk';
  document.documentElement.lang = lang;
  walk(document.body);
}
