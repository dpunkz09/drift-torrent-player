import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import nextEnv from '@next/env'
import { readPort } from '../lib/port.mjs'

// The Next CLI needs the port before it loads the application environment.
// Let Next load all other variables itself, including the correct mode files.
const [command, ...args] = process.argv.slice(2)
if (!['dev', 'start'].includes(command)) throw new Error('Expected dev or start.')
const env = { ...process.env }
nextEnv.loadEnvConfig(process.cwd(), command === 'dev')
if (process.env.PORT?.trim()) env.PORT = String(readPort(process.env.PORT))
else delete env.PORT

const cli = createRequire(import.meta.url).resolve('next/dist/bin/next')
const child = spawn(process.execPath, [cli, command, '--hostname', '127.0.0.1', ...args], {
  stdio: 'inherit',
  env,
})
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0)
})
