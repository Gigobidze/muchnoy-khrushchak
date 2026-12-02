import { commands, telegramRequest, updateTypes } from './lib/telegram.mjs';

async function register() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!/^[A-Za-z0-9_-]{16,256}$/.test(secret ?? '')) {
    throw new Error('Укажите TELEGRAM_WEBHOOK_SECRET из 16–256 букв, цифр, тире или подчёркиваний.');
  }
  const base = URL.parse(process.argv[2] ?? '');
  if (base?.protocol !== 'https:' || base.username || base.password || base.port || !base.hostname.includes('.')) {
    throw new Error('Передайте HTTPS-адрес опубликованного проекта.');
  }
  const url = new URL('/.netlify/functions/telegram', base).href;
  await telegramRequest(token, 'setMyCommands', { commands });
  await telegramRequest(token, 'setWebhook', {
    url, secret_token: secret, allowed_updates: updateTypes, max_connections: 8,
  });
  const webhook = await telegramRequest(token, 'getWebhookInfo', {});
  if (webhook.url !== url) throw new Error('Telegram вернул другой адрес webhook.');
  const bot = await telegramRequest(token, 'getMe', {});
  console.log('Webhook зарегистрирован. Откройте https://t.me/' + bot.username + ' и отправьте /start.');
}

register().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
