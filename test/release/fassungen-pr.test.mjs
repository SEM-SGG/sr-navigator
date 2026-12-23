// Tests für scripts/fassungen-pr.mjs (plan, publish) mit der Attrappe für gh (test/release/gh-stub.sh) und echtem git
// gegen ein lokales Remote. Kein Netz, kein GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeValidation } from '../../scripts/lib/fassungen.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPT = join(ROOT, 'scripts/fassungen-pr.mjs');
// git ohne persönliche Einstellungen (Signieren, Hooks) des Geräts
const GIT_ENV = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' };

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'sr-fassungen-pr-'));
  const remote = join(dir, 'remote.git'), work = join(dir, 'work'), stub = join(dir, 'stub'), bin = join(dir, 'bin'), out = join(dir, 'einbau');
  for (const d of [work, stub, bin, out]) mkdirSync(d);
  const git = (args, cwd = work) => {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ENV } });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  git(['init', '--bare', '--quiet', '-b', 'main', remote], dir);
  git(['init', '--quiet', '-b', 'main']);
  mkdirSync(join(work, 'data'));
  writeFileSync(join(work, 'package.json'), '{}\n');
  writeFileSync(join(work, 'CHANGELOG.md'), '# Änderungen\n');
  writeFileSync(join(work, 'data/library.json'), '{}');
  git(['add', '.']); git(['commit', '--quiet', '-m', 'Ausgangsstand']);
  git(['remote', 'add', 'origin', remote]); git(['push', '--quiet', 'origin', 'main']);
  writeFileSync(join(bin, 'gh'), `#!/usr/bin/env bash\nexec bash "${join(ROOT, 'test/release/gh-stub.sh')}" "$@"\n`, { mode: 0o755 });
  // Ergebnis eines Einbaus: geänderte Dateien im Arbeitsbaum, einbau.json und tests.json im Ordner out
  const change = (version) => {
    writeFileSync(join(work, 'CHANGELOG.md'), `# Änderungen\n\n## ${version} (1. Dezember 2026)\n\n- neu\n`);
    writeFileSync(join(work, 'package.json'), '{ "gehört": "nicht in den Commit" }\n');
    writeFileSync(join(work, 'data/library.json'), JSON.stringify({ v: version }));
    writeFileSync(join(work, 'notiz.txt'), 'gehört nicht in den Commit');
  };
  const run = (cmd, args, env = {}, cwd = work) => {
    const ghOut = join(dir, 'gh-output.txt'); writeFileSync(ghOut, '');
    const r = spawnSync('node', [SCRIPT, cmd, ...args], {
      cwd, encoding: 'utf8',
      env: { ...process.env, ...GIT_ENV, PATH: bin + ':' + process.env.PATH, GH_STUB_DIR: stub, GITHUB_OUTPUT: ghOut, GITHUB_STEP_SUMMARY: join(dir, 'summary.md'), BASE: 'main', PROBELAUF: 'false', ZUSTAENDIG: 'fachperson', GITHUB_ACTIONS: '', ...env },
    });
    return { ...r, output: readFileSync(ghOut, 'utf8') };
  };
  const publish = (e, t, env) => {
    writeFileSync(join(out, 'einbau.json'), JSON.stringify(e));
    const tf = join(out, 'tests.json');
    if (t) writeFileSync(tf, JSON.stringify(t)); else if (existsSync(tf)) writeFileSync(tf, 'null');
    return run('publish', ['--einbau', out], env);
  };
  const plan = (befund, env, cwd) => { const f = join(dir, 'befund.json'); writeFileSync(f, JSON.stringify(befund)); return run('plan', ['--befund', f], env, cwd); };
  const prs = () => {
    const d = join(stub, 'prs');
    if (!existsSync(d)) return [];
    return readdirSync(d).sort().map((n) => Object.fromEntries(['head', 'base', 'title', 'body', 'draft', 'state'].map((f) => [f, readFileSync(join(d, n, f), 'utf8')])));
  };
  const remoteGit = (args) => git(args, remote);
  // Zuweisung und Kommentare eines Pull Requests oder Issues; ages: Alter des Pull Requests und seiner Kommentare in Tagen setzen
  const meta = (n) => { const f = join(stub, 'meta', `${n}.json`); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : { assignees: [], comments: [] }; };
  const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
  const age = (n, days, commentDays = null) => {
    writeFileSync(join(stub, 'prs', String(n), 'created'), ago(days));
    if (commentDays !== null) { const d = meta(n); for (const c of d.comments) c.created_at = ago(commentDays); writeFileSync(join(stub, 'meta', `${n}.json`), JSON.stringify(d)); }
  };
  const setPr = (n, field, value) => writeFileSync(join(stub, 'prs', String(n), field), value);
  // Änderung einer Person auf dem Einbau-Zweig, wie über «Edit file» auf GitHub
  const byHand = (file = 'CHANGELOG.md', text = '# Änderungen\n\nvon Hand verbessert\n') => {
    const clone = mkdtempSync(join(dir, 'person-'));
    git(['clone', '--quiet', '-b', 'fassungen/einbau', remote, clone], dir);
    writeFileSync(join(clone, file), text);
    git(['add', '.'], clone); git(['commit', '--quiet', '-m', 'Changelog verbessert'], clone); git(['push', '--quiet', 'origin', 'HEAD'], clone);
    return remoteGit(['rev-parse', 'fassungen/einbau']);
  };
  const fresh = () => { git(['checkout', '--quiet', '-f', 'main']); };
  return { dir, work, remote, git, change, publish, plan, prs, remoteGit, meta, age, setPr, byHand, fresh };
}

