// api/generate.js
// Принимает три случая:
// 1. Общий код доступа (ACCESS_CODE)
// 2. AppSumo-коды вида CSA-XXXX-XXXX (проверяются через GitHub codes.json,
//    аналогично остальным продуктам Plainwork)
// 3. trial: true — одна бесплатная генерация без кода, чтобы модераторы
//    маркетплейсов могли реально попробовать продукт.
//
// Поддерживает два формата запроса:
// - { prompt: "..." } — обычный текстовый запрос (как раньше)
// - { prompt: "...", images: [{ base64, mediaType }, ...] } — запрос с
//   фотографиями (для функции "загрузка фото → план размещения")
// ===================================================================
// Защита доступа и лимитов -- на сервере, очисткой кэша не обходится.
// - Код доступа проверяется: общий (ACCESS_CODE) или уникальный из списка
//   ../appsumo/codes.json (выдуманный код не пройдёт).
// - Пробные генерации: 1 на IP-адрес на 30 дней.
// - Лимит: 50 генераций в день на уникальный код; для общего кода --
//   50 в день на каждый IP-адрес (покупатели не делят один лимит).
// - Неудачная генерация не списывается.
// - Лимиты работают, когда к проекту подключена база Upstash Redis
//   (переменные UPSTASH_REDIS_REST_KV_REST_API_URL / _TOKEN). Без неё
//   проверка кода всё равно работает, а лимиты просто не считаются.
// ===================================================================
import { createRequire } from 'module';
const __require = createRequire(import.meta.url);

const GUARD = { product: 'cs', daily: 50, trialMax: 1 };
const TRIAL_TTL = 30 * 24 * 3600;
const REDIS_URL = process.env.UPSTASH_REDIS_REST_KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN;

