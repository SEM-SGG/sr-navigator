// Rohdaten von Fedlex für die Kerntests.
// - test/fixtures/fedlex/  Testdaten im Repository: alle Fassungen der EESV und die italienische Fassung des AsylG vom
//                          1. Januar 2021, unverändert von Fedlex und eingefroren (test/fixtures/make-fedlex.mjs).
//                          Damit laufen die Tests überall, auch im Workflow «CI».
// - raw/                   alle eingebetteten Erlasse am neuesten Stand (rund 110 MB, nicht im Repository). Liegt der
//                          Ordner vor, laufen die Tests zur EESV auch damit (Workflow «Fassungen»).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RAW } from '../../scripts/lib/rawfetch.mjs';

export const FIXTURES = fileURLToPath(new URL('../fixtures/fedlex', import.meta.url));
export const RAW_OK = existsSync(join(RAW, 'cc-2021-734', 'fedlex'));
export const RAW_SKIP = 'Ordner raw/ fehlt';
/** Datenquellen für die Tests zur EESV: { name, root } */
export const SOURCES = [{ name: 'Testdaten', root: FIXTURES }, ...(RAW_OK ? [{ name: 'raw/', root: RAW }] : [])];
/** Volltext aus den Testdaten, zum Beispiel rohtext('cc-2021-734', '20261001_de') */
export const rohtext = (id, name) => readFileSync(join(FIXTURES, id, name + '.xml'), 'utf8');