const row = { id: 'cc-2007-759', abbr: 'VZAE', sr: '142.201', url: 'https://www.fedlex.admin.ch/eli/cc/2007/759/de', newVersions: [], newFiles: [], changedFiles: [{ stage: '20261001', lang: 'it', url: 'https://example.invalid/it-xml-1.xml' }], error: null };
const summary = { results: [{ id: 'cc-2007-759', minCov: 1, miss: 0, extra: 0, fnMiss: 0, spur: { footnote: 1, impact: 1, origin: 1, editorial: 0, structural: 0 }, rev: { total: 1, found: 1, explained: 0, open: 0 }, lang: [1, 1], keys: [1, 0], markup: 0 }], load: [{ id: 'cc-2007-759', diffs: 0 }], live: null };
function einbau(fp, o = {}) {
  return {
    today: '2026-11-23', versionBefore: '1.3.0', version: '1.3.1', rows: [row], issue: 7, fingerprint: fp,
    subject: 'SR-Navigator 1.3.1: VZAE-Fassung vom 1. Oktober 2026 nachgeführt', changelog: '- VZAE: neu',
    works: [], foreign: [], validation: judgeValidation(summary, summary), step: null, error: null, durations: {}, ...o,
  };
}
const passed = { results: [{ id: 'core', label: 'Kern mit Rohdaten (test:core)', ok: true, counts: { pass: 3 } }] };
const failedTests = { results: [{ id: 'core', label: 'Kern mit Rohdaten (test:core)', ok: false, counts: { pass: 2, fail: 1 }, tail: 'not ok 3' }] };

