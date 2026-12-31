// Ship the Indonesian user guide in the archive. Keep the GitHub landing page separate.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const out = join(root, 'dist')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const filename = pkg.name + '-' + pkg.version + '.tgz'
const tag = process.argv[2]
if (tag && tag !== 'v' + pkg.version) throw new Error('Tag and package version disagree')
mkdirSync(out, { recursive: true })
const stage = mkdtempSync(join(tmpdir(), 'dsh-9router-'))
try {
  for (const entry of ['package.json', 'cordis.patch.yml', 'lib', 'locale', 'icon.svg', 'LICENSE']) {
    cpSync(join(root, entry), join(stage, entry), { recursive: true })
  }
  cpSync(join(root, 'docs', 'README.id.md'), join(stage, 'README.md'))
  const args = ['pack', '--ignore-scripts', '--offline', '--silent']
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/d', '/s', '/c', 'npm.cmd ' + args.join(' ')], { cwd: stage })
  } else {
    execFileSync('npm', args, { cwd: stage })
  }
  const tarball = readFileSync(join(stage, filename))
  const sum = createHash('sha256').update(tarball).digest('hex')
  writeFileSync(join(out, filename), tarball)
  writeFileSync(join(out, 'SHA256SUMS'), sum + '  ' + filename + '\n')
  console.log(sum, filename)
} finally {
  rmSync(stage, { recursive: true, force: true })
}
