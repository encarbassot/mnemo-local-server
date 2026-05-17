import blessed from 'blessed';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { loadConfig } from '../core/config/loadConfig.js';
import { serviceAdapters } from '../core/services/serviceAdapters.js';
import { ServiceRegistry } from '../core/services/serviceRegistry.js';
import { MockTunnelAdapter } from '../core/tunnel/mockTunnelAdapter.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '../..');

async function reachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
    return response.ok;
  } catch {
    return false;
  }
}

function openBrowser(url) {
  const platform = process.platform;
  if (platform === 'darwin') {
    spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    return;
  }
  if (platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
    return;
  }
  spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
}

async function ensureLocalApi(localUrl) {
  const healthy = await reachable(`${localUrl}/modes`);
  if (healthy) {
    return { processRef: null, managed: false };
  }

  const processRef = spawn(process.execPath, ['server.js'], {
    cwd: PROJECT_ROOT,
    stdio: 'ignore',
    env: { ...process.env },
  });

  return { processRef, managed: true };
}

function statusTag(active) {
  return active ? '[OK]' : '[--]';
}

function renderServices(services) {
  return services
    .map((service) => `${statusTag(service.active)} ${service.label.padEnd(10)}  ${service.detail}`)
    .join('\n');
}

export async function runCli() {
  const config = await loadConfig();
  const registry = new ServiceRegistry(serviceAdapters);
  const tunnel = new MockTunnelAdapter();

  const apiRuntime = await ensureLocalApi(config.server.localUrl);

  const screen = blessed.screen({
    smartCSR: true,
    title: 'clawbot-local',
  });

  const titleBox = blessed.box({
    top: 0,
    left: 0,
    width: '100%',
    height: 4,
    tags: true,
    border: { type: 'line' },
    style: { border: { fg: 'cyan' } },
  });

  const serviceBox = blessed.box({
    top: 4,
    left: 0,
    width: '100%',
    height: '100%-7',
    tags: true,
    border: { type: 'line' },
    label: ' Services ',
    style: { border: { fg: 'green' } },
    scrollable: true,
    alwaysScroll: true,
  });

  const footerBox = blessed.box({
    bottom: 0,
    left: 0,
    width: '100%',
    height: 3,
    tags: true,
    border: { type: 'line' },
    style: { border: { fg: 'yellow' } },
    content: ' [T] Toggle tunnel   [O] Open browser   [Q] Quit ',
  });

  screen.append(titleBox);
  screen.append(serviceBox);
  screen.append(footerBox);

  let tunnelSession = null;

  const render = async () => {
    const services = await registry.detectAll();
    const tunnelState = tunnel.status();

    const tunnelLine = (() => {
      if (config.tunnel.mode === 'disabled' && config.tunnel.customProxy) {
        return 'Tunnel: self-managed (custom proxy detected)';
      }
      if (tunnelState === 'live' && tunnelSession) {
        return `Tunnel: LIVE -> ${tunnelSession.publicUrl}`;
      }
      if (tunnelState === 'connecting') {
        return 'Tunnel: CONNECTING...';
      }
      return 'Tunnel: OFF';
    })();

    titleBox.setContent(
      ` Local server: ${config.server.localUrl}\n ${tunnelLine}`,
    );
    serviceBox.setContent(renderServices(services));
    screen.render();
  };

  const refreshId = setInterval(() => {
    render().catch(() => {});
  }, 1200);

  screen.key(['q', 'C-c'], async () => {
    clearInterval(refreshId);
    await tunnel.disconnect();
    if (apiRuntime.managed && apiRuntime.processRef) {
      apiRuntime.processRef.kill('SIGTERM');
    }
    return process.exit(0);
  });

  screen.key(['o'], () => openBrowser(config.server.localUrl));

  screen.key(['t'], async () => {
    if (config.tunnel.mode === 'disabled') {
      config.tunnel.mode = 'enabled';
      tunnelSession = await tunnel.connect(config.tunnel);
      return;
    }

    config.tunnel.mode = 'disabled';
    tunnelSession = null;
    await tunnel.disconnect();
  });

  await render();
}
