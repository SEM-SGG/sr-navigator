// Menü «Kopieren»: Zitat, Wortlaut mit Quelle und Link einer Bestimmung oder einer ganzen Einheit.
import { html } from 'htm/preact';
import { Menu } from './common.js';
import { toast } from '../app.js';
import { DEFAULTS, toHash } from '../state.js';
import { cite } from '../lib/cite.js';
import { provisionText, writeClipboard } from '../lib/copy.js';
import { releaseInfo, shareBase } from '../lib/release.js';
import { t, uiLang } from '../lib/i18n.js';

export function CopyMenu({ data, unitId, k, lang, stageId, small }) {
  const key = k && k !== '*' ? k : null;
  const citation = cite(data.unitMeta(unitId, uiLang()), key, uiLang(), data.abbr(uiLang()));
  const put = async (value, done) => {
    const ok = await writeClipboard(value);
    toast(ok ? done : t('copy.failed'), ok ? 'success' : 'error', ok ? 5000 : 8000);
  };
  const link = () => {
    const base = shareBase(releaseInfo(window.__srMeta, location.href), location.href);
    // Die Fassung steht immer im Link: Er zeigt später denselben Wortlaut, auch wenn inzwischen eine neue Fassung gilt.
    const url = base + toHash({ ...DEFAULTS, view: 'lesen', w: data.id, u: unitId, k: k || null, s: stageId, l: lang });
    put(url, t('copy.doneLink', { cite: citation, stage: data.stageLabel(stageId) }) + (data.source === 'local' ? ' ' + t('copy.linkLocal') : ''));
  };
  const text = provisionText(data, unitId, key, lang, stageId);
  return html`<${Menu} label=${t('copy.menu')} icon="copy" align="right" variant="quiet" className="copy-menu" small=${small} items=${[
    { label: t('copy.cite'), onClick: () => put(citation, t('copy.doneCite', { cite: citation })) },
    { label: t('copy.text'), hint: text ? null : t('copy.noText'), disabled: !text, onClick: () => put(text, t('copy.doneText', { cite: citation })) },
    { label: t('copy.link'), onClick: link },
  ]} />`;
}
