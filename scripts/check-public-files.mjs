// Run before publishing code. Never print a matching credential or private path.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const files = execFileSync('git', ['ls-files', '-z'], { encoding:'utf8' }).split('\0').filter(Boolean);
const findings = [];
for (const file of files) {
  const syntheticFixture = /^tests\/(?:[^/]+\/)*fixtures\//.test(file);
  const privateName = /(?:^|\/)\.DS_Store$|(?:^|\/)\.env(?:\.|$)|\.(?:pem|key|p8|p12|pfx|jks|keystore|enc|sqlite|sqlite3|db|har|log|fit|tcx|gpx)(?:-|$)|(?:^|\/)credentials\//i.test(file);
  const privateExport = /(?:^|\/)(?:barbellistics-backup-|liftosaur-|hevy-|strava-|strong-).*\.(?:json|csv)$/i.test(file);
  if ((privateName && !file.endsWith('/.env.example') && file !== '.env.example') || (privateExport && !syntheticFixture)) {
    findings.push(`${file}: private local file type`);
  }
  if (/^graphify-out\/(?:cache\/|\.graphify_|manifest\.json$|chunks\.json$|cost\.json$)/.test(file)) {
    findings.push(`${file}: generated machine metadata`);
  }
  let bytes;
  try { bytes = readFileSync(file); } catch { findings.push(`${file}: could not inspect tracked file`); continue; }
  if (bytes.includes(0)) continue; // Images need a separate metadata/visual review.
  const text = bytes.toString('utf8');
  if (/\/(?:Users|home)\/[a-zA-Z0-9._-]+\//.test(text)) findings.push(`${file}: private home-directory path`);
}
if (findings.length) {
  console.error('Public-file checks failed:\n' + findings.map(line => `- ${line}`).join('\n'));
  process.exitCode = 1;
} else console.log(`Public-file checks passed for ${files.length} tracked files. Run Gitleaks separately for credential detection.`);
