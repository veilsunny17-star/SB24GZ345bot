const TelegramBot = require('node-telegram-bot-api');
const dotenv = require('dotenv');
const gtts = require('google-tts-api');
const axios = require('axios');
const QRCode = require('qrcode');

dotenv.config();

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error('TELEGRAM_BOT_TOKEN is missing');
  process.exit(1);
}

const bot = new TelegramBot(token, { polling: true });
const userStates = {};

const welcomeMessage = `Welcome to SB24GZ345bot.

Available tools:
/tts - Convert text to speech
/translate - Translate text
/qr - Generate a QR code
/poll - Create a poll
/count - Count words and characters
/remind - Set a reminder
/help - Show this list again

All features work inside Telegram on mobile and desktop.`;

const helpMessage = `Commands:
/tts - Send text, get audio back
/translate - Send text, then send target language code (en, es, fr, de, it, pt, ru, ja, ko, zh)
/qr - Send text or link, get a QR code image
/poll - Send question, then send options separated by commas
/count - Send text, get word and character count
/remind - Send "minutes message", e.g. "10 Check the oven"`;

bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id, welcomeMessage);
});

bot.onText(/\/help/, (msg) => {
  bot.sendMessage(msg.chat.id, helpMessage);
});

bot.onText(/\/tts/, (msg) => {
  userStates[msg.chat.id] = { action: 'tts' };
  bot.sendMessage(msg.chat.id, 'Send the text you want to convert to speech (max 500 characters).');
});

bot.onText(/\/translate/, (msg) => {
  userStates[msg.chat.id] = { action: 'translate' };
  bot.sendMessage(msg.chat.id, 'Send the text you want to translate.');
});

bot.onText(/\/qr/, (msg) => {
  userStates[msg.chat.id] = { action: 'qr' };
  bot.sendMessage(msg.chat.id, 'Send the text or link to generate a QR code.');
});

bot.onText(/\/poll/, (msg) => {
  userStates[msg.chat.id] = { action: 'poll_question' };
  bot.sendMessage(msg.chat.id, 'Send the poll question.');
});

bot.onText(/\/count/, (msg) => {
  userStates[msg.chat.id] = { action: 'count' };
  bot.sendMessage(msg.chat.id, 'Send the text to count.');
});

bot.onText(/\/remind/, (msg) => {
  userStates[msg.chat.id] = { action: 'remind' };
  bot.sendMessage(msg.chat.id, 'Send: minutes message\nExample: 10 Check the oven');
});

bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  if (!text || text.startsWith('/')) return;

  const state = userStates[chatId];
  if (!state) return;

  if (state.action === 'tts') {
    await handleTTS(chatId, text);
    delete userStates[chatId];
  } else if (state.action === 'translate') {
    state.text = text;
    state.action = 'translate_lang';
    bot.sendMessage(chatId, 'Send target language code: en, es, fr, de, it, pt, ru, ja, ko, zh');
  } else if (state.action === 'translate_lang') {
    await handleTranslate(chatId, state.text, text.trim());
    delete userStates[chatId];
  } else if (state.action === 'qr') {
    await handleQR(chatId, text);
    delete userStates[chatId];
  } else if (state.action === 'poll_question') {
    state.question = text;
    state.action = 'poll_options';
    bot.sendMessage(chatId, 'Send options separated by commas. Example: Yes, No, Maybe');
  } else if (state.action === 'poll_options') {
    await handlePoll(chatId, state.question, text);
    delete userStates[chatId];
  } else if (state.action === 'count') {
    handleCount(chatId, text);
    delete userStates[chatId];
  } else if (state.action === 'remind') {
    await handleRemind(chatId, text);
    delete userStates[chatId];
  }
});

async function handleTTS(chatId, text) {
  try {
    if (text.length > 500) {
      return bot.sendMessage(chatId, 'Text too long. Max 500 characters.');
    }
    const url = gtts.getAudioUrl(text, { lang: 'en', slow: false, host: 'https://translate.google.com' });
    await bot.sendVoice(chatId, url, { caption: 'Audio generated.' });
  } catch (e) {
    bot.sendMessage(chatId, 'Could not generate audio. Try shorter text.');
  }
}

async function handleTranslate(chatId, text, targetLang) {
  try {
    const res = await axios.get('https://translate.googleapis.com/translate_a/single', {
      params: { client: 'gtx', sl: 'auto', tl: targetLang, dt: 't', q: text }
    });
    const translated = res.data[0][0][0];
    bot.sendMessage(chatId, `Translation (${targetLang}):\n${translated}`);
  } catch (e) {
    bot.sendMessage(chatId, 'Translation failed. Check the language code and try again.');
  }
}

async function handleQR(chatId, text) {
  try {
    const buffer = await QRCode.toBuffer(text, { width: 300 });
    await bot.sendPhoto(chatId, buffer, { caption: 'QR code generated.' });
  } catch (e) {
    bot.sendMessage(chatId, 'Could not generate QR code.');
  }
}

async function handlePoll(chatId, question, optionsText) {
  const options = optionsText.split(',').map(s => s.trim()).filter(Boolean);
  if (options.length < 2 || options.length > 10) {
    return bot.sendMessage(chatId, 'Provide 2 to 10 options separated by commas.');
  }
  await bot.sendPoll(chatId, question, options);
}

function handleCount(chatId, text) {
  const chars = text.length;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  bot.sendMessage(chatId, `Characters: ${chars}\nWords: ${words}`);
}

async function handleRemind(chatId, text) {
  const match = text.match(/^(\d+)\s+(.+)$/);
  if (!match) {
    return bot.sendMessage(chatId, 'Format: minutes message\nExample: 10 Check the oven');
  }
  const minutes = parseInt(match[1], 10);
  const message = match[2];
  if (minutes < 1 || minutes > 1440) {
    return bot.sendMessage(chatId, 'Minutes must be between 1 and 1440.');
  }
  bot.sendMessage(chatId, `Reminder set for ${minutes} minute(s) from now.`);
  setTimeout(() => {
    bot.sendMessage(chatId, `Reminder: ${message}`);
  }, minutes * 60 * 1000);
}

bot.on('polling_error', (err) => {
  console.error('Polling error:', err.message);
});

console.log('SB24GZ345bot is running.');
