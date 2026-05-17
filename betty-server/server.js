import express from 'express';
import cors from 'cors';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { intentRouter } from './intents/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BETTY_DIR  = path.join(__dirname, 'betty');
const MODES_DIR  = path.join(BETTY_DIR, 'modes');
const OLLAMA_BASE = 'http://localhost:11434';
const OLLAMA_URL  = `${OLLAMA_BASE}/api/chat`;
const PORT = 3131;

const app = express();
app.use(cors());
app.use(express.json());

async function buildSystemPrompt(mode) {
  const base     = await fs.readFile(path.join(BETTY_DIR, 'base.md'), 'utf8');
  const modePath = path.join(MODES_DIR, `${mode}.md`);
  const modeCtx  = await fs.readFile(modePath, 'utf8').catch(() => '');
  return `${base.trim()}\n\n${modeCtx.trim()}`.trim();
}

app.get('/modes', async (req, res) => {
  const files = await fs.readdir(MODES_DIR);
  const modes = files.filter(f => f.endsWith('.md')).map(f => f.replace('.md', ''));
  res.json(modes);
});

app.get('/api/context', async (req, res) => {
  const mode = String(req.query.mode ?? 'relax').replace(/[^a-z0-9_-]/gi, '');
  const [base, modeContent] = await Promise.all([
    fs.readFile(path.join(BETTY_DIR, 'base.md'), 'utf8').catch(() => ''),
    fs.readFile(path.join(MODES_DIR, `${mode}.md`), 'utf8').catch(() => ''),
  ]);
  res.json({ base, mode: { name: mode, content: modeContent } });
});

app.get('/api/models', async (req, res) => {
  try {
    const r = await fetch(`${OLLAMA_BASE}/api/tags`);
    const data = await r.json();
    res.json((data.models ?? []).map(m => m.name));
  } catch {
    res.json([]);
  }
});

app.post('/chat', async (req, res) => {
  const { messages, mode = 'relax', model = 'qwen2:0.5b', fileContext, pastedAttachments = [] } = req.body;
  if (!messages?.length) return res.status(400).json({ error: 'messages required' });

  const lastUserMsg = [...messages].reverse().find(m => m.role === 'user')?.content ?? '';
  const pasteCount = Array.isArray(pastedAttachments) ? pastedAttachments.length : 0;
  console.log(`[chat] mode=${mode} model=${model} pastes=${pasteCount} msg="${lastUserMsg}"`);

  try {
    const quick = await intentRouter(lastUserMsg);
    if (quick !== null) {
      console.log(`[quick] → "${quick}"`);
      return res.json({ reply: quick, quick: true });
    }

    console.log(`[ollama] sending to ${model}...`);

    let systemPrompt = await buildSystemPrompt(mode);
    if (fileContext?.path && fileContext?.content) {
      systemPrompt +=
        `\n\n---\nThe user has the following file open: "${fileContext.path}"\n\`\`\`\n${fileContext.content}\n\`\`\`` +
        `\n\nIf the user asks you to modify or add to this file, return the **complete updated file content** wrapped in XML tags:\n<file-update>\n...full updated content...\n</file-update>\nThen briefly explain the change on a new line after the closing tag.`;
    }
    if (Array.isArray(pastedAttachments) && pastedAttachments.length > 0) {
      const attachmentContext = pastedAttachments
        .filter(item => item && typeof item.content === 'string' && item.content.trim())
        .map((item, idx) => {
          const safeName = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `Paste #${idx + 1}`;
          return `### ${safeName}\n\`\`\`\n${item.content}\n\`\`\``;
        })
        .join('\n\n');
      if (attachmentContext) {
        systemPrompt +=
          `\n\n---\nThe user attached pasted text snippets for this request. Use them as additional context when answering.` +
          `\n\n${attachmentContext}`;
      }
    }
    const response = await fetch(OLLAMA_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      console.error(`[ollama] error: ${err}`);
      return res.status(502).json({ error: `Ollama error: ${err}` });
    }

    const data = await response.json();
    console.log(`[ollama] reply="${data.message.content.slice(0, 80)}..."`);
    res.json({ reply: data.message.content });
  } catch (err) {
    console.error(`[chat] error:`, err);
    res.status(500).json({ error: err.message ?? 'internal error' });
  }
});

