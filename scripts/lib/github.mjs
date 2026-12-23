// Aufrufe von GitHub für den Workflow «Fassungen»: Zuweisung und Kommentare an Issues und Pull Requests, Vermerke im Lauf.
// Umgebung: GH_TOKEN, GH_REPO für gh; ZUSTAENDIG Konto der zuständigen Person (Vorgabe im Workflow: Variable
// FASSUNGEN_ZUSTAENDIG des Repositorys, sonst die Person, auf deren Konto der Lauf startet).
// Zuweisung und Kommentare sind Beiwerk: Scheitern sie, vermerkt der Lauf das und arbeitet weiter.
import { spawnSync } from 'node:child_process';

const DAY = 24 * 60 * 60 * 1000;
/** Mindestabstand in Tagen bis zur Erinnerung und zwischen zwei gleichen Kommentaren. Sechs statt sieben, weil GitHub den
 *  Montagslauf um Stunden verschiebt: Startet er früher am Tag als in der Vorwoche, wären sieben Tage noch nicht um. */
export const REMIND_DAYS = 6;

export function gh(args, input) {
  const r = spawnSync('gh', args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`gh: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(' ')}: ${(r.stderr || r.stdout || '').trim()}`);
  return r.stdout;
}

/** Vermerk in der Übersicht des Laufs (GitHub Actions), sonst auf stderr. level: error oder warning. */
export function annotate(level, text) {
  if (process.env.GITHUB_ACTIONS === 'true') console.log(`::${level}::${text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
  else console.error(text);
}

/** Konto der zuständigen Person oder null. Konten von Apps («…[bot]») lassen sich nicht zuweisen. */
export const responsible = () => { const l = (process.env.ZUSTAENDIG || '').trim().replace(/^@/, ''); return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(l) ? l : null; };

const path = (number, rest = '') => `repos/{owner}/{repo}/issues/${number}${rest}`;
const post = (p, body) => JSON.parse(gh(['api', '--method', 'POST', p, '--input', '-'], JSON.stringify(body)) || '{}');
const logins = (x) => (x.assignees || []).map((a) => a.login);

/** Weist Issue oder Pull Request der zuständigen Person zu, ausser es ist schon jemand zugewiesen. Ergebnis: zugewiesene Konten. */
export function assign(number) {
  try {
    const now = logins(JSON.parse(gh(['api', path(number)])));
    const who = responsible();
    if (now.length || !who) return now;
    // GitHub übergeht ein Konto ohne Zugriff auf das Repository, ohne einen Fehler zu melden
    const after = logins(post(path(number, '/assignees'), { assignees: [who] }));
    if (!after.includes(who)) annotate('warning', `#${number} liess sich nicht zuweisen: Das Konto aus FASSUNGEN_ZUSTAENDIG hat keinen Zugriff auf das Repository oder ist falsch geschrieben.`);
    return after;
  } catch (e) { annotate('warning', `#${number} liess sich nicht zuweisen: ${e.message}`); return []; }
}

/** Kommentiert Issue oder Pull Request, höchstens einmal je REMIND_DAYS Tage und Art. text: Funktion der zugewiesenen Konten. */
export function notify(number, kind, text, { now = Date.now() } = {}) {
  try {
    const mark = `<!-- sr-fassungen-${kind} -->`;
    const since = new Date(now - REMIND_DAYS * DAY).toISOString().replace(/\.\d+Z$/, 'Z');
    const recent = JSON.parse(gh(['api', path(number, `/comments?since=${since}&per_page=100`)]));
    if (recent.some((c) => (c.body || '').startsWith(mark) && c.created_at >= since)) return false;
    const to = assign(number);
    post(path(number, '/comments'), { body: `${mark}\n${text(to.length || !responsible() ? to : [responsible()])}` });
    console.log(`Kommentar zu #${number} geschrieben.`);
    return true;
  } catch (e) { annotate('warning', `Kommentar zu #${number} nicht geschrieben: ${e.message}`); return false; }
}

/** Ist der Pull Request seit der Vorwoche offen? */
export const overdue = (createdAt, now = Date.now()) => !!createdAt && now - Date.parse(createdAt) >= REMIND_DAYS * DAY;
