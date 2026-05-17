#!/usr/bin/env node
/**
 * Yggdrasil launcher
 * Starts ollama, betty-server, and the frontend — then opens an interactive chat REPL.
 * Usage: node launch.mjs [--verbose]
 */

import { spawn }          from 'child_process'
import { createInterface } from 'readline'
import { fileURLToPath }  from 'url'
import { dirname, join }  from 'path'

const ROOT       = dirname(fileURLToPath(import.meta.url))
const OLLAMA_URL = 'http://localhost:11434'
const SERVER_URL = 'http://localhost:3131'
const FRONT_URL  = 'http://localhost:6050'
const VERBOSE    = process.argv.includes('--verbose')

// ── ANSI ─────────────────────────────────────────────────────────────────────
const R      = '\x1b[0m'
const dim    = s => `\x1b[2m${s}${R}`
const bold   = s => `\x1b[1m${s}${R}`
const green  = s => `\x1b[32m${s}${R}`
const red    = s => `\x1b[31m${s}${R}`
const cyan   = s => `\x1b[36m${s}${R}`
const yellow = s => `\x1b[33m${s}${R}`
const gray   = s => `\x1b[90m${s}${R}`

// ── Spinner ───────────────────────────────────────────────────────────────────
const FRAMES = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏']

function spinner(label) {
  let f = 0
  process.stdout.write(`\r  ${gray(FRAMES[0])} ${dim(label)}   `)
  const id = setInterval(() => {
    process.stdout.write(`\r  ${gray(FRAMES[f++ % FRAMES.length])} ${dim(label)}   `)
  }, 80)
  return {
    ok  (msg) { clearInterval(id); process.stdout.write(`\r  ${green('✓')} ${msg}\n`) },
    fail(msg) { clearInterval(id); process.stdout.write(`\r  ${red('✗')} ${msg}\n`) },
  }
}

// ── Network helpers ───────────────────────────────────────────────────────────
async function reachable(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1200) })
    return r.status < 500
  } catch { return false }
}

async function waitUntil(url, ms = 30_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await reachable(url)) return true
    await sleep(400)
  }
  return false
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

// ── Child process management ──────────────────────────────────────────────────
const children = []

function launch(cmd, args, cwd, tag) {
  const io = VERBOSE ? 'inherit' : 'ignore'
  const proc = spawn(cmd, args, { cwd, stdio: io, env: { ...process.env } })
  proc.on('exit', code => {
    if (code && code !== 0 && code !== null)
      process.stderr.write(red(`[${tag}] exited ${code}\n`))
  })
  children.push(proc)
  return proc
}

function killAll() {
  for (const p of children) { try { p.kill('SIGTERM') } catch {} }
}

// ── Service startup ───────────────────────────────────────────────────────────
async function ensureOllama() {
  if (await reachable(`${OLLAMA_URL}/api/tags`)) {
    process.stdout.write(`  ${green('✓')} ollama        ${dim('already running')}\n`)
    return true
  }
  launch('ollama', ['serve'], ROOT, 'ollama')
  const sp = spinner('ollama — starting...')
  const ok = await waitUntil(`${OLLAMA_URL}/api/tags`, 20_000)
  ok ? sp.ok(`ollama        ${dim('running')}`) : sp.fail('ollama        failed to start')
  return ok
}

async function ensureServer() {
  if (await reachable(`${SERVER_URL}/modes`)) {
    process.stdout.write(`  ${green('✓')} betty-server  ${dim('already running :3131')}\n`)
    return true
  }
  launch('node', ['server.js'], join(ROOT, 'betty-server'), 'server')
  const sp = spinner('betty-server — starting...')
  const ok = await waitUntil(`${SERVER_URL}/modes`, 12_000)
  ok ? sp.ok(`betty-server  ${dim(':3131')}`) : sp.fail('betty-server  failed to start')
  return ok
}

async function ensureFrontend() {
  if (await reachable(FRONT_URL)) {
    process.stdout.write(`  ${green('✓')} frontend      ${dim('already running :6050')}\n`)
    return true
  }
  launch('pnpm', ['run', 'dev'], join(ROOT, 'frontend'), 'vite')
  const sp = spinner('frontend — building...')
  const ok = await waitUntil(FRONT_URL, 40_000)
  ok ? sp.ok(`frontend      ${dim(':6050')}`) : sp.fail('frontend      failed to start')
  return ok
}

