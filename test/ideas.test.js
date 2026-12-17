// What a meeting suggests, and what happens when someone adds it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, until, SUM } from './meet.js';

const SAID = 'Amélie : Bonjour. Il faut envoyer les plans de la cuisine vendredi, c’est urgent.\nSam : D’accord, je m’en occupe. Pour le carrelage, on garde le blanc.\nAmélie : Et qui paie la livraison ? On ne sait pas encore.', HELD = '2026-12-16T10:00:00';
const one = p => ({ a_quote: '', b_kind: 'ticket', c_ticket: 0, d_title: '', e_text: '', f_a_weekday: '', f_due: '', g_priority: 'normal', h_person: '', i_risk: 'moderate', j_project: 0, k_steps: [], l_same_as: 0, ...p });
const zap = (x, more = {}) => x.zap({ title: 'Point cuisine', transcript: SAID, summary: SUM, created_at: HELD, app: 'Plaud', ...more });
const full = async (who, side, id, lang = '') => (await who(`${side}/meeting?id=${id}${lang && '&lang=' + lang}`)).data;

async function project(x) {
  const p = (await x.client('client/project', { name: 'Cuisine' })).data, t = (await x.team('team/ticket', { title: 'Choose the tiles', project: p.id })).data, hidden = (await x.team('team/ticket', { title: 'Our margin on this job', project: p.id, shared: false })).data;
  return { p, t, hidden };
}

test('a meeting becomes suggestions: checked against what is really there, and nothing is added by itself', async t => {
  let t1; const x = await setup(t, { find: d => [
    one({ a_quote: 'envoyer les plans de la cuisine vendredi', d_title: 'Send the kitchen plans', e_text: 'Amélie needs the kitchen plans by Friday.', f_due: '2026-12-18', g_priority: 'urgent', h_person: 'sam', j_project: d.projects[0].id, k_steps: ['Check the sizes', ' '] }),
    one({ a_quote: 'words nobody said', d_title: 'Book the van', e_text: 'For the delivery.', f_due: '2026-02-31', h_person: 'Somebody Else', j_project: 999 }),
    one({ d_title: 'choose the tiles!', e_text: 'It exists already.' }), one({ b_kind: 'other' }), null, one({ b_kind: 'question' }),
    one({ b_kind: 'comment', c_ticket: t1.id, e_text: 'White tiles stay.' }), one({ b_kind: 'comment', c_ticket: 777, e_text: 'A note without a ticket.' }),
    one({ b_kind: 'question', e_text: 'Who pays for the delivery?', i_risk: 'blocking', a_quote: 'qui paie la livraison' })] });
  const { p, t: tiles } = await project(x); t1 = tiles; await zap(x); const [m] = await x.found(1); assert.deepEqual([m.ideasState, m.ideas], ['done', 5]);
  const asked = x.reads[0]; assert.equal(asked.meeting_date, 'Wed 2026-12-16'); assert.equal(asked.calendar.this_week, 'Thu 2026-12-17, Fri 2026-12-18, Sat 2026-12-19, Sun 2026-12-20'); assert.match(asked.calendar.next_week, /^Mon 2026-12-21, .*Sun 2026-12-27$/); assert.match(asked.calendar.later, /^Mon 2026-12-28, /); assert.deepEqual(asked.projects.map(q => q.name), ['Cuisine']); assert.ok(asked.text.includes('qui paie la livraison') && asked.text.includes('Livrer vendredi'));
  assert.deepEqual(asked.open_tickets.map(q => q.title), ['Choose the tiles']);                     // what the managers keep to themselves is not used, because the person reads the suggestions too
  const f = await full(x.team, 'team', m.id), [plans, van, tile, note, pays] = f.ideas; assert.equal(f.ideas.length, 5);
  assert.deepEqual([plans.title, plans.due, plans.priority, plans.owner, plans.steps, plans.project, plans.quote], ['Send the kitchen plans', '2026-12-18', 1, 'Sam', ['Check the sizes'], p.id, 'envoyer les plans de la cuisine vendredi']);
  assert.deepEqual([van.due, van.owner, van.project, van.quote], [null, '', p.id, '']);              // no such day, person or project, and nobody said that
  assert.deepEqual([tile.kind, tile.ticket, tile.ticketTitle, note.kind, note.ticket], ['comment', tiles.id, 'Choose the tiles', 'comment', null]); assert.deepEqual([pays.kind, pays.risk], ['question', 'blocking']);
  const w = (await x.team('team/work')).data; assert.deepEqual([w.tickets.length, w.topics.length], [2, 0]); assert.deepEqual(x.errors, []);

  // A manager adds them: the same checks and places as by hand.
  const a = (await x.team('team/idea/add', { id: plans.id })).data; assert.equal(a.ref.what, 'ticket'); const full1 = (await x.team('team/ticket?id=' + a.ref.id)).data;
  assert.deepEqual([full1.title, full1.due, full1.priority, full1.owner, full1.status, full1.project, full1.checklist.map(i => i.text)], ['Send the kitchen plans', '2026-12-18', 1, 'Sam', 'planned', p.id, ['Check the sizes']]); assert.match(full1.details, /by Friday\.\n\nFrom the meeting “EN Point cuisine”, 16 December\.$/);
  const twice = (await x.team('team/idea/add', { id: plans.id })).data; assert.deepEqual([twice.ref.id, twice.again], [a.ref.id, true]); assert.equal((await x.team('team/work')).data.tickets.length, 3);
  await x.team('team/idea/add', { id: tile.id }); assert.equal((await x.team('team/ticket?id=' + tiles.id)).data.talk[0].body, 'White tiles stay.');
  await x.team('team/idea/add', { id: note.id }); await x.team('team/idea/add', { id: pays.id, body: 'Who pays for the delivery in January?', risk: 'high' });
  const topics = (await x.team('team/work')).data.topics.map(q => [q.kind, q.body, q.risk]); assert.deepEqual(topics, [['question', 'Who pays for the delivery in January?', 'high'], ['note', 'A note without a ticket.', 'moderate']]);
  // Turned down, brought back, and changed in the window before it is added.
  await x.team('team/idea/save', { id: van.id, gone: true }); assert.equal((await x.list())[0].ideas, 0); await x.team('team/idea/save', { id: van.id, gone: false }); assert.equal((await x.list())[0].ideas, 1);
  const b = (await x.team('team/idea/add', { id: van.id, title: 'Book a big van', details: 'Mine', due: '2027-01-05', priority: 2, owner: '', items: ['Call'], project: p.id })).data; assert.deepEqual([b.card.title, b.card.details, b.card.due, b.card.priority, b.card.items], ['Book a big van', 'Mine', '2027-01-05', 2, 1]);
  assert.equal((await x.team('team/idea/save', { id: van.id, gone: true })).status, 400);
});

