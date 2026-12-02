import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';

// The catalogue compiler independently checks the Java sides and the analysis table.
const reference=process.argv[2];
const source=process.argv[3];
if (!reference||!source) throw new Error('Pass the SnD Analysis and SnD Reference directories.');
const result=spawnSync(process.platform==='win32'?'py':'python3',
  [resolve(import.meta.dirname,'enemy_catalogue.py'),reference,source,'--check'],{stdio:'inherit'});
if (result.error) throw result.error;
process.exitCode=result.status??1;