test('publish: eröffnet den Pull Request auf dem festen Zweig, Commit von github-actions[bot]', () => {
  const s = sandbox();
  s.change('1.3.1');
  const r = s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const [pr] = s.prs();
  assert.equal(s.prs().length, 1);
  assert.deepEqual([pr.head, pr.base, pr.draft, pr.title], ['fassungen/einbau', 'main', 'false', 'SR-Navigator 1.3.1: VZAE-Fassung vom 1. Oktober 2026 nachgeführt']);
  assert.match(pr.body, /<!-- sr-fassungen-fingerabdruck: aaaaaaaaaaaaaaaa -->/);
  assert.match(pr.body, /\nCloses #7\n$/);
  assert.equal(s.remoteGit(['log', '-1', '--format=%an <%ae>|%s', 'fassungen/einbau']), 'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>|SR-Navigator 1.3.1: VZAE-Fassung vom 1. Oktober 2026 nachgeführt');
  assert.deepEqual(s.remoteGit(['diff', '--name-only', 'main', 'fassungen/einbau']).split('\n'), ['CHANGELOG.md', 'data/library.json'], 'nur Dateien des Einbaus');
  assert.equal(s.remoteGit(['rev-parse', 'main']), s.remoteGit(['rev-parse', 'fassungen/einbau~1']), 'Zweig beginnt auf main');
});

test('plan: gleicher Fingerabdruck lässt den Pull Request unverändert, anderer baut neu', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  const same = s.plan({ hasFindings: true, fingerprint: 'aaaaaaaaaaaaaaaa', rows: [row] });
  assert.equal(same.status, 0, same.stderr);
  assert.match(same.output, /^einbau<<(\S+)\nfalse\n\1$/m);
  assert.match(same.stdout, /#1 enthält diesen Befund schon/);
  const other = s.plan({ hasFindings: true, fingerprint: 'bbbbbbbbbbbbbbbb', rows: [row] });
  assert.match(other.output, /^einbau<<(\S+)\ntrue\n\1$/m);
  assert.match(other.output, /^zweig<<(\S+)\nfassungen\/einbau\n\1$/m);
  const befund = /^befund<<(\S+)\n(.*)\n\1$/m.exec(other.output);
  assert.equal(JSON.parse(befund[2]).fingerprint, 'bbbbbbbbbbbbbbbb');
  const none = s.plan({ hasFindings: false, fingerprint: 'x', rows: [] });
  assert.match(none.output, /^einbau<<(\S+)\nfalse\n\1$/m);
  const fresh = sandbox().plan({ hasFindings: true, fingerprint: 'aaaaaaaaaaaaaaaa', rows: [row] });
  assert.match(fresh.output, /^einbau<<(\S+)\ntrue\n\1$/m);
});

test('publish: anderer Befund überschreibt den Zweig und aktualisiert Text und Titel, kein zweiter Pull Request', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  const first = s.remoteGit(['rev-parse', 'fassungen/einbau']);
  // neuer Lauf auf frischem main (wie in GitHub Actions): Arbeitsbaum zurück auf main
  spawnSync('git', ['checkout', '--quiet', '-f', 'main'], { cwd: s.work, env: { ...process.env, ...GIT_ENV } });
  s.change('1.3.1');
  const r = s.publish(einbau('bbbbbbbbbbbbbbbb', { subject: 'SR-Navigator 1.3.1: Fassungen von VZAE und EESV nachgeführt' }), passed);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(s.prs().length, 1);
  assert.match(s.prs()[0].body, /fingerabdruck: bbbbbbbbbbbbbbbb/);
  assert.equal(s.prs()[0].title, 'SR-Navigator 1.3.1: Fassungen von VZAE und EESV nachgeführt');
  assert.notEqual(s.remoteGit(['rev-parse', 'fassungen/einbau']), first);
  assert.equal(s.remoteGit(['rev-list', '--count', 'main..fassungen/einbau']), '1', 'Zweig überschrieben, nicht ergänzt');
});

test('publish: Entwurf mit Vermerk bei fehlgeschlagenem Test, Lauf endet rot; danach wieder bereit', () => {
  const s = sandbox();
  s.change('1.3.1');
  const r = s.publish(einbau('aaaaaaaaaaaaaaaa'), failedTests);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Test fehlgeschlagen: Kern mit Rohdaten/);
  const [pr] = s.prs();
  assert.equal(pr.draft, 'true');
  assert.match(pr.body, /\*\*Nicht zusammenführen\.\*\*/);
  assert.match(pr.body, /<!-- sr-fassungen-status: fehler -->/);
  // derselbe Befund wird nach einem Fehler neu gebaut
  assert.match(s.plan({ hasFindings: true, fingerprint: 'aaaaaaaaaaaaaaaa', rows: [row] }).output, /^einbau<<(\S+)\ntrue\n\1$/m);
  const ok = s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(s.prs()[0].draft, 'false');
  // und wieder zurück zum Entwurf
  s.publish(einbau('aaaaaaaaaaaaaaaa'), failedTests);
  assert.equal(s.prs()[0].draft, 'true');
});

