# Clawbot Local

Local-first AI platform designed for unattended devices (old laptops, mini PCs, Raspberry Pi, homelab boxes).

The core runs offline with LAN access, local storage, and optional local model integration.
Tunnel connectivity is opt-in and pluggable.

## Install

### One-shot run

npx @local-server/core

### Global install

npm install -g @local-server/core
clawbot-local

## Current Capabilities

- Local API with file and drive endpoints
- Local storage rooted on your machine
- Service detection for API, Ollama, storage, TTS, STT
- ASCII dashboard CLI for non-technical operation
- Tunnel adapter contract with mock implementation

## CLI Controls

- T: Toggle tunnel (mock adapter for now)
- O: Open local web URL in browser
- Q: Quit

## Cross-platform

- macOS: native support
- Linux: native support
- Windows: native support (recommended with WSL2 for Linux-like setup)

## Architecture

Core principles:

- Offline-first, account-free local operation
- Tunnel is optional and always encrypted
- Service adapters degrade gracefully
- Escape hatch for self-managed proxy setups

Source layout:

- src/cli: terminal dashboard runtime
- src/core/services: adapter-based service detection
- src/core/tunnel: tunnel interface and adapters
- src/core/config: config loading and defaults
- server.js: local API engine

## Config

Default config file path:

- ~/.clawbot-local/config.json

Example:

{
  "server": {
    "localUrl": "http://localhost:3131"
  },
  "tunnel": {
    "mode": "disabled",
    "adapter": "mock",
    "mockPublicUrl": "https://my-device.service.local",
    "customProxy": ""
  }
}

If customProxy is set and tunnel mode is disabled, the dashboard shows self-managed mode.

## Next Steps

- Replace mock tunnel with hosted relay adapter (WebSocket/H2)
- Device keypair and token-based auth for relay sessions
- n8n and future Clawbot automation adapters
- Packaged installers and service mode setup docs
