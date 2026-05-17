# Local-First AI Platform Architecture

## Vision

Turn an always-on device into a private AI network node:

- Local APIs and local storage by default
- Local model execution through Ollama
- Optional remote reachability through an outbound encrypted tunnel
- Mobile browser access through either a relay subdomain or user-managed domain

## Product Layers

1. Core local runtime (offline-first)
2. Optional tunnel adapter
3. Optional hosted relay (separate project)
4. Optional user-managed reverse proxy (Nginx/Caddy/Tailscale/Cloudflare)

## Runtime Components

- API server: local HTTP API and file/drive operations
- Service registry: adapter checks for Ollama/TTS/STT/storage/API
- CLI dashboard: terminal-first operational interface
- Tunnel adapter: pluggable contract with mock implementation

## Adapter Contracts

### Services

Each service exposes a detect function returning:

- active: boolean
- detail: string

### Tunnel

The tunnel contract supports:

- connect(config)
- disconnect()
- onRequest(handler)
- status() => disconnected | connecting | live

## Authentication Direction

Planned relay authentication flow:

1. Generate local device keypair on first tunnel use
2. Register device and get relay session token
3. Require Authorization token for all relayed traffic
4. Keep transport encrypted and token-scoped

## Cross-platform Targets

- macOS
- Linux
- Windows (native shell or WSL2)

## UX Rules

- No log-wall default UX in terminal
- Always show service status, local URL, tunnel state
- Keyboard shortcut bar is always visible

## Roadmap

1. Replace mock tunnel with WebSocket relay adapter
2. Add relay reconnect/backoff strategy with persisted identity
3. Add setup wizard for first-time users
4. Add service manager hooks for n8n and future Clawbot adapters
5. Publish package and installer docs for unattended deployment
