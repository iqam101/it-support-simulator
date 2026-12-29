// =============================================================================
// ai-main.js — the OpenRouter side of the AI features. Runs in the desktop
// program (main.js), never in the simulator page.
//
// WHY IT LIVES HERE
//   The page only ever says "ask the model this". The API key is stored and
//   used on this side:
//     * it is encrypted with the Windows account (Electron safeStorage / DPAPI)
//       before it is written to disk
//     * the page cannot read it back: it can only ask whether one is saved
//     * requests go to two fixed openrouter.ai addresses and nowhere else
//
//   createAI({ file, safeStorage, fs, fetch }) -> { status, setKey, clearKey, setModel, models, chat }
//   Everything is passed in, so the logic can be tested without Electron.
// =============================================================================
const path = require('path');

const CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MODELS_URL = 'https://openrouter.ai/api/v1/models';
const DEFAULT_MODEL = 'anthropic/claude-sonnet-5.6';
const MODEL_RE = /^[a-z0-9][a-z0-9._\-]*\/[a-z0-9][a-z0-9._\-:]*$/i;
const ROLES = ['system', 'user', 'assistant'];
const MAX_MESSAGES = 40, MAX_ONE = 20000, MAX_ALL = 60000;

module.exports = function createAI({ file, safeStorage, fs, fetch: fetchFn }) {
  let memKey = null;                      // used only if Windows cannot encrypt: the key then lasts until the app closes

  const load = () => { try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } };
  const save = o => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(o), { mode: 0o600 }); };
  const canEncrypt = () => { try { return !!safeStorage.isEncryptionAvailable(); } catch (e) { return false; } };
  function key() {
    if (memKey) return memKey;
    const c = load();
    if (typeof c.key !== 'string' || !c.key) return null;
    try { return safeStorage.decryptString(Buffer.from(c.key, 'base64')); } catch (e) { return null; }   // e.g. copied from another PC or Windows account
  }
  const model = () => { const m = load().model; return typeof m === 'string' && MODEL_RE.test(m) ? m : DEFAULT_MODEL; };

  function status() {
    const k = key();
    return { ok: true, hasKey: !!k, tail: k ? k.slice(-4) : '', model: model(), defaultModel: DEFAULT_MODEL, encrypted: canEncrypt(), saved: !!k && !memKey };
  }

  function setKey(value) {
    const k = typeof value === 'string' ? value.trim() : '';
    if (k.length < 20 || k.length > 400 || !/^[\x21-\x7e]+$/.test(k)) return { ok: false, error: 'That does not look like an API key. Paste the whole key, with no spaces or line breaks.' };
    if (!/^sk-or-/.test(k)) return { ok: false, error: 'OpenRouter keys start with "sk-or-". This looks like a key for a different service.' };
    const c = load();
    if (canEncrypt()) { c.key = safeStorage.encryptString(k).toString('base64'); memKey = null; save(c); }
    else { delete c.key; save(c); memKey = k; }      // never write an unencrypted key to disk
    return status();
  }
  function clearKey() { const c = load(); delete c.key; memKey = null; save(c); return status(); }
  function setModel(id) {
    if (typeof id !== 'string' || id.length > 120 || !MODEL_RE.test(id)) return { ok: false, error: 'That is not a valid model name.' };
    const c = load(); c.model = id; save(c);
    return status();
  }

  const explain = (code, msg) => ({
    400: 'OpenRouter could not process the request' + (msg ? ': ' + msg : '.'),
    401: 'OpenRouter rejected the API key. Check that it was pasted completely and has not been deleted or disabled.',
    402: 'Your OpenRouter account has no credit left, or the key has reached its spending limit.',
    403: 'OpenRouter refused the request' + (msg ? ': ' + msg : '.'),
    404: 'That model is not available on OpenRouter. Choose another one in the AI settings.',
    408: 'The model took too long to answer. Try again.',
    429: 'Too many requests. Wait a moment and try again (free models have tight limits).',
    502: 'The model provider is having problems. Try again, or choose another model.',
    503: 'No provider is available for that model right now. Try again, or choose another model.'
  })[code] || 'OpenRouter answered with status ' + code + (msg ? ': ' + msg : '.');
  const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').slice(0, n);
  const netError = e => e && e.name === 'TimeoutError' ? 'OpenRouter did not answer in time. Check your internet connection and try again.' : 'Could not reach OpenRouter. Check your internet connection.';

  // The public list of models (no key needed), cut down to what the settings dialog shows.
  async function models() {
    let res;
    try { res = await fetchFn(MODELS_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) }); } catch (e) { return { ok: false, error: netError(e) }; }
    if (!res.ok) return { ok: false, error: explain(res.status) };
    let data; try { data = (await res.json()).data; } catch (e) { data = null; }
    if (!Array.isArray(data)) return { ok: false, error: 'OpenRouter sent a list of models that could not be read.' };
    const perM = v => { const n = Number(v); return isFinite(n) && n >= 0 ? Math.round(n * 1e6 * 100) / 100 : null; };
    const list = data
      .filter(m => m && typeof m.id === 'string' && MODEL_RE.test(m.id) && !/:batch$/.test(m.id))
      .filter(m => { const out = m.architecture && m.architecture.output_modalities; return !Array.isArray(out) || out.includes('text'); })
      .map(m => ({ id: m.id, name: clean(m.name || m.id, 80), in: perM(m.pricing && m.pricing.prompt), out: perM(m.pricing && m.pricing.completion) }))
      .slice(0, 800);
    return { ok: true, models: list };
  }

  // req = { messages: [{ role, content }], max }  ->  { ok, text, model, usage: { in, out } }
  async function chat(req) {
    const k = key();
    if (!k) return { ok: false, error: 'No OpenRouter API key is saved. Add one in the AI settings.', noKey: true };
    const msgs = req && Array.isArray(req.messages) ? req.messages : null;
    if (!msgs || !msgs.length || msgs.length > MAX_MESSAGES) return { ok: false, error: 'The request was not valid.' };
    let total = 0;
    for (const m of msgs) {
      if (!m || !ROLES.includes(m.role) || typeof m.content !== 'string' || !m.content || m.content.length > MAX_ONE) return { ok: false, error: 'The request was not valid.' };
      total += m.content.length;
    }
    if (total > MAX_ALL) return { ok: false, error: 'The conversation has become too long. Close the chat and start a new one.' };
    const max = Math.max(16, Math.min(2000, Math.round(Number(req.max) || 600)));
    const used = model();
    let res;
    try {
      res = await fetchFn(CHAT_URL, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ model: used, max_tokens: max, messages: msgs.map(m => ({ role: m.role, content: m.content })) }),
        signal: AbortSignal.timeout(90000)
      });
    } catch (e) { return { ok: false, error: netError(e) }; }
    let body = null; try { body = await res.json(); } catch (e) { /* not JSON */ }
    const errMsg = body && body.error ? clean(typeof body.error === 'string' ? body.error : body.error.message, 240) : '';
    if (!res.ok) return { ok: false, error: explain(res.status, errMsg), status: res.status };
    if (body && body.error) return { ok: false, error: explain(Number(body.error.code) || 502, errMsg) };     // OpenRouter can report a provider error inside a 200 answer
    const msg = body && body.choices && body.choices[0] && body.choices[0].message;
    const text = msg && typeof msg.content === 'string' ? msg.content : Array.isArray(msg && msg.content) ? msg.content.filter(p => p && typeof p.text === 'string').map(p => p.text).join('') : '';
    if (!text.trim()) return { ok: false, error: 'The model sent back an empty answer. Try again, or choose another model.' };
    const u = body.usage || {};
    return { ok: true, text: clean(text, 12000), model: clean(body.model || used, 120), usage: { in: Number(u.prompt_tokens) || 0, out: Number(u.completion_tokens) || 0 } };
  }

  return { status, setKey, clearKey, setModel, models, chat };
};
module.exports.DEFAULT_MODEL = DEFAULT_MODEL;