test('publish: gescheiterter Einbau ergibt einen Entwurf mit Fehlermeldung, auch ohne geänderte Dateien', () => {
  const s = sandbox();
  const r = s.publish(einbau('aaaaaaaaaaaaaaaa', { error: 'node scripts/build-data.mjs endete mit Code 1', step: 'Bibliothek bauen', version: null, changelog: null, validation: null, foreign: null }), null);
  assert.equal(r.status, 1);
  const [pr] = s.prs();
  assert.equal(pr.draft, 'true');
  assert.match(pr.body, /Einbau gescheitert \(Bibliothek bauen\): node scripts\/build-data\.mjs endete mit Code 1/);
  assert.equal(s.remoteGit(['rev-list', '--count', 'main..fassungen/einbau']), '1', 'leerer Commit trägt den Pull Request');
});

test('publish: ohne Rohdaten kein Pull Request, kein Push', () => {
  const s = sandbox();
  const r = s.publish(einbau('aaaaaaaaaaaaaaaa', { error: 'fetch failed', step: 'Rohdaten laden' }), null);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Rohdaten von Fedlex nicht geladen: fetch failed\. Kein Pull Request; das Issue bleibt\./);
  assert.deepEqual(s.prs(), []);
  assert.equal(spawnSync('git', ['rev-parse', '--verify', '--quiet', 'refs/heads/fassungen/einbau'], { cwd: join(s.dir, 'remote.git') }).status, 1);
});

test('publish: Probelauf eröffnet einen Entwurf mit «Probelauf:» auf eigenem Zweig, ohne Closes', () => {
  const s = sandbox();
  s.change('1.3.1');
  const r = s.publish(einbau('aaaaaaaaaaaaaaaa'), passed, { PROBELAUF: 'true', BASE: 'main' });
  assert.equal(r.status, 0, r.stderr);
  const [pr] = s.prs();
  assert.deepEqual([pr.head, pr.draft], ['fassungen/probelauf-main', 'true']);
  assert.match(pr.title, /^Probelauf: SR-Navigator 1\.3\.1/);
  assert.doesNotMatch(pr.body, /Closes #/);
});

// ------------------------------------------------------------------ Zuweisung und Erinnerung

const befund = (fp, o = {}) => ({ hasFindings: true, fingerprint: fp, rows: [row], issue: 7, ...o });
const decided = (r) => /^einbau<<(\S+)\n(true|false)\n\1$/m.exec(r.output)[2];

test('publish: weist den Pull Request zu, ändert eine bestehende Zuweisung nicht und scheitert nicht daran', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  assert.deepEqual(s.meta(1).assignees, ['fachperson']);
  s.fresh(); s.change('1.3.1');
  s.publish(einbau('bbbbbbbbbbbbbbbb'), passed, { ZUSTAENDIG: 'nachfolge' });
  assert.deepEqual(s.meta(1).assignees, ['fachperson'], 'wer zugewiesen ist, bleibt es');
  for (const env of [{ ZUSTAENDIG: 'github-actions[bot]' }, { ZUSTAENDIG: '' }, { GH_STUB_FAIL_API: '1' }, { ZUSTAENDIG: 'fremd', GH_STUB_UNKNOWN_USER: 'fremd' }]) {
    const t = sandbox(); t.change('1.3.1');
    const r = t.publish(einbau('aaaaaaaaaaaaaaaa'), passed, env);
    assert.equal(r.status, 0, JSON.stringify(env) + r.stderr);
    assert.equal(t.prs().length, 1);
    assert.deepEqual(t.meta(1).assignees, []);
    assert.equal(/liess sich nicht zuweisen/.test(r.stderr), 'GH_STUB_FAIL_API' in env || env.ZUSTAENDIG === 'fremd', 'Warnung nur bei einem Fehler');
  }
});