test('the person whose meeting it is reads and adds suggestions in their language, and nobody else can', async t => {
  const x = await setup(t, { find: () => [one({ d_title: 'Send the kitchen plans', e_text: 'They are needed by Friday.', h_person: 'Sam' }), one({ b_kind: 'question', e_text: 'Who pays for the delivery?' })] }); const { p } = await project(x); await zap(x); const [m] = await x.found(1);
  const f = await until(async () => { const f = await full(x.client, 'client', m.id, 'fr'); return f.ideas.every(i => !i.waits) && f; }); assert.deepEqual(f.ideas.map(i => i.title || i.text), ['FR Send the kitchen plans', 'FR Who pays for the delivery?']); assert.match(f.from, /^D’après la réunion « Point cuisine », 16 décembre\.$/); assert.equal('ideasError' in f, false);
  const paul = x.person(); await paul('enter/new', { name: 'Paul', email: 'paul@example.com', password: 'longenough' }); const his = (await paul('client/project', { name: 'Paul' })).data;
  for (const [path, body] of [['client/idea/add', { id: f.ideas[0].id, project: his.id }], ['client/idea/save', { id: f.ideas[0].id, gone: true }], ['client/meeting/suggest', { id: m.id }]]) assert.equal((await paul(path, body)).status, 404, path);
  assert.equal((await x.client('client/idea/add?lang=fr', { id: f.ideas[0].id, project: his.id })).status, 404); assert.equal((await x.client('client/idea/save', { id: f.ideas[0].id, project: his.id })).status, 404);
  const a = (await x.client('client/idea/add?lang=fr', { id: f.ideas[0].id })).data, mine = (await x.client('client/ticket?lang=fr&id=' + a.ref.id)).data; assert.deepEqual([mine.title, mine.mine, mine.project], ['FR Send the kitchen plans', true, p.id]);
  const theirs = (await x.team('team/ticket?id=' + a.ref.id)).data; assert.equal(theirs.titleTr, 'Send the kitchen plans'); assert.match(theirs.detailsTr, /^They are needed by Friday\.\n\nFrom the meeting/);      // the English is kept, not translated back
  assert.deepEqual((await full(x.team, 'team', m.id)).ideas.map(i => i.state), ['added', 'new']); assert.deepEqual(x.errors, []);
});

test('a date that is not the weekday people named is put right', async t => {
  const day = (d_title, f_a_weekday, f_due) => one({ d_title, f_a_weekday, f_due }), x = await setup(t, { find: () => [day('a', 'Tue', '2026-12-20'), day('b', 'Wed', '2026-12-18'), day('c', 'Fri', '2026-12-18'), day('d', 'Mon', '2027-01-06'), day('e', 'Tue', ''), day('f', '', '2026-12-20'), day('g', 'Thu', '2026-12-16'), day('h', 'Sat', '2026-12-21')] });
  await project(x); await zap(x, { transcript: SAID + '\nSam : mardi, mercredi, lundi ou jeudi ?' }); const [m] = await x.found(1); assert.deepEqual((await full(x.team, 'team', m.id)).ideas.map(i => i.due), ['2026-12-22', '2026-12-23', '2026-12-18', '2027-01-04', null, '2026-12-20', '2026-12-17', '2026-12-21']);              // nobody said Saturday
});