app.patch('/mode/:name/context', async (req, res) => {
  const { name } = req.params;
  const { content } = req.body;
  if (!content) return res.status(400).json({ error: 'content required' });
  await fs.appendFile(path.join(MODES_DIR, `${name}.md`), `\n${content}`);
  res.json({ ok: true });
});

// ── Notes File API ────────────────────────────────────────────────────────────

const FILES_DIR = process.env.YGGDRASIL_FILES_DIR ?? path.join(__dirname, '../data/notes');

function safeFilePath(name) {
  const safe = path.basename(name);
  if (!safe.endsWith('.md')) throw Object.assign(new Error('invalid file type'), { status: 400 });
  return path.join(FILES_DIR, safe);
}

function parseFrontmatter(content) {
  const m = content.match(/^---\n([\s\S]*?)\n---/);
  if (m) {
    const titleM = m[1].match(/title:\s*["']?(.+?)["']?\s*$/m);
    const emojiM = m[1].match(/emoji:\s*["']?(.+?)["']?\s*$/m);
    return { title: titleM?.[1] ?? null, emoji: emojiM?.[1] ?? null };
  }
  const first = content.split('\n')[0].replace(/^#+\s*/, '').trim();
  return { title: first || null, emoji: null };
}

app.get('/api/files', async (req, res) => {
  await fs.mkdir(FILES_DIR, { recursive: true });
  const files = (await fs.readdir(FILES_DIR)).filter(f => f.endsWith('.md'));
  const list = await Promise.all(files.map(async f => {
    const content = await fs.readFile(path.join(FILES_DIR, f), 'utf8');
    const { title, emoji } = parseFrontmatter(content);
    return { filename: f, title: title || f.replace('.md', ''), emoji: emoji || '🗒️' };
  }));
  res.json(list);
});

app.get('/api/files/:name', async (req, res) => {
  try {
    const content = await fs.readFile(safeFilePath(req.params.name), 'utf8');
    res.type('text/plain').send(content);
  } catch (e) { res.status(e.status ?? 404).json({ error: 'not found' }); }
});

app.put('/api/files/:name', async (req, res) => {
  try {
    const { content } = req.body;
    await fs.mkdir(FILES_DIR, { recursive: true });
    await fs.writeFile(safeFilePath(req.params.name), content ?? '', 'utf8');
    res.json({ ok: true });
  } catch (e) { res.status(e.status ?? 500).json({ error: e.message }); }
});

app.post('/api/files', async (req, res) => {
  try {
    const { filename, content = '' } = req.body;
    if (!filename) return res.status(400).json({ error: 'filename required' });
    await fs.mkdir(FILES_DIR, { recursive: true });
    await fs.writeFile(safeFilePath(filename), content, 'utf8');
    res.json({ ok: true });
  } catch (e) { res.status(e.status ?? 500).json({ error: e.message }); }
});

app.delete('/api/files/:name', async (req, res) => {
  try {
    await fs.unlink(safeFilePath(req.params.name));
    res.json({ ok: true });
  } catch (e) { res.status(e.status ?? 404).json({ error: 'not found' }); }
});

// ── Drive API ─────────────────────────────────────────────────────────────────

const DRIVE_DIR = path.resolve(process.env.YGGDRASIL_DRIVE_DIR ?? path.join(__dirname, '../data/drive'));

const TEXT_EXTS = new Set([
  'txt', 'md', 'markdown', 'json', 'jsonc', 'yaml', 'yml', 'toml', 'ini', 'env',
  'js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'py', 'java', 'go', 'rs', 'rb', 'php',
  'css', 'scss', 'sass', 'less', 'html', 'xml', 'svg', 'csv', 'tsv', 'sql', 'sh',
  'zsh', 'bash', 'fish', 'rive', 'log', 'conf', 'cfg', 'gitignore', 'dockerfile'
]);

function resolveDrivePath(userPath = '') {
  const resolved = path.resolve(DRIVE_DIR, userPath);
  const sep = path.sep;
  if (resolved !== DRIVE_DIR && !resolved.startsWith(DRIVE_DIR + sep)) {
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  }
  return resolved;
}

function relDrivePath(absPath) {
  return path.relative(DRIVE_DIR, absPath).split(path.sep).join('/');
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

async function readPreview(filePath, maxBytes = 64 * 1024) {
  const fd = await fs.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(maxBytes);
    const { bytesRead } = await fd.read(buffer, 0, maxBytes, 0);
    return buffer.toString('utf8', 0, bytesRead);
  } finally {
    await fd.close();
  }
}

function inferFileKind(ext) {
  const images = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'ico', 'svg']);
  const audio = new Set(['mp3', 'wav', 'aac', 'm4a', 'ogg', 'flac']);
  const video = new Set(['mp4', 'mov', 'avi', 'mkv', 'webm']);
  const archives = new Set(['zip', 'tar', 'gz', 'bz2', 'rar', '7z']);
  if (images.has(ext)) return 'image';
  if (audio.has(ext)) return 'audio';
  if (video.has(ext)) return 'video';
  if (archives.has(ext)) return 'archive';
  if (TEXT_EXTS.has(ext) || !ext) return 'text';
  return 'binary';
}

function extractHeadings(sample) {
  const headings = [];
  const lines = sample.split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^#{1,6}\s+(.+)/);
    if (m) headings.push(m[1].trim());
    if (headings.length >= 8) break;
  }
  return headings;
}

function extractCodeSymbols(sample) {
  const symbols = [];
  const patterns = [
    /\b(?:function|def|class|interface|type)\s+([A-Za-z_][\w$]*)/g,
    /\bconst\s+([A-Za-z_][\w$]*)\s*=\s*\(/g,
    /\bexport\s+(?:async\s+)?function\s+([A-Za-z_][\w$]*)/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(sample)) !== null) {
      if (!symbols.includes(m[1])) symbols.push(m[1]);
      if (symbols.length >= 10) return symbols;
    }
  }
  return symbols;
}

function buildStructuredSummary(filePath, stat, ext, sample) {
  const kind = inferFileKind(ext);
  const lines = [];
  lines.push(`file: ${filePath}`);
  lines.push(`kind: ${kind}`);
  lines.push(`extension: ${ext || '(none)'}`);
  lines.push(`size: ${formatBytes(stat.size)}`);
  lines.push(`modified: ${stat.mtime.toISOString()}`);

  if (kind !== 'text') {
    lines.push('descriptor: binary/non-text asset; no content was parsed');
    return lines.join('\n');
  }

  const sampleLines = sample.split(/\r?\n/);
  const nonEmpty = sampleLines.filter(l => l.trim()).length;
  lines.push(`sampled_bytes: ${Buffer.byteLength(sample, 'utf8')}`);
  lines.push(`sampled_lines: ${sampleLines.length}`);
  lines.push(`sampled_non_empty_lines: ${nonEmpty}`);

  if (ext === 'json') {
    try {
      const parsed = JSON.parse(sample);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const keys = Object.keys(parsed).slice(0, 20);
        if (keys.length) lines.push(`top_level_keys: ${keys.join(', ')}`);
      }
    } catch {
      lines.push('json_note: sample is partial or non-parseable JSON');
    }
  }

  if (ext === 'csv' || ext === 'tsv') {
    const sep = ext === 'tsv' ? '\t' : ',';
    const header = sampleLines.find(l => l.trim());
    if (header) {
      const cols = header.split(sep).map(s => s.trim()).filter(Boolean);
      if (cols.length) lines.push(`columns: ${cols.slice(0, 20).join(', ')}`);
    }
  }

  const headings = extractHeadings(sample);
  if (headings.length) lines.push(`headings: ${headings.join(' | ')}`);

  const symbols = extractCodeSymbols(sample);
  if (symbols.length) lines.push(`symbols: ${symbols.join(', ')}`);

  // Keep this as metadata for LLM routing, not a semantic summary.
  lines.push('note: descriptor is metadata + structure from a file sample, not full content');
  return lines.join('\n');
}

