import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pkg from '../package.json' with { type: 'json' }

const name = `${pkg.name}-${pkg.version}`
const tarball = `${name}.tgz`, binary = `${name}-windows-amd64.exe`, zip = `${name}.zip`
const run = (cmd, args, options) => execFileSync(cmd, args, { stdio: 'inherit', timeout: 180000, ...options })
run(process.execPath, [process.env.npm_execpath, 'test'])
run(process.execPath, ['scripts/pack.mjs', ...process.argv.slice(2)])

const temp = mkdtempSync(join(tmpdir(), 'r9-build-'))
const project = join(temp, name)
const sums = 'dist/SHA256SUMS'
function checksum(file) {
  const hash = createHash('sha256').update(readFileSync(join('dist', file))).digest('hex')
  appendFileSync(sums, `${hash}  ${file}\n`)
}

try {
  copyFileSync(join('dist', tarball), join(temp, 'package.tgz'))
  copyFileSync('installer/main.go', join(temp, 'main.go'))
  run('go', ['build', '-trimpath', '-buildvcs=false', '-ldflags', `-s -w -X main.version=${pkg.version}`, '-o', binary, 'main.go'], {
    cwd: temp, env: { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0' },
  })
  copyFileSync(join(temp, binary), join('dist', binary))
  checksum(binary)
  mkdirSync(join(project, 'dist'), { recursive: true })
  for (const file of ['.gitattributes', '.gitignore', '.github', 'CHANGELOG.md', 'LICENSE', 'README.md', 'docs',
    'package.json', 'cordis.patch.yml', 'icon.svg', 'locale', 'lib', 'installer', 'scripts', 'test',
    `dist/${tarball}`, `dist/${binary}`, sums]) {
    cpSync(file, join(project, file), { recursive: true })
  }
  if (process.platform === 'win32') run('tar', ['-acf', zip, name], { cwd: temp })
  else run('zip', ['-qr', zip, name], { cwd: temp })
  copyFileSync(join(temp, zip), join('dist', zip))
  checksum(zip)
  console.log(readFileSync(sums, 'utf8'))
} finally {
  rmSync(temp, { recursive: true, force: true })
}
