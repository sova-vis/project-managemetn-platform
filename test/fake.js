// Stand-ins for ElevenLabs and Claude that speak the same formats. They prove the app works, not how good the real services are.
import http from 'node:http';
const start = async fn => { const s = http.createServer(fn); await new Promise(r => s.listen(0, '127.0.0.1', r)); return { base: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } }; };
const body = async req => { const p = []; for await (const c of req) p.push(c); return Buffer.concat(p); };

export async function fakeScribe(answer) {
  const x = { calls: [], answer };
  return Object.assign(x, await start(async (req, res) => {
    const form = await new Response(await body(req), { headers: { 'content-type': req.headers['content-type'] } }).formData(), call = { key: req.headers['xi-api-key'], path: req.url, words: form.getAll('keyterms') };
    for (const [k, v] of form) if (k !== 'keyterms') call[k] = v; x.calls.push(call);
    const a = call.key !== 'good' ? { status: 401, detail: { status: 'invalid_api_key', message: 'Invalid API key' } } : await x.answer(call, x.calls.length);
    res.writeHead(a.status ?? 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(a.status ? { detail: a.detail } : { language_code: 'fra', language_probability: 0.99, text: '', words: [], ...a }));
  }));
}
export async function fakeClaude(answer) {
  const x = { calls: [], answer };
  return Object.assign(x, await start(async (req, res) => {
    const b = JSON.parse((await body(req)).toString()); x.calls.push({ ...b, beta: req.headers['anthropic-beta'] });
    const out = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json', 'x-should-retry': 'false' }); res.end(JSON.stringify(o)); };
    if (req.headers.authorization !== 'Bearer good') return out(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    const input = b.output_config?.format ? JSON.parse(b.messages[0].content) : null, a = input ? await x.answer(input, x.calls.length) : {};
    if (a.status) return out(a.status, { type: 'error', error: { type: 'api_error', message: a.message ?? 'x' } });
    const text = a.raw ?? (input ? JSON.stringify({ language: 'fr', cleaned: '', english: '', french: '', doubts: [], ...a }) : 'OK');
    out(200, { id: 'msg_1', type: 'message', role: 'assistant', model: b.model, stop_reason: a.stop ?? 'end_turn', content: a.stop === 'refusal' ? [] : [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } });
  }));
}
export async function fakeGroq({ text, voice }) {
  const x = { calls: [], text, voice };
  return Object.assign(x, await start(async (req, res) => {
    const raw = await body(req), say = req.url.endsWith('chat/completions'); let call;
    if (say) call = JSON.parse(raw.toString()); else { call = {}; for (const [k, v] of await new Response(raw, { headers: { 'content-type': req.headers['content-type'] } }).formData()) call[k] = v; }
    Object.assign(call, { path: req.url }); x.calls.push(call);
    const input = say && call.response_format ? JSON.parse(call.messages[1].content) : null;
    const a = req.headers.authorization !== 'Bearer good' ? { status: 401 } : say ? (input ? await x.text(input, x.calls.length) : { raw: 'OK' }) : await x.voice(call, x.calls.length);
    res.writeHead(a.status ?? 200, { 'Content-Type': 'application/json', ...(a.after && { 'retry-after': String(a.after) }) });
    res.end(JSON.stringify(a.status ? { error: { message: 'x', code: a.code } } : say ? { choices: [{ finish_reason: a.stop ?? 'stop', message: { content: a.raw ?? JSON.stringify({ a_original_language: a.language ?? 'fr', b_cleaned: a.cleaned ?? '', c_english: a.english ?? '', d_french: a.french ?? 'x', e_doubts: a.doubts ?? [] }) } }] } : { language: 'French', segments: [], ...a }));
  }));
}