// ── Chat ──────────────────────────────────────────────────────────────────────
async function chatRequest(messages, mode) {
  const res = await fetch(`${SERVER_URL}/chat`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ messages, mode }),
  })
  const json = await res.json()
  if (json.error) throw new Error(json.error)
  return json.reply
}

// ── REPL ──────────────────────────────────────────────────────────────────────
async function repl(modes) {
  let mode = modes.includes('relax') ? 'relax' : (modes[0] ?? 'relax')
  const messages = []

  process.stdout.write(
    `\n  ${dim('mode:')} ${cyan(mode)}` +
    `  ${dim('·')}  ${dim('/mode <name>  /clear  /status  /quit')}\n\n`
  )

  const rl = createInterface({
    input:    process.stdin,
    output:   process.stdout,
    terminal: true,
  })

  const prompt = () => process.stdout.write(`  ${dim('you')} ${bold('❯')} `)

  prompt()

  for await (const raw of rl) {
    const line = raw.trim()

    if (!line) { prompt(); continue }

    // ── commands ──────────────────────────────────────────────────────────────
    if (line.startsWith('/')) {
      const [cmd, ...rest] = line.slice(1).split(/\s+/)

      if (cmd === 'quit' || cmd === 'exit') break

      if (cmd === 'clear') {
        messages.length = 0
        process.stdout.write(gray('  history cleared\n'))
        prompt(); continue
      }

      if (cmd === 'mode') {
        const m = rest[0]
        if (m && modes.includes(m)) {
          mode = m
          process.stdout.write(`  ${dim('mode →')} ${cyan(mode)}\n`)
        } else {
          process.stdout.write(`  ${dim('available:')} ${modes.map(cyan).join('  ')}\n`)
        }
        prompt(); continue
      }

      if (cmd === 'status') {
        const [ol, sv, ft] = await Promise.all([
          reachable(`${OLLAMA_URL}/api/tags`),
          reachable(`${SERVER_URL}/modes`),
          reachable(FRONT_URL),
        ])
        process.stdout.write(
          `\n  ollama ${ol ? green('✓') : red('✗')}` +
          `  ·  server ${sv ? green('✓') : red('✗')}` +
          `  ·  frontend ${ft ? green('✓') : red('✗')}\n\n`
        )
        prompt(); continue
      }

      process.stdout.write(`  ${dim('unknown:')} ${line}  ${dim('(try /quit /mode /clear /status)')}\n`)
      prompt(); continue
    }

    // ── chat ──────────────────────────────────────────────────────────────────
    messages.push({ role: 'user', content: line })

    let f = 0
    const spin = setInterval(
      () => process.stdout.write(`\r  ${gray(FRAMES[f++ % FRAMES.length])}`),
      80,
    )

    try {
      const reply = await chatRequest(messages, mode)
      clearInterval(spin)
      process.stdout.write('\r')
      messages.push({ role: 'assistant', content: reply })
      process.stdout.write(`\n  ${dim('betty')} ${bold('❯')} ${reply}\n\n`)
    } catch (e) {
      clearInterval(spin)
      process.stdout.write('\r')
      process.stdout.write(`  ${red('error:')} ${e.message}\n`)
      messages.pop()
    }

    prompt()
  }

  rl.close()
}

// ── Entry ─────────────────────────────────────────────────────────────────────
process.on('SIGINT',  () => { process.stdout.write('\n'); killAll(); process.exit(0) })
process.on('SIGTERM', () => { killAll(); process.exit(0) })

async function main() {
  console.clear()
  process.stdout.write(`\n  ${bold('yggdrasil')}  ${dim('local AI assistant')}\n\n`)

  const ollamaOk = await ensureOllama()
  if (!ollamaOk) { killAll(); process.exit(1) }

  const serverOk = await ensureServer()
  if (!serverOk) { killAll(); process.exit(1) }

  await ensureFrontend()   // non-fatal if frontend fails

  const modesRes = await fetch(`${SERVER_URL}/modes`).catch(() => null)
  const modes    = modesRes?.ok ? await modesRes.json() : ['relax', 'driver']

  await repl(modes)

  killAll()
  process.stdout.write(dim('\n  bye\n\n'))
  process.exit(0)
}

main().catch(e => { console.error(e); killAll(); process.exit(1) })