test('plan: erinnert an einen Pull Request aus der Vorwoche, höchstens einmal je Woche', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  assert.equal(s.plan(befund('aaaaaaaaaaaaaaaa')).status, 0);
  assert.equal(s.meta(1).comments.length, 0, 'am selben Tag keine Erinnerung');
  s.age(1, 6.8); // Montagslauf, der einige Stunden früher startet als in der Vorwoche
  const r = s.plan(befund('aaaaaaaaaaaaaaaa'));
  assert.equal(decided(r), 'false');
  assert.equal(s.meta(1).comments.length, 1);
  assert.match(s.meta(1).comments[0].body, /^<!-- sr-fassungen-erinnerung -->\n@fachperson Dieser Pull Request ist seit dem \d+\. \S+ \d{4} offen\. .*wenn du ihn zusammenführst/);
  s.plan(befund('aaaaaaaaaaaaaaaa'));
  assert.equal(s.meta(1).comments.length, 1, 'zweiter Lauf in derselben Woche');
  s.age(1, 14, 7);
  s.plan(befund('aaaaaaaaaaaaaaaa'), { PROBELAUF: 'true' });
  assert.equal(s.meta(1).comments.length, 1, 'Probelauf erinnert nicht');
  s.plan(befund('aaaaaaaaaaaaaaaa'));
  assert.equal(s.meta(1).comments.length, 2, 'nächste Woche');
});

test('publish: erinnert an einen Entwurf aus der Vorwoche mit dem Vorgehen bei einem Entwurf', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), failedTests);
  assert.equal(s.meta(1).comments.length, 0);
  s.age(1, 7); s.fresh(); s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), failedTests);
  assert.equal(s.meta(1).comments.length, 1);
  assert.match(s.meta(1).comments[0].body, /@fachperson Der Einbau neuer Fassungen ist blockiert\..*immer noch ein Entwurf/);
});

// ------------------------------------------------------------------ Änderungen von Hand auf dem Einbau-Zweig

test('Änderung von Hand: plan baut nicht, publish überschreibt nicht; Lauf rot, Kommentar mit dem Vorgehen', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  const tip = s.byHand();
  const same = s.plan(befund('aaaaaaaaaaaaaaaa'));
  assert.deepEqual([same.status, decided(same)], [0, 'false'], 'gleicher Befund: nichts zu melden');
  assert.equal(s.meta(1).comments.length, 0);
  const r = s.plan(befund('bbbbbbbbbbbbbbbb'));
  assert.deepEqual([r.status, decided(r)], [1, 'false']);
  assert.match(r.stderr, /liegt eine Änderung von Hand/);
  assert.match(s.meta(1).comments[0].body, /^<!-- sr-fassungen-geschuetzt -->\n@fachperson Auf dem Zweig `fassungen\/einbau` liegt eine Änderung von Hand .*\n\n1\. Prüfe diesen Pull Request und führe ihn zusammen/);
  // jemand ändert den Zweig, während der Einbau läuft: publish prüft erneut
  s.fresh(); s.change('1.3.1');
  const p = s.publish(einbau('bbbbbbbbbbbbbbbb'), passed);
  assert.equal(p.status, 1);
  assert.equal(s.remoteGit(['rev-parse', 'fassungen/einbau']), tip, 'Zweig unverändert');
  assert.match(s.prs()[0].body, /fingerabdruck: aaaaaaaaaaaaaaaa/, 'Pull Request unverändert');
  assert.equal(s.meta(1).comments.length, 1, 'kein zweiter Kommentar in derselben Woche');
});

test('Änderung von Hand ohne offenen Pull Request: Kommentar im Issue, Zweig bleibt', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  const tip = s.byHand();
  s.setPr(1, 'state', 'closed');
  const r = s.plan(befund('bbbbbbbbbbbbbbbb'));
  assert.equal(r.status, 1);
  assert.match(s.meta(7).comments[0].body, /kein offener Pull Request.*lösche den Zweig/);
  assert.equal(s.remoteGit(['rev-parse', 'fassungen/einbau']), tip);
});