async function redis(commands) {
  const r = await fetch(`${REDIS_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands)
  });
  if (!r.ok) throw new Error(`redis http ${r.status}`);
  const data = await r.json();
  return data.map(item => { if (item.error) throw new Error(item.error); return item.result; });
}

let codeSet = null;
function knownCodes() {
  if (codeSet) return codeSet;
  try {
    const list = __require('../appsumo/codes.json');
    const arr = Array.isArray(list) ? list : Object.values(list).flat();
    codeSet = new Set(arr.map(c => String(c && typeof c === 'object' ? c.code : c).trim().toUpperCase()));
  } catch (e) {
    console.error('Could not load codes list:', e.message);
    codeSet = new Set();
  }
  return codeSet;
}

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req.headers['x-real-ip'] || '') || 'unknown';
}

// Счётчик с лимитом: +1, если превышен -- откат. Возвращает { ok, used, refund }.
async function takeOne(key, max, ttl) {
  const [n] = await redis([['INCR', key]]);
  if (n === 1) await redis([['EXPIRE', key, ttl]]);
  if (n > max) {
    await redis([['DECR', key]]);
    return { ok: false, used: max };
  }
  return { ok: true, used: n, refund: async () => { try { await redis([['DECR', key]]); } catch (e) {} } };
}

const noRefund = async () => {};

async function guard(req, licenseCode, wantsTrial) {
  const code = typeof licenseCode === 'string' ? licenseCode.trim().toUpperCase() : '';
  const sharedCode = String(process.env.ACCESS_CODE || '').trim().toUpperCase();
  const shared = Boolean(code) && Boolean(sharedCode) && code === sharedCode;
  const unique = !shared && Boolean(code) && knownCodes().has(code);
  const redisOn = Boolean(REDIS_URL && REDIS_TOKEN);
  const ip = clientIp(req);
  const p = GUARD.product;

  if (!shared && !unique) {
    if (code || !wantsTrial) {
      return { ok: false, status: 403, body: { error: 'Invalid access code.', code: 'invalid_code' } };
    }
    if (!redisOn) return { ok: true, refund: noRefund };
    try {
      const t = await takeOne(`${p}:trial:${ip}`, GUARD.trialMax, TRIAL_TTL);
      if (!t.ok) {
        return { ok: false, status: 403, body: { error: 'Your free preview is used. Enter your access code to continue.', code: 'trial_used' } };
      }
      return { ok: true, refund: t.refund };
    } catch (e) {
      console.error('Trial check failed, allowing request:', e.message);
      return { ok: true, refund: noRefund };
    }
  }

  if (!redisOn) return { ok: true, refund: noRefund };
  try {
    const today = new Date().toISOString().slice(0, 10);
    const who = shared ? `shared:${ip}` : code;
    const l = await takeOne(`${p}:limit:${who}:${today}`, GUARD.daily, 93600);
    if (!l.ok) {
      return { ok: false, status: 429, body: { error: `Daily limit of ${GUARD.daily} generations reached. Come back tomorrow.`, code: 'limit_reached' } };
    }
    return { ok: true, refund: l.refund };
  } catch (e) {
    console.error('Limit check failed, allowing request:', e.message);
    return { ok: true, refund: noRefund };
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return innerHandler(req, res);
  const body = req.body || {};
  const g = await guard(req, body.licenseCode, body.trial === true);
  if (!g.ok) return res.status(g.status).json(g.body);

  // Если генерация не удалась (ответ с ошибкой) -- возвращаем списанное.
  let status = 200;
  const origStatus = res.status.bind(res);
  res.status = (s) => { status = s; return origStatus(s); };
  try {
    const out = await innerHandler(req, res);
    if (status >= 400) await g.refund();
    return out;
  } catch (e) {
    await g.refund();
    throw e;
  }
}
// ============================ конец защиты ============================



// Instagram only: enforce five relevant, unique hashtags in weekly ideas
// and in individual regeneration. All other modes/platforms are untouched.
const INSTAGRAM_HASHTAG_COUNT = 5;
const isInstagram = value => typeof value === 'string' && value.trim().toLowerCase() === 'instagram';

function instagramScope(prompt) {
  if (typeof prompt !== 'string') return null;
  const weekly = prompt.startsWith('You are a social media content strategist. Give a week of post IDEAS') ||
    prompt.startsWith('You are a social media content strategist building a cross-platform calendar.');
  const singleDay = prompt.startsWith('Give ONE new alternative post idea for ');
  if (!weekly && !singleDay) return null;
  // Use only the final response schema, not business/topic text mentioning Instagram.
  const schema = prompt.slice(prompt.lastIndexOf('Respond ONLY with valid JSON:'));
  const platform = schema.match(/"platform"\s*:\s*"([^"\r\n]+)"/)?.[1];
  if (!platform) return null;
  const mixed = platform.startsWith('one of:');
  const platforms = mixed ? platform.slice(7).split(',').map(p => p.trim()) : [platform];
  if (!platforms.some(isInstagram)) return null;
  return { weekly, mixed };
}

const INSTAGRAM_INSTRUCTION = 'For every Instagram idea, return exactly five distinct, relevant hashtags in its hashtags array. This overrides any earlier 2-3 hashtag instruction or three-item example only for Instagram. Keep the requested output language. Do not repeat hashtags within an idea; do not use spaces or punctuation within a hashtag. All other platforms keep the original hashtag instructions. Preserve the requested JSON schema.';

function cleanInstagramTags(values) {
  const tags = [], seen = new Set();
  for (const raw of Array.isArray(values) ? values : []) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim().replace(/^#+/, '').normalize('NFC');
    if (!/^[\p{L}\p{M}\p{N}_\u200c\u200d]+$/u.test(tag) || !/[\p{L}\p{N}]/u.test(tag)) continue;
    const key = tag.normalize('NFKC').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length === INSTAGRAM_HASHTAG_COUNT) break;
  }
  return tags;
}

function readModelJSON(data) {
  return JSON.parse((data.content?.map(b => b.text || '').join('') || '').replace(/```json|```/g, '').trim());
}

async function enforceInstagramHashtags(data, scope, originalPrompt, requestModel) {
  if (!scope) return data;
  const parsed = readModelJSON(data);
  const ideas = scope.weekly ? parsed.ideas : [parsed];
  if (!Array.isArray(ideas) || !ideas.length || ideas.some(it => !it || typeof it !== 'object')) {
    throw new Error('Invalid ideas response');
  }
  const targets = ideas.map((idea, index) => ({ idea, index }))
    .filter(({ idea }) => !scope.mixed || isInstagram(idea.platform));
  if (!targets.length) return data;
  for (const { idea } of targets) idea.hashtags = cleanInstagramTags(idea.hashtags);
  const missing = targets.filter(({ idea }) => idea.hashtags.length < INSTAGRAM_HASHTAG_COUNT);
  if (missing.length) {
    // One bounded repair request, within the same licensed generation.
    // Never invent generic filler hashtags or rewrite the existing post ideas.
    const rows = missing.map(({ idea, index }) => ({ index, day: idea.day, idea: idea.idea, existing: idea.hashtags }));
    const repairPrompt = 'Original planning context and language instruction:\n' + originalPrompt +
      '\n\nGenerate hashtags ONLY for the Instagram ideas in this JSON: ' + JSON.stringify(rows) +
      '\nFor every index, supply five distinct relevant hashtags in the original requested language. Include the existing tags if relevant, and add enough new tags. Do not change any idea or index. Respond ONLY with JSON: {"repairs":[{"index":0,"hashtags":["tag1","tag2","tag3","tag4","tag5"]}]}. Return one entry per supplied index.';
    const repairData = await requestModel(repairPrompt, 1800, INSTAGRAM_INSTRUCTION);
    const repairs = readModelJSON(repairData).repairs;
    if (!Array.isArray(repairs)) throw new Error('Invalid Instagram hashtag repair');
    for (const { idea, index } of missing) {
      const repair = repairs.find(row => row?.index === index);
      idea.hashtags = cleanInstagramTags([...idea.hashtags, ...(Array.isArray(repair?.hashtags) ? repair.hashtags : [])]);
    }
  }
  if (targets.some(({ idea }) => idea.hashtags.length !== INSTAGRAM_HASHTAG_COUNT)) {
    throw new Error('Instagram hashtag count could not be satisfied');
  }
  // The client expects Anthropic's existing response envelope and parses its text.
  let replaced = false;
  const content = data.content.flatMap(block => {
    if (typeof block.text !== 'string') return [block];
    if (replaced) return [];
    replaced = true;
    return [{ ...block, text: JSON.stringify(parsed) }];
  });
  return { ...data, content };
}

async function innerHandler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { licenseCode, prompt, images, trial } = req.body || {};

  const isSharedCode = licenseCode && licenseCode === process.env.ACCESS_CODE;
  const isAppSumoCode = licenseCode && licenseCode.trim().toUpperCase().startsWith('CSA-');
  const isFreeTrial = trial === true;

  // Код доступа и лимиты уже проверены в handler (см. защиту выше).

  if (!prompt) {
    return res.status(400).json({ error: 'No prompt provided.' });
  }

  // Ограничение на количество фото за раз (защита от слишком больших запросов)
  if (images && images.length > 7) {
    return res.status(400).json({ error: 'Too many images -- 7 maximum.' });
  }

  // Собираем содержимое сообщения: если есть фото — массив блоков
  // (картинки + текст), если нет — просто текст, как раньше
  let content;
  if (images && images.length > 0) {
    content = [
      ...images.map(img => ({
        type: 'image',
        source: { type: 'base64', media_type: img.mediaType || 'image/jpeg', data: img.base64 },
      })),
      { type: 'text', text: prompt },
    ];
  } else {
    content = prompt;
  }

  try {
    const scope = instagramScope(prompt);
    async function requestModel(message, maxTokens, systemInstruction) {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: maxTokens,
          ...(systemInstruction ? { system: systemInstruction } : {}),
          messages: [{ role: 'user', content: message }],
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        console.error('Anthropic error:', response.status);
        const error = new Error('Generation failed. Please try again.');
        error.upstream = true;
        throw error;
      }
      return data;
    }
    let data;
    try {
      data = await requestModel(content, scope ? 2600 : 1500, scope ? INSTAGRAM_INSTRUCTION : undefined);
      if (scope) {
        try {
          data = await enforceInstagramHashtags(data, scope, prompt, requestModel);
        } catch (err) {
          console.error('Instagram hashtag validation:', err.message);
          return res.status(502).json({ error: 'Generation failed. Please try again.' });
        }
      }
    } catch (err) {
      if (err.upstream) return res.status(502).json({ error: 'Generation failed. Please try again.' });
      throw err;
    }
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: 'Error contacting AI.' });
  }
}
