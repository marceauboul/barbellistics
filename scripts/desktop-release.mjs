// Prepare a draft download release only. Publishing it is a separate action.
import { readFile, readdir, writeFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import semver from 'semver';
export const repository='marceauboul/barbellistics';
export function validateVersion(version) {
  if(typeof version!=='string' || version.length>64 || semver.valid(version)!==version || semver.prerelease(version)) throw new Error('Desktop releases require a stable version such as 0.2.0.');
  return version;
}
export function expectedAssets(version) {
  validateVersion(version);
  return ['mac-arm64.dmg','mac-x64.dmg','mac-arm64.zip','mac-x64.zip','win-x64.exe'].map(suffix=>`Barbellistics-Local-${version}-${suffix}`);
}
export function assertUnusedTag(version,cwd=process.cwd()) {
  validateVersion(version);
  try {
    execFileSync('git',['show-ref','--verify','--quiet',`refs/tags/v${version}`],{cwd,stdio:'ignore'});
    throw new Error('That version tag already exists. Increment the app version for a new release.');
  } catch(error) {if(error.status!==1)throw error;}
}
export async function checksums(folder,version) {
  const expected=expectedAssets(version),actual=(await readdir(folder)).filter(name=>name!=='SHA256SUMS');
  if(actual.length!==expected.length || actual.some(name=>!expected.includes(name))) throw new Error('The release must contain exactly the Mac arm64/x64 DMG and ZIP files plus the Windows x64 installer.');
  const lines=[];
  for(const name of expected.sort()) {
    const path=join(folder,name),info=await stat(path);
    if(!info.isFile() || info.size<1024) throw new Error('A release installer is missing or empty.');
    const hash=createHash('sha256');for await(const chunk of createReadStream(path))hash.update(chunk);
    lines.push(`${hash.digest('hex')}  ${name}`);
  }
  await writeFile(join(folder,'SHA256SUMS'),lines.join('\n')+'\n');
  return expected;
}
async function main() {
  const root=fileURLToPath(new URL('../',import.meta.url));
  const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8')),version=validateVersion(pkg.version);
  if(process.argv[2]==='validate') {console.log(version);return;}
  if(process.argv[2]!=='draft') throw new Error('Choose validate or draft.');
  if(process.env.GITHUB_REPOSITORY!==repository || !/^[a-f0-9]{40}$/.test(process.env.RELEASE_COMMIT || '')) throw new Error('Official drafts require this repository and an exact source commit.');
  if(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()!==process.env.RELEASE_COMMIT) throw new Error('The checkout does not match the release source commit.');
  assertUnusedTag(version);
  const folder=resolve(process.argv[3] || join(root,'dist-desktop'));
  const assets=await checksums(folder,version);
  const notes=join(folder,'release-notes.md');
  await writeFile(notes,`Barbellistics ${version}\n\nFree desktop downloads for Mac and Windows. These builds are not Apple-notarized or publisher-signed; your operating system may show an installation warning. No developer membership is needed to use the app.\n\nMac: choose arm64 for Apple silicon or x64 for Intel, open the DMG and drag Barbellistics Local into Applications. To update, quit the app first and replace the existing application. Windows: run the x64 installer using the existing location. Your workout library is stored separately and is retained.\n\nThe Updates screen can notify you about releases and opens the matching official download after saving a backup. Installation remains manual. Saved connection keys stay on your computer and are excluded from portable backups.\n\nSource: ${process.env.RELEASE_COMMIT}\n\nSHA256SUMS contains checksums for the five installer/archive assets.\n`);
  execFileSync('gh',['release','create',`v${version}`,...assets.map(name=>join(folder,name)),join(folder,'SHA256SUMS'),'--repo',repository,'--target',process.env.RELEASE_COMMIT,'--draft','--title',`Barbellistics ${version}`,'--notes-file',notes,'--generate-notes'],{stdio:'inherit'});
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(error=>{console.error(error.message);process.exitCode=1;});
