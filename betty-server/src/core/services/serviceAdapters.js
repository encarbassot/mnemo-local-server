import fs from 'node:fs/promises';
import path from 'node:path';

async function reachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1200) });
    return response.ok;
  } catch {
    return false;
  }
}

function projectPath(...parts) {
  return path.resolve(process.cwd(), ...parts);
}

export const serviceAdapters = [
  {
    key: 'api',
    label: 'Local API',
    async detect() {
      const active = await reachable('http://localhost:3131/modes');
      return {
        active,
        detail: active ? 'http://localhost:3131' : 'not reachable',
      };
    },
  },
  {
    key: 'ollama',
    label: 'Ollama',
    async detect() {
      const active = await reachable('http://localhost:11434/api/tags');
      return {
        active,
        detail: active ? 'connected on :11434' : 'install/start Ollama',
      };
    },
  },
  {
    key: 'storage',
    label: 'Storage',
    async detect() {
      const drivePath = process.env.YGGDRASIL_DRIVE_DIR ?? projectPath('../data/drive');
      const notesPath = process.env.YGGDRASIL_FILES_DIR ?? projectPath('../data/notes');

      await fs.mkdir(drivePath, { recursive: true });
      await fs.mkdir(notesPath, { recursive: true });

      return {
        active: true,
        detail: `drive=${drivePath}`,
      };
    },
  },
  {
    key: 'tts',
    label: 'TTS',
    async detect() {
      const active = Boolean(process.env.LOCAL_TTS_CMD);
      return {
        active,
        detail: active ? 'custom adapter enabled' : 'adapter not configured',
      };
    },
  },
  {
    key: 'stt',
    label: 'STT',
    async detect() {
      const active = Boolean(process.env.LOCAL_STT_CMD);
      return {
        active,
        detail: active ? 'custom adapter enabled' : 'adapter not configured',
      };
    },
  },
];