// GET /api/drive — list directory
app.get('/api/drive', async (req, res) => {
  try {
    const target = resolveDrivePath(req.query.path ?? '');
    await fs.mkdir(target, { recursive: true });
    const entries = await fs.readdir(target);
    const list = await Promise.all(entries.map(async name => {
      const stat = await fs.stat(path.join(target, name));
      return {
        name,
        size: stat.size,
        modified: stat.mtime.toISOString(),
        ext: stat.isDirectory() ? '' : path.extname(name).toLowerCase().slice(1),
        isDir: stat.isDirectory(),
      };
    }));
    list.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    res.json(list);
  } catch (e) { res.status(e.status ?? 500).json({ error: e.message }); }
});

// GET /api/drive/download — stream file
app.get('/api/drive/download', async (req, res) => {
  try {
    const target = resolveDrivePath(req.query.path ?? '');
    const stat = await fs.stat(target);
    if (stat.isDirectory()) return res.status(400).json({ error: 'cannot download directory' });
    res.download(target);
  } catch (e) { res.status(e.status ?? 404).json({ error: e.message }); }
});

// POST /api/drive/upload — multipart file upload
app.post('/api/drive/upload', (req, res) => {
  let destDir;
  try {
    destDir = resolveDrivePath(req.query.path ?? '');
  } catch (e) {
    return res.status(403).json({ error: e.message });
  }

  const storage = multer.diskStorage({
    destination: async (_req, _file, cb) => {
      await fs.mkdir(destDir, { recursive: true }).catch(() => {});
      cb(null, destDir);
    },
    filename: (_req, file, cb) => cb(null, file.originalname),
  });
  const upload = multer({ storage }).array('files');

  upload(req, res, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true, files: (req.files ?? []).map(f => f.originalname) });
  });
});

