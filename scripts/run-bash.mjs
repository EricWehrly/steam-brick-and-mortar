// Runs a repo shell script: node run-bash.mjs <script> [args...]
// On Windows a bare `bash` from cmd or PowerShell is WSL's, which has none of the build tools, so
// this uses the one Git ships.
import { execFileSync, spawnSync } from 'node:child_process'
import { join } from 'node:path'

function findBash() {
    if (process.platform !== 'win32') return 'bash'
    // git --exec-path is <git>/mingw64/libexec/git-core
    const execPath = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim()
    return join(execPath, '..', '..', '..', 'bin', 'bash.exe')
}

const { status, error } = spawnSync(findBash(), process.argv.slice(2), { stdio: 'inherit' })
if (error) console.error(`run-bash: ${error.message}`)
process.exit(status ?? 1)
