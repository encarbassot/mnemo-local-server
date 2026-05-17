import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const defaultConfig = {
  server: {
    localUrl: 'http://localhost:3131',
  },
  tunnel: {
    mode: 'disabled',
    adapter: 'mock',
    relayUrl: 'wss://relay.example.com',
    mockPublicUrl: 'https://device-name.service.local',
    customProxy: '',
  },
};

function merge(base, override) {
  const out = { ...base };
  for (const [key, value] of Object.entries(override || {})) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = merge(base[key] || {}, value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export async function loadConfig() {
  const configPath = process.env.LOCAL_SERVER_CONFIG
    ?? path.join(os.homedir(), '.clawbot-local', 'config.json');

  try {
    const raw = await fs.readFile(configPath, 'utf8');
    const userConfig = JSON.parse(raw);
    return merge(defaultConfig, userConfig);
  } catch {
    return defaultConfig;
  }
}
