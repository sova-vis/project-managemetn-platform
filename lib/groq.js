// Groq: translation until a Claude key is added, and speech to text when there is no ElevenLabs key.
import { LanguageError } from './errors.js';

export const GROQ_TEXT = 'openai/gpt-oss-120b', GROQ_BACKUP = 'openai/gpt-oss-20b', GROQ_VOICE = 'whisper-large-v3';
const EXT = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/flac': 'flac' };
const NAMES = { french: 'fr', english: 'en' };
// Whisper learned from subtitles and writes lines like these when nobody speaks.
const GHOST = /^\W*(sous-titr\w*[^.]*|sous-titrage[^.]*|.*amara\.org.*|merci d['’]avoir regard[ée].*|thanks? (you )?for watching.*|subtitles by.*)\W*$/i;
const span = s => s < 90 ? `${Math.ceil(s)} seconds` : s < 5400 ? `${Math.ceil(s / 60)} minutes` : `${Math.ceil(s / 3600)} hours`;

export class Groq {
  constructor({ key, base = process.env.GROQ_BASE || 'https://api.groq.com', pause = 1500, patience = 45 }) { Object.assign(this, { key, base, pause, patience, lines: {}, backUntil: 0 }); }
  get onBackup() { return Date.now() < this.backUntil; }

  // One request at a time of each kind, because the free plan allows only a few per minute.
  post(path, make, kind) { const job = (this.lines[kind] ?? Promise.resolve()).catch(() => {}).then(() => this.send(path, make, kind)); this.lines[kind] = job; return job; }
  async send(path, make, kind) {
    const pausing = s => new Promise(r => setTimeout(r, s * this.pause / 1.5)); let waited = 0;
    for (let n = 0; ; n++) {
      let res, data = {};
      try {
        const { headers = {}, body } = make();
        res = await fetch(this.base + '/openai/v1/' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + this.key, ...headers }, body, signal: AbortSignal.timeout(120000) });
        data = await res.json().catch(() => ({}));
      } catch { if (n < 2) { await pausing(1.5 * 2 ** n); continue; } throw new LanguageError('Groq could not be reached. Check the internet connection.'); }
      if (res.ok) return data;
      const code = data.error?.code ?? '', say = String(data.error?.message ?? '');
      if (code === 'json_validate_failed') return null;                       // it broke the agreed format: the caller asks again
      if (res.status === 429) {
        const s = Number(res.headers.get('retry-after')) || 10;
        if (waited + s <= this.patience) { waited += s; await pausing(s); continue; }
        throw Object.assign(new LanguageError(`Groq’s limit for ${kind === 'voice' ? 'voice messages' : 'translations'} is used up. Try again in about ${span(s)}.`), { wait: s });
      }
      if (res.status >= 500 && n < 2) { await pausing(1.5 * 2 ** n); continue; }
      if (res.status === 401) throw new LanguageError('Groq did not accept the key. Check it in Settings.');
      if (res.status === 403) throw new LanguageError('Groq refused this request. Check that the key may use ' + (kind === 'voice' ? GROQ_VOICE : GROQ_TEXT) + '.');
      if (res.status === 413) throw new LanguageError('This message is too long for this Groq plan.');
      if (res.status >= 500) throw new LanguageError('Groq is busy right now.');
      throw new LanguageError('Groq returned an error: ' + say.slice(0, 200));
    }
  }

  // Returns the raw answer, or '' when it was cut off.
  // The free plan counts each model on its own, so the smaller one takes over while the main one is used up.
  async ask(q) {
    if (this.onBackup) return this.chat(GROQ_BACKUP, q);
    try { return await this.chat(GROQ_TEXT, q); }
    catch (e) { if (!e.wait) throw e; this.backUntil = Date.now() + e.wait * 1000; return this.chat(GROQ_BACKUP, q); }
  }
  async chat(model, { system, user, schema, room, effort = 'low' }) {
    const body = JSON.stringify({
      model, reasoning_effort: effort, include_reasoning: false, max_completion_tokens: room,
      messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: user }],
      ...(schema && { response_format: { type: 'json_schema', json_schema: { name: 'translation', strict: true, schema } } })
    });
    const d = await this.post('chat/completions', () => ({ headers: { 'Content-Type': 'application/json' }, body }), 'text'), c = d?.choices?.[0];
    return c && c.finish_reason !== 'length' ? String(c.message?.content ?? '') : '';
  }

  async transcribe(audio, mime, { words = [], expect }) {
    const first = await this.hear(audio, mime, words);
    if (!first.text || ['fr', 'en'].includes(first.language) || !expect) return first;
    const second = await this.hear(audio, mime, words, expect);                // an accent was taken for a third language: keep whichever reading fits the sound better
    return second.text && second.sure > first.sure ? second : first;
  }
  async hear(audio, mime, words, language) {
    const type = String(mime).split(';')[0].toLowerCase();
    const d = await this.post('audio/transcriptions', () => {
      const f = new FormData(); f.append('model', GROQ_VOICE); f.append('file', new Blob([audio], { type }), 'voice.' + (EXT[type] ?? 'webm'));
      f.append('response_format', 'verbose_json'); f.append('temperature', '0'); if (language) f.append('language', language);
      let hint = ''; for (const w of words) if (hint.length + w.length < 400) hint += (hint && ', ') + w; if (hint) f.append('prompt', hint + '.');     // it reads at most 224 tokens
      return { body: f };
    }, 'voice') ?? {};
    const parts = (d.segments ?? [{ text: d.text ?? '' }]).filter(s => !(s.no_speech_prob > 0.6 && s.avg_logprob < -0.7) && !GHOST.test(s.text.trim()));
    const l = String(d.language ?? '').toLowerCase();
    return {
      text: parts.map(s => s.text).join('').trim(), language: NAMES[l] ?? l, unclear: parts.filter(s => s.avg_logprob < -0.6).map(s => s.text.trim()).slice(0, 8),
      sure: parts.reduce((n, s) => n + (s.avg_logprob ?? 0), 0) / (parts.length || 1)
    };
  }
}
