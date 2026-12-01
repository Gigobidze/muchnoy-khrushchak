# Мучной Хрущак в Telegram

Бот читает анонсы университетов и научных центров по тем же правилам, что Windows и Android. Он ведёт отдельный каталог. После первого запуска расписания каталог заполняется из источников. По умолчанию включены десять лент, в том числе ИТМО и ОИЯИ.

| Команда | Действие |
|---|---|
| `/events` | Показать свежие анонсы |
| `/events семинар` | Поискать в каталоге по слову |
| `/sources` | Показать список источников |
| `/subscribe` | Получать только новые анонсы |
| `/unsubscribe` | Отключить рассылку |

Бот отвечает в личных чатах. По расписанию Netlify проверяет ленты в пятую минуту каждого часа, а в десятую отправляет дайджест. За проход бот открывает до двух новых статей одного источника. Рассылка рассчитана на 24 чата. При временной ошибке отправки бот повторяет попытку при следующем запуске. Читатели без подписки могут пользоваться поиском.

## Размещение на Netlify Free

Free даёт 300 кредитов в месяц с жёстким лимитом. HTTPS-адрес, расписание и хранилище Netlify Blobs находятся в одном проекте. По исчерпании квоты проект приостанавливается. Расписание работает у опубликованного проекта. [Условия тарифа](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) · [Расписание](https://docs.netlify.com/build/functions/scheduled-functions/) · [Хранилище](https://docs.netlify.com/build/data-and-storage/netlify-blobs/)

1. Создай бота в [@BotFather](https://t.me/BotFather) командой `/newbot` и сохрани токен.
2. Установи Node.js 22.13 или новее. Из корня распакованного архива или репозитория выполни команды ниже. `sites:create` создаст проект Netlify и привяжет рабочую папку к нему. Если проект уже создан, используй `npx netlify-cli link`.

```powershell
npm --prefix bot ci
npm --prefix bot test
npx netlify-cli login
npx netlify-cli sites:create
```

3. Сгенерируй секрет для webhook и введи токен в PowerShell 7. Скопируй значения в окружение опубликованного проекта в Netlify. Для `TELEGRAM_BOT_TOKEN` возьми токен из BotFather. Значение `TELEGRAM_WEBHOOK_SECRET` попадёт в буфер обмена из команды ниже.

```powershell
$env:TELEGRAM_BOT_TOKEN = Read-Host 'Токен из BotFather' -MaskInput
$env:TELEGRAM_WEBHOOK_SECRET = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$env:TELEGRAM_WEBHOOK_SECRET | Set-Clipboard
```

4. Опубликуй проект и зарегистрируй webhook. Подставь опубликованный адрес, который покажет Netlify. Скрипт проверит адрес в Telegram и выведет ссылку на бота.

```powershell
npx netlify-cli deploy --build --prod
npm --prefix bot run register -- 'https://ИМЯ-ПРОЕКТА.netlify.app'
Remove-Item Env:TELEGRAM_BOT_TOKEN, Env:TELEGRAM_WEBHOOK_SECRET
```

5. Отправь боту `/start`. Для первой проверки источников выбери функцию `scan` в Netlify и нажми **Run now** или дождись расписания. Затем отправь `/events`.

Токен и секрет хранятся в переменных окружения. В Netlify задай их для контекста Production. [Переменные окружения функций](https://docs.netlify.com/build/functions/environment-variables/) · [Telegram webhook](https://core.telegram.org/bots/api#setwebhook)

## Источники

`BOT_SOURCE_IDS` задаёт до десяти идентификаторов лент через запятую, например `itmo-news,itmo-announces,jinr-news`. Идентификаторы хранятся в [реестре источников](../desktop/web/discovery-sources.json). Новую ленту можно добавить в реестр и опубликовать обновлённый проект. Каталог и подписки сохраняются в хранилище сайта при повторной публикации.