// POST /api/drive/mkdir — create directory
app.post('/api/drive/mkdir', async (req, res) => {
  try {
    const target = resolveDrivePath(req.body.path ?? '');
    await fs.mkdir(target, { recursive: true });
    res.json({ ok: true });
  } catch (e) { res.status(e.status ?? 500).json({ error: e.message }); }
});

// DELETE /api/drive — delete file or directory
app.delete('/api/drive', async (req, res) => {
  try {
    const target = resolveDrivePath(req.body.path ?? '');
    if (target === DRIVE_DIR) return res.status(400).json({ error: 'cannot delete root' });
    await fs.rm(target, { recursive: true, force: true });
    res.json({ ok: true });
  } catch (e) { res.status(e.status ?? 500).json({ error: e.message }); }
});

// PATCH /api/drive/rename — rename or move within drive
app.patch('/api/drive/rename', async (req, res) => {
  try {
    const from = resolveDrivePath(req.body.from ?? '');
    const to   = resolveDrivePath(req.body.to ?? '');
    await fs.rename(from, to);
    res.json({ ok: true });
  } catch (e) { res.status(e.status ?? 500).json({ error: e.message }); }
});

// GET /api/drive/file — read file content as text
app.get('/api/drive/file', async (req, res) => {
  try {
    const target = resolveDrivePath(req.query.path ?? '');
    const stat = await fs.stat(target);
    if (stat.isDirectory()) return res.status(400).json({ error: 'is a directory' });
    const content = await fs.readFile(target, 'utf8');
    res.type('text/plain').send(content);
  } catch (e) { res.status(e.status ?? 404).json({ error: e.message }); }
});

// PUT /api/drive/file — write file content
app.put('/api/drive/file', async (req, res) => {
  try {
    const { path: filePath, content = '' } = req.body;
    const target = resolveDrivePath(filePath ?? '');
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content, 'utf8');
    res.json({ ok: true });
  } catch (e) { res.status(e.status ?? 500).json({ error: e.message }); }
});

// GET /api/drive/summary — compact LLM descriptor for a file
app.get('/api/drive/summary', async (req, res) => {
  try {
    const target = resolveDrivePath(req.query.path ?? '');
    const stat = await fs.stat(target);
    if (stat.isDirectory()) return res.status(400).json({ error: 'is a directory' });

    const relPath = relDrivePath(target);
    const ext = path.extname(target).toLowerCase().slice(1);
    const kind = inferFileKind(ext);

    let summary;
    if (kind === 'text') {
      const sample = await readPreview(target, 64 * 1024);
      summary = buildStructuredSummary(relPath, stat, ext, sample);
    } else {
      summary = buildStructuredSummary(relPath, stat, ext, '');
    }

    res.json({
      path: relPath,
      summary,
      sampled: kind === 'text',
      generatedAt: new Date().toISOString(),
    });
  } catch (e) {
    res.status(e.status ?? 500).json({ error: e.message });
  }
});

app.listen(PORT, () => console.log(`Betty server on :${PORT}`));