test('Keine Handarbeit: nach Squash zusammengeführt, Merge von main ohne eigene Änderung; mit eigener Änderung schon', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  const tip = s.byHand();
  // «Squash and merge»: main enthält den Inhalt, nicht die Commits; der Zweig bleibt stehen
  s.setPr(1, 'state', 'merged'); s.setPr(1, 'oid', tip);
  const merged = s.plan(befund('bbbbbbbbbbbbbbbb'));
  assert.deepEqual([merged.status, decided(merged)], [0, 'true'], merged.stderr);

  // «Update branch»: Merge von main in den Einbau-Zweig durch eine Person
  const t = sandbox();
  t.change('1.3.1');
  t.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  t.fresh(); writeFileSync(join(t.work, 'README.md'), 'neu auf main\n'); t.git(['add', 'README.md']); t.git(['commit', '--quiet', '-m', 'main geht weiter']); t.git(['push', '--quiet', 'origin', 'main']);
  const clone = mkdtempSync(join(t.dir, 'merge-'));
  t.git(['clone', '--quiet', '-b', 'fassungen/einbau', t.remote, clone], t.dir);
  t.git(['merge', '--quiet', '--no-edit', 'origin/main'], clone); t.git(['push', '--quiet', 'origin', 'HEAD'], clone);
  assert.deepEqual([t.plan(befund('bbbbbbbbbbbbbbbb')).status], [0], 'reiner Merge zählt nicht');
  writeFileSync(join(clone, 'CHANGELOG.md'), 'im Merge geändert\n');
  t.git(['commit', '--quiet', '-a', '--amend', '--no-edit'], clone); t.git(['push', '--quiet', '--force', 'origin', 'HEAD'], clone);
  assert.equal(t.plan(befund('bbbbbbbbbbbbbbbb')).status, 1, 'Merge mit eigener Änderung zählt');
});

test('Schutz auch im flachen Klon von GitHub Actions, wenn main seit dem Einbau weiter ist', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  s.fresh();
  for (const n of [1, 2, 3]) { writeFileSync(join(s.work, 'README.md'), `Stand ${n}\n`); s.git(['add', 'README.md']); s.git(['commit', '--quiet', '-m', `main ${n}`]); }
  s.git(['push', '--quiet', 'origin', 'main']);
  const flat = join(s.dir, 'flach');
  s.git(['clone', '--quiet', '--depth', '1', 'file://' + s.remote, flat], s.dir);
  const run = () => s.plan(befund('bbbbbbbbbbbbbbbb'), {}, flat);
  const ok = run();
  assert.deepEqual([ok.status, decided(ok)], [0, 'true'], 'Commits von main gelten nicht als Handarbeit: ' + ok.stderr);
  s.byHand();
  assert.equal(run().status, 1);
});

test('publish: ändert jemand den Zweig zwischen Prüfung und Push, bleibt sein Stand', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  const own = s.remoteGit(['rev-parse', 'fassungen/einbau']);
  const other = s.byHand();
  s.remoteGit(['update-ref', 'refs/heads/fassungen/einbau', own]);
  // Der Hook läuft nach der Prüfung des Zweigs und vor dem Push
  writeFileSync(join(s.work, '.git/hooks/post-commit'), `#!/bin/sh\ngit --git-dir='${s.remote}' update-ref refs/heads/fassungen/einbau ${other}\n`, { mode: 0o755 });
  s.fresh(); s.change('1.3.1');
  const r = s.publish(einbau('bbbbbbbbbbbbbbbb'), passed);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /hat sich während des Einbaus geändert und bleibt, wie er ist/);
  assert.equal(s.remoteGit(['rev-parse', 'fassungen/einbau']), other);
});

test('publish: weist GitHub das Überschreiben zurück, entsteht der Zweig neu', () => {
  const s = sandbox();
  s.change('1.3.1');
  s.publish(einbau('aaaaaaaaaaaaaaaa'), passed);
  // Regel des Repositorys gegen das Überschreiben; das Löschen ist erlaubt
  s.remoteGit(['config', 'receive.denyNonFastForwards', 'true']);
  s.fresh(); s.git(['commit', '--quiet', '--allow-empty', '-m', 'main']); s.git(['push', '--quiet', 'origin', 'main']); s.change('1.3.1');
  const r = s.publish(einbau('bbbbbbbbbbbbbbbb'), passed);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Zweiter Versuch mit neu angelegtem Zweig/);
  assert.equal(s.remoteGit(['rev-list', '--count', 'main..fassungen/einbau']), '1');
});