test('without a project it asks for one, and the others without one go along', async t => {
  const x = await setup(t, { find: () => [one({ d_title: 'First' }), one({ d_title: 'Second' })] }); await zap(x); const [m] = await x.found(1), [a, b] = (await full(x.client, 'client', m.id, 'en')).ideas; assert.deepEqual([a.project, b.project], [0, 0]);
  assert.equal((await x.client('client/idea/add?lang=en', { id: a.id })).data.error, 'Choose a project first.'); const p = (await x.client('client/project', { name: 'New' })).data; await x.client('client/idea/save?lang=en', { id: a.id, project: p.id });
  assert.deepEqual((await full(x.client, 'client', m.id, 'en')).ideas.map(i => i.project), [p.id, p.id]); assert.equal((await x.client('client/idea/add?lang=en', { id: b.id })).status, 200);
});

test('a long meeting is read in parts, later parts correct earlier ones, and looking again keeps what people decided', async t => {
  const long = 'Sam : On parle encore du chantier et des détails de la maison.\n'.repeat(260); let round = 1;
  const x = await setup(t, { find: d => { const part = Number(d.part.split(' ')[0]); if (round === 2) return part === 1 ? [one({ d_title: 'Send the plans' }), one({ d_title: 'Old idea' }), one({ d_title: 'Brand new' })] : []; return part === 1 ? [one({ d_title: 'Send the plans', f_due: '2026-12-18' }), one({ d_title: 'Old idea' })] : part === 2 ? [one({ d_title: 'Send the plans', f_due: '2026-12-21', l_same_as: 1 }), one({ d_title: 'old idea' })] : []; } });
  await project(x); await zap(x, { transcript: long }); const [m] = await x.found(1); assert.ok(x.reads.length > 2); assert.deepEqual(x.reads[1].already_found.map(f => [f.number, f.text, f.due]), [[1, 'Send the plans', '2026-12-18'], [2, 'Old idea', undefined]]);
  const f = await full(x.team, 'team', m.id); assert.deepEqual(f.ideas.map(i => [i.title, i.due]), [['Send the plans', '2026-12-21'], ['Old idea', null]]);
  await x.team('team/idea/add', { id: f.ideas[0].id }); await x.team('team/idea/save', { id: f.ideas[1].id, gone: true }); round = 2; await x.team('team/meeting/suggest', { id: m.id }); await x.found(1);
  assert.deepEqual((await full(x.team, 'team', m.id)).ideas.map(i => [i.title, i.state]), [['Send the plans', 'added'], ['Old idea', 'gone'], ['Brand new', 'new']]); assert.ok(x.reads.at(-1).handled.includes('Old idea')); assert.deepEqual(x.errors, []);
});

test('an answer that is cut off is asked for in halves, a failure keeps what was found, and a restart finishes the job', async t => {
  let broken = false, block = null; const x = await setup(t, { find: async d => { if (block) await block; if (broken) return 'not json'; return d.text.length > 3000 ? '' : [one({ d_title: 'Task ' + d.text.length })]; } }); await project(x);
  await zap(x, { transcript: 'Sam : On parle du chantier et de la maison.\n'.repeat(120) }); const [m] = await x.found(1); assert.equal(m.ideasState, 'done'); assert.ok(m.ideas >= 2);
  broken = true; await x.team('team/meeting/suggest', { id: m.id }); const [bad] = await until(async () => { const l = await x.list(); return l[0].ideasState === 'failed' && l; }); assert.equal(bad.ideas, m.ideas); assert.equal(bad.ideasError, 'The suggestions came back incomplete. Try again.');
  broken = false; let go; block = new Promise(r => { go = r; }); await x.team('team/meeting/suggest', { id: m.id }); assert.equal((await x.list())[0].ideasState, 'working'); await x.restart(); go(); block = null; const [again] = await x.found(1); assert.equal(again.ideasState, 'done'); assert.deepEqual(x.errors, []);
});

test('meetings from before are read when someone asks, and a new version of a meeting is read again', async t => {
  let n = 0; const x = await setup(t, { find: () => [one({ d_title: 'Round ' + ++n })] }); await project(x); await zap(x); const [m] = await x.found(1); x.store.q("UPDATE meetings SET ideas = ''").run(); x.store.q('DELETE FROM ideas').run(); await x.restart(); await new Promise(r => setTimeout(r, 60)); assert.equal((await x.list())[0].ideasState, ''); assert.equal(n, 1);
  await x.client('client/meeting/suggest?lang=en', { id: m.id }); await x.found(1); assert.equal(n, 2);
  await zap(x, { summary: SUM + '\n- Encore une chose' }); await until(async () => n === 3); await x.found(1); assert.deepEqual((await full(x.team, 'team', m.id)).ideas.map(i => i.title), ['Round 3']);
});
