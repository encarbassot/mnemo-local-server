# Clawbot Local: Architecture & Implementation Analysis

**Date:** May 15, 2026 | **Project:** Local-first AI Platform for Always-On Devices

---

## Executive Summary

**Clawbot Local** is a decentralized AI platform designed for always-on devices (homelab, laptop, Raspberry Pi) with:

- **Offline-first LLM execution** via Ollama (no cloud dependency)
- **Rich file management** (notes + drive browser)
- **Multi-modal interface** (web UI + CLI dashboard)
- **Optional remote tunnel** for secure mobile access
- **Intent-based routing** for fast, offline responses

**Current Architecture:** Service-oriented backend with React frontend, communicating via REST API. Easy to use but monolithic in intent handling and AI pipeline logic.

**Refactoring Goal:** Module-based architecture where developers can plug in custom intents, storage adapters, LLM providers, and AI behaviors without modifying core.

---

## Part 1: Current Architecture Overview

### 1.1 The Three-Tier Stack

```
┌─────────────────────────────────────────────────────────┐
│  Frontend (Vite + React + TypeScript)                   │
│  ├─ Console (chat, audio recording/playback)            │
│  ├─ Drive (file browser, editor)                        │
│  └─ useBetty hook (central state + audio pipeline)      │
└──────────────────┬──────────────────────────────────────┘
                   │ HTTP/JSON (:6050 dev server)
┌──────────────────▼──────────────────────────────────────┐
│  Betty-Server (Express.js)                              │
│  ├─ /chat (main intent+LLM endpoint)                    │
│  ├─ Intent Router (5 pluggable handlers)                │
│  ├─ Ollama integration (:11434)                         │
│  ├─ /api/files (notes CRUD)                             │
│  ├─ /api/drive/* (file browser CRUD)                    │
│  └─ CLI Dashboard (Blessed.js terminal UI)              │
└──────────────────┬────────────────┬─────────────────────┘
                   │                │
        ┌──────────▼─────────┐  ┌──▼──────────────┐
        │  File Storage      │  │  Ollama LLM API │
        │  (local disk)      │  │  (:11434)       │
        └────────────────────┘  └─────────────────┘
```

### 1.2 Key Directories & Entry Points

| Path | Purpose | Key Files |
|------|---------|-----------|
| `betty-server/` | Core backend | `server.js`, `intents/index.js` |
| `betty-server/betty/` | AI personality & modes | `base.md`, `modes/*.md`, `brain/*.rive` |
| `betty-server/intents/` | Request handlers | 5 intent modules + router |
| `betty-server/src/` | CLI & service adapters | `cli/main.js`, `core/config/` |
| `frontend/src/` | React app | `App.tsx`, `hooks/useBetty.ts`, `api/drive.ts` |
| `data/` | Persistent storage | `notes/`, `drive/` |
| `launch.mjs` | Full-stack orchestrator | Starts Ollama, Betty, Frontend |

---

## Part 2: Data Types & Core Models

### 2.1 Message Flow Data Structures

#### **Frontend: Central State (useBetty Hook)**

```typescript
interface Message {
  role: 'user' | 'assistant'
  content: string
}

interface FileContext {
  path: string
  content: string
}

interface PastedAttachment {
  name: string
  content: string
}

interface LoadProgress {
  stt: number   // 0-100, STT model load %
  tts: number   // 0-100, TTS model load %
}

interface BettyHook {
  // State
  messages: Message[]
  isLoading: boolean              // Initial model loading
  loadProgress: LoadProgress      // Audio model progress
  isProcessing: boolean           // API request in flight
  isRecording: boolean            // Mic is recording
  isPlaying: boolean              // Audio is playing
  isAudioActive: boolean          // Audio loaded (playing or paused)
  voiceIndex: number              // 0-25 (see VOICES array)
  mode: string                    // 'driver' | 'relax' | custom
  modes: string[]                 // Available modes from /modes
  models: string[]                // Available Ollama models
  model: LLMModel                 // Selected model name
  personality: Personality        // 'helpful'|'concise'|'curious'|'dev'
  contextFile: FileContext | null // Currently open file
  
  // Methods
  respond(text, withSpeech?, pastedAttachments?)  // Send + TTS
  respondSilent(text, pastedAttachments?)         // Send, no TTS
  speakText(text)                 // TTS only
  pauseAudio()
  resumeAudio()
  stopAudio()
  clearHistory()
  startRecording()
  stopRecording()
  setVoiceIndex(i)
  setMode(m)
  setModel(m)
  setPersonality(p)
  setContextFile(f)
}

// Persistent state (localStorage keys)
localStorage:
  - 'betty_messages': Message[]
  - 'betty_mode': string
  - 'betty_model': string
  - 'betty_personality': Personality
  - 'betty_voice_per_mode': Record<string, string>
  - 'betty_voices': (per-mode voice override)
```

#### **Backend: /chat Request/Response**

```typescript
// POST /chat
request: {
  messages: Message[]           // Conversation history
  mode?: string                 // Context mode (default: 'relax')
  model?: string                // Ollama model (default: 'qwen2:0.5b')
  fileContext?: FileContext     // Open file for context injection
  pastedAttachments?: {         // Code snippets, pasted text
    name: string
    content: string
  }[]
}

response: {
  reply: string                 // LLM or quick response
  quick?: boolean               // true if from intent router (not Ollama)
}
```

### 2.2 File Storage Data Structures

#### **Notes API** (Quick markdown notes)

```typescript
// GET /api/files
response: {
  filename: string              // "my-note.md"
  title: string                 // From frontmatter or first heading
  emoji: string                 // From frontmatter metadata
}[]

// POST /api/files
request: {
  filename: string
  content: string
}

// File format with frontmatter
---
title: "My Note"
emoji: "📝"
---

# Heading
Content...
```

#### **Drive API** (File browser)

```typescript
interface FileEntry {
  name: string                  // "file.txt"
  size: number                  // bytes
  modified: string              // ISO date
  ext: string                   // ".txt"
  isDir: boolean                // true for directories
}

interface FileSummary {
  path: string
  summary: string               // Markdown summary (headings, code symbols, etc.)
  sampled: boolean              // true if truncated
  generatedAt: string           // ISO date
}

// GET /api/drive?path=dir
response: FileEntry[]

// GET /api/drive/file?path=file.txt
response: string (file content)

// PUT /api/drive/file
request: {
  path: string
  content: string
}

// GET /api/drive/summary?path=file.txt
response: FileSummary

// POST /api/drive/upload?path=dir
multipart: { files: File[] }
```

### 2.3 System Prompt Construction

```
System Prompt = base.md + mode.md + [file context] + [pasted attachments]

base.md (static):
  - Personality: "no explain, no teach, sarcastic"
  - Core behavior rules
  - Response format guidelines

mode.md (dynamic per mode):
  - "relax.md": Conversational, detailed responses
  - "driver.md": Brief, safety-focused responses
  - Custom modes: User-extensible

file context injection:
  - IF fileContext provided:
    - Append: "User has file open: {path}"
    - Instruction: "If modifying, wrap response in <file-update>...</file-update>"

pasted attachments:
  - IF pastedAttachments provided:
    - Append each as: "### {name}\n```\n{content}\n```"
```

### 2.4 Intent Router Data Types

```typescript
// Intent signature
type IntentHandler = (text: string) => Promise<string | null>

// Intent handlers return:
- null:     Didn't match → try next intent
- string:   Matched → return quick response (bypasses Ollama)

// Current intents (in order):
1. RiveScript (dialogue trees from .rive files)
2. Date (relative date parsing: "tomorrow", "in 3 days")
3. Weather (weather API lookups)
4. Conversion (unit conversions: meters→feet)
5. Math (mathematical expressions)
```

---

## Part 3: LLM Implementation Deep Dive

### 3.1 Ollama Integration Flow

```
User message arrives at POST /chat
  ↓
Check intent router (try RiveScript, Date, Weather, etc.)
  ├─ IF intent matches → return quick: true response (no Ollama)
  └─ IF no intent matches ↓
Build system prompt:
  - Load base.md
  - Load mode-specific .md
  - IF file context → inject file content + instructions
  - IF pasted attachments → inject each
  ↓
Send to Ollama /api/chat:
  {
    model: "qwen2:0.5b" (or user-selected model),
    messages: [
      { role: "system", content: constructedPrompt },
      ...messageHistory
    ]
  }
  ↓
Ollama returns: { message: { content: "response text" } }
  ↓
IF response contains <file-update>...</file-update>:
  - Frontend parses XML tags
  - Suggests save to editor
  ↓
Return response to frontend:
  { reply: "response text", quick: false }
```

### 3.2 RiveScript Brain Integration

**Location:** `betty-server/betty/brain/*.rive`

```
// Example: van.rive (Van/driver context)
+ what is van
- Van is a mobile living space...

// Loaded at startup via intents/rivescript.js
// Entire .rive files become dialogue patterns
// ~50-200 patterns per file, instant matching (no LLM)
```

**RiveScript matching is:**
- **Fast:** Regex-based pattern matching, microseconds
- **Exact:** No hallucination, scripted responses
- **Extendable:** Add .rive files for new topics
- **Stateful:** Can track conversation context

### 3.3 Model Selection & Switching

```typescript
// Available models fetched at startup
GET /api/models
  → Queries Ollama /api/tags
  → Returns: ["qwen2:0.5b", "neural-chat", ...]

// Frontend persists selection
localStorage['betty_model'] = "qwen2:0.5b"

// Each request uses selected model
POST /chat { model: "qwen2:0.5b", ... }
```

**Current default:** `qwen2:0.5b` (500M parameters, CPU-friendly)

---

## Part 4: File Storage System

### 4.1 Storage Architecture

```
data/
├─ notes/                 # Quick notes (fast access)
│  ├─ welcome.md
│  ├─ van-log.md
│  └─ (auto-indexed by frontend)
│
├─ drive/                 # Full file browser
│  ├─ charla-ia.md
│  ├─ test.txt
│  ├─ hello/              # Subdirectories supported
│  └─ (user manages structure)
│
└─ (can override via YGGDRASIL_FILES_DIR / YGGDRASIL_DRIVE_DIR env vars)
```

### 4.2 Path Safety & Validation

```javascript
// Prevents directory traversal attacks
function safeFilePath(name) {
  const safe = path.basename(name)  // Strips '../' etc.
  if (!safe.endsWith('.md')) throw Error('invalid file type')
  return path.join(FILES_DIR, safe)
}

// Applied to:
- File reads: GET /api/files/:name
- File writes: PUT /api/files/:name
- Note metadata parsing
```

### 4.3 File Metadata Extraction (Summarize)

```typescript
// GET /api/drive/summary?path=file.txt
// Returns intelligent preview of file contents

// Detects 70+ file types:
Markdown:     Extracts headers, code blocks
Code:         Highlights functions, classes, imports
CSV:          Column names, sample rows
JSON/YAML:    Key structure
Images:       File size, dimensions (if available)
Text:         First N lines (sampled: true if truncated)

response: {
  path: "drive/code.js",
  summary: "# JavaScript File\n## Functions\n- myFunc()\n## Imports\n- react\n- lodash",
  sampled: false,
  generatedAt: "2026-05-15T10:30:00Z"
}
```

### 4.4 Upload & Multipart Handling

```typescript
// POST /api/drive/upload?path=dir
// Multipart form-data with progress tracking

frontend:
  - Each file uploaded sequentially (or parallel batch)
  - XHR tracking per-file upload progress
  - onProgress callback: (filename, percentage) => void

backend:
  - Multer middleware handles multipart parsing
  - Files saved to disk
  - Returns: { ok: true } or error
```

---

## Part 5: Current Monolithic Structure & Pain Points

### 5.1 Why Monolithic Architecture Limits You

#### **1. Intent Handling is Hardcoded**
```javascript
// betty-server/intents/index.js
const INTENTS = [
  rivescriptIntent,      // ← Hardcoded order
  dateIntent,
  weatherIntent,
  conversionIntent,
  mathIntent,
];

// To add new intent: modify core file, no hot-reload, no plugins
```

**Problem:** New intents require modifying core, no namespace isolation, no versioning.

#### **2. LLM Pipeline is Monolithic**
```javascript
// betty-server/server.js (lines ~70-100)
// All logic inline:
- Build system prompt
- Check intents
- Call Ollama
- Parse file-update tags
- Send response

// No hooks, no middleware, no pluggability
```

**Problem:** Hard to swap LLM provider (e.g., Ollama → local Llamafile → OpenAI API).

#### **3. Storage is Hardcoded**
```javascript
// Notes stored as flat files: data/notes/
// Drive stored as flat files: data/drive/
// No adapter pattern: can't swap to SQLite, S3, Supabase later
```

**Problem:** Scaling and backup strategies are locked to filesystem.

#### **4. System Prompts are Scattered**
```
betty-server/betty/base.md         ← Personality
betty-server/betty/modes/*.md      ← Mode contexts
betty-server/intents/*.js          ← Intent-specific behavior (hidden in code)
frontend config                    ← Personality/voice settings
```

**Problem:** Difficult to track what affects LLM behavior; inconsistent context injection.

#### **5. Frontend State is Monolithic**
```typescript
// useBetty.ts: 400+ lines, single hook managing:
- Message history
- Audio loading + playback
- Recording state
- Voice selection
- Mode/model/personality selection
- API calls
- localStorage persistence
```

**Problem:** Hard to test, hard to extend (e.g., adding memory persistence, multi-turn summarization).

#### **6. No Developer Environment for Custom Modules**
- Can't develop custom intents in isolation
- Can't test custom storage adapters without modifying core
- Can't extend LLM behavior (e.g., tool calling, multi-shot reasoning)
- No hot-reload during development

### 5.2 What You Want to Build

**Goal:** Seamless frontend-backend environment where developers can:

1. **Write custom intent modules** without touching core
   ```javascript
   // Custom module: /intents/custom-recipes/handler.js
   export default async (text) => {
     if (text.includes('recipe'))
       return "🍳 Italian Pasta...";
     return null;
   };
   ```

2. **Create storage adapters** (SQLite, Supabase, S3)
   ```typescript
   // Custom module: /storage/supabase/adapter.ts
   export class SupabaseAdapter implements StorageAdapter {
     async readFile(path) { ... }
     async saveFile(path, content) { ... }
   }
   ```

3. **Extend LLM pipeline** (e.g., tool calling, function routing)
   ```typescript
   // Custom module: /llm/tools-plugin/index.ts
   export function registerTools() {
     registry.add('calculate', calculateFn);
     registry.add('fetch-weather', weatherFn);
   }
   ```

4. **Develop modules in isolation** with hot-reload
   ```bash
   npm run dev:modules
   # Auto-reloads custom intents, adapters, plugins
   # Frontend reflects changes instantly
   ```

---

## Part 6: Proposed Module-Based Architecture

### 6.1 The Module Contract System

```
Clawbot Local = Core Runtime + Pluggable Modules

Core Runtime:
  - Express server scaffolding
  - REST API contract definitions
  - Frontend asset serving
  - Configuration management
  - Service registry (Ollama, storage, tunnel)

Modules (5 types):
  1. Intents       (request handlers, quick responses)
  2. Adapters      (storage, LLM, tunnel providers)
  3. Behaviors     (LLM pipeline hooks, middleware)
  4. UI Components (custom React components)
  5. CLI Plugins   (terminal extensions)
```

### 6.2 Intent Module Contract

```javascript
// File: /modules/intents/custom-intent/index.js
export default {
  name: 'custom-intent',
  version: '1.0.0',
  description: 'Handles recipe requests',
  priority: 50,              // 0-100, higher = earlier in router
  
  async handle(text) {
    // Return string (matched) or null (no match)
    if (text.toLowerCase().includes('recipe'))
      return '🍳 Pasta Carbonara recipe...';
    return null;
  },

  // Optional: initialize resources
  async init(config) {
    // Load data, connect to APIs, etc.
  },

  // Optional: cleanup
  async destroy() {}
};
```

**Benefits:**
- Namespace isolation
- Priority-based ordering (no hardcoded array)
- Version tracking
- Async initialization

### 6.3 Storage Adapter Contract

```typescript
// File: /modules/storage/supabase-adapter/index.ts
export interface StorageAdapter {
  name: string;
  version: string;
  
  // Notes API
  listNotes(): Promise<NoteMetadata[]>;
  readNote(filename: string): Promise<string>;
  saveNote(filename: string, content: string): Promise<void>;
  deleteNote(filename: string): Promise<void>;
  
  // Drive API
  listDir(path: string): Promise<FileEntry[]>;
  readFile(path: string): Promise<string>;
  saveFile(path: string, content: string): Promise<void>;
  deleteFile(path: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  
  // Metadata
  summarize(path: string): Promise<FileSummary>;
  upload(dirPath: string, files: File[]): Promise<void>;
}

// Supabase implementation
export class SupabaseAdapter implements StorageAdapter {
  name = 'supabase-storage';
  version = '1.0.0';
  
  async listNotes() {
    const { data } = await this.supabase
      .from('notes')
      .select('*');
    return data;
  }
  
  // ... implement all methods
}
```

### 6.4 LLM Behavior Hook System

```typescript
// File: /modules/behaviors/tool-calling/index.ts
export interface LLMBehavior {
  name: string;
  priority: number;
  
  // Called before sending to LLM
  beforeRequest?(req: ChatRequest): Promise<ChatRequest>;
  
  // Called after LLM responds
  afterResponse?(res: ChatResponse): Promise<ChatResponse>;
  
  // Modify system prompt
  modifySystemPrompt?(prompt: string): Promise<string>;
  
  // Custom message processing
  processMessage?(msg: Message): Promise<Message | null>;
}

// Tool-calling implementation
export class ToolCallingBehavior implements LLMBehavior {
  name = 'tool-calling';
  priority = 60;  // Run after core, before custom
  
  async beforeRequest(req) {
    // Inject tool definitions into system prompt
    // Extract tool calls from response, etc.
    req.systemPrompt += '\n\nAvailable tools: ' + 
      JSON.stringify(this.availableTools);
    return req;
  }
  
  async afterResponse(res) {
    // Parse <tool-call>...</tool-call> tags
    // Execute tools, inject results into context
    const toolCalls = this.parseToolCalls(res.reply);
    for (const call of toolCalls) {
      const result = await this.executeTool(call);
      res.reply += `\n<!-- Tool result: ${result} -->`;
    }
    return res;
  }
}
```

### 6.5 Module Registry & Loading

```typescript
// /src/core/module-registry.ts
export class ModuleRegistry {
  private intents: Map<string, IntentModule> = new Map();
  private adapters: Map<string, StorageAdapter> = new Map();
  private behaviors: Map<string, LLMBehavior> = new Map();
  
  async loadModules(modulesDir: string) {
    // Scan /modules/intents/, /modules/adapters/, /modules/behaviors/
    // Load package.json for metadata
    // Validate contracts
    // Initialize in priority order
  }
  
  getIntents(): IntentModule[] {
    // Return intents sorted by priority
    return Array.from(this.intents.values())
      .sort((a, b) => (b.priority || 0) - (a.priority || 0));
  }
  
  getAdapter(type: string): StorageAdapter {
    return this.adapters.get(type) 
      ?? this.adapters.get('default-filesystem');
  }
  
  getBehaviors(): LLMBehavior[] {
    return Array.from(this.behaviors.values())
      .sort((a, b) => (b.priority - a.priority));
  }
  
  async hotReload(modulePath: string) {
    // Unload old module
    // Clear require cache
    // Reload from disk
    // Re-initialize
  }
}
```

### 6.6 Proposed Project Structure

```
clawbot-local/
├─ packages/
│  ├─ core/                          # Core runtime (Express, APIs)
│  │  ├─ src/
│  │  │  ├─ module-registry.ts
│  │  │  ├─ intent-router.ts
│  │  │  ├─ llm-pipeline.ts
│  │  │  ├─ storage-manager.ts
│  │  │  ├─ express-setup.ts
│  │  │  └─ index.ts
│  │  └─ package.json
│  │
│  ├─ types/                         # Shared types
│  │  ├─ src/
│  │  │  ├─ intent.ts
│  │  │  ├─ adapter.ts
│  │  │  ├─ behavior.ts
│  │  │  └─ message.ts
│  │  └─ package.json
│  │
│  └─ frontend/                      # React frontend
│     ├─ src/
│     │  ├─ hooks/useBetty.ts        # Refactored: decomposed into smaller hooks
│     │  ├─ hooks/useMessageHistory.ts
│     │  ├─ hooks/useAudioPipeline.ts
│     │  ├─ hooks/useSettings.ts
│     │  ├─ api/                     # API client (uses module registry)
│     │  └─ components/
│     └─ package.json
│
├─ modules/
│  ├─ intents/
│  │  ├─ builtin-date/               # Built-in module
│  │  │  ├─ src/handler.js
│  │  │  └─ package.json
│  │  ├─ builtin-math/
│  │  ├─ builtin-rivescript/
│  │  ├─ builtin-weather/
│  │  ├─ builtin-conversion/
│  │  └─ example-recipe/             # Developer example
│  │     ├─ src/handler.js
│  │     ├─ tests/
│  │     └─ package.json
│  │
│  ├─ storage/
│  │  ├─ filesystem/                 # Built-in adapter
│  │  │  ├─ src/adapter.ts
│  │  │  └─ package.json
│  │  └─ example-supabase/           # Developer example
│  │     ├─ src/adapter.ts
│  │     └─ package.json
│  │
│  ├─ behaviors/
│  │  ├─ core-pipeline/              # Built-in behavior
│  │  │  ├─ src/index.ts
│  │  │  └─ package.json
│  │  └─ example-tool-calling/       # Developer example
│  │     ├─ src/index.ts
│  │     └─ package.json
│  │
│  └─ ui-components/
│     ├─ example-custom-console/
│     │  ├─ src/Console.tsx
│     │  └─ package.json
│     └─ README.md
│
├─ betty-server/                     # Merged into /packages/core
│  └─ (legacy, kept for reference)
│
├─ frontend/                         # Merged into /packages/frontend
│  └─ (legacy, kept for reference)
│
├─ dev-env/
│  ├─ docker-compose.yml             # Ollama + dev services
│  ├─ dev.mjs                        # Module-aware dev launcher
│  └─ module-watcher.js              # Hot-reload module changes
│
├─ docs/
│  ├─ MODULE_DEVELOPMENT.md          # Guide for module authors
│  ├─ ARCHITECTURE.md                # New architecture
│  ├─ DATA_TYPES.md                  # Data flow & contracts
│  └─ EXAMPLES.md                    # Sample modules
│
└─ package.json                      # Monorepo root
```

### 6.7 Developer Workflow

```bash
# 1. Create new intent module (scaffolded)
npm run scaffold:intent my-custom-intent

# 2. Develop with hot-reload
npm run dev:modules
# Watches /modules/intents/my-custom-intent/src
# Auto-restarts Betty-server on changes
# Frontend reflects new intent instantly

# 3. Test in isolation
npm run test -- my-custom-intent

# 4. Package for distribution
npm run package:module my-custom-intent
# → dist/my-custom-intent-1.0.0.tar.gz

# 5. Install from package
npm run install:module ./dist/my-custom-intent-1.0.0.tar.gz
# Extracts to /modules/intents/my-custom-intent/
# Runs npm install for dependencies
# Registers in module registry
```

---

## Part 7: Frontend Architecture Refactoring

### 7.1 Current useBetty Hook (Monolithic)

**Problem:** Single 400+ line hook managing:
- Message history & localStorage
- Audio model loading
- Recording & playback
- Voice selection
- Settings (mode, model, personality)
- API calls
- Refs for Web Audio API

### 7.2 Proposed Hook Decomposition

```typescript
// /hooks/useMessageHistory.ts
export function useMessageHistory() {
  const [messages, setMessages] = useState<Message[]>([]);
  const historyRef = useRef<Message[]>([]);
  
  const addMessage = (msg: Message) => { ... };
  const clearHistory = () => { ... };
  
  return { messages, historyRef, addMessage, clearHistory };
}

// /hooks/useAudioPipeline.ts
export function useAudioPipeline() {
  const [isLoading, setIsLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState({ stt: 0, tts: 0 });
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  
  const audioCtxRef = useRef<AudioContext | null>(null);
  // ... audio logic
  
  return {
    isLoading, loadProgress, isRecording, isPlaying,
    startRecording, stopRecording, speakText, pauseAudio, resumeAudio
  };
}

// /hooks/useSettings.ts
export function useSettings() {
  const [mode, setMode] = useState<string>(() => store('betty_mode', 'relax'));
  const [modes, setModes] = useState<string[]>([]);
  const [model, setModel] = useState<string>(() => store('betty_model', ''));
  const [models, setModels] = useState<string[]>([]);
  const [personality, setPersonality] = useState<Personality>(() => store('betty_personality', 'helpful'));
  const [voiceIndex, setVoiceIndex] = useState<number>(/* ... */);
  
  return { mode, setMode, modes, model, setModel, models, personality, setPersonality, voiceIndex, setVoiceIndex };
}

// /hooks/useBetty.ts (new, composition)
export function useBetty(): BettyHook {
  const messages = useMessageHistory();
  const audio = useAudioPipeline();
  const settings = useSettings();
  const api = useApi();
  
  const respond = async (text: string, withSpeech = true, pastedAttachments = []) => {
    messages.addMessage({ role: 'user', content: text });
    const reply = await api.chat({
      messages: messages.messages,
      mode: settings.mode,
      model: settings.model,
      pastedAttachments
    });
    messages.addMessage({ role: 'assistant', content: reply });
    if (withSpeech) audio.speakText(reply);
  };
  
  return { ...messages, ...audio, ...settings, respond, respondSilent, speakText: audio.speakText };
}
```

### 7.3 API Client Refactoring

```typescript
// /api/createApiClient.ts
export function createApiClient(config: APIConfig) {
  return {
    chat: (req: ChatRequest) => fetch(...),
    listModels: () => fetch(...),
    listModes: () => fetch(...),
    
    // Storage client (adapter-agnostic)
    storage: {
      notes: {
        list: () => fetch(/api/files),
        read: (name) => fetch(/api/files/{name}),
        save: (name, content) => fetch(...),
      },
      drive: {
        list: (path) => fetch(/api/drive?path=...),
        read: (path) => fetch(/api/drive/file?path=...),
        save: (path, content) => fetch(...),
      }
    }
  };
}

// Usage in hooks
const { chat, storage } = useApi();
```

---

## Part 8: Implementation Roadmap

### Phase 1: Core Infrastructure (Weeks 1-2)

- [ ] Create monorepo structure (packages/core, packages/types, packages/frontend, /modules)
- [ ] Extract types into @clawbot/types package
- [ ] Implement ModuleRegistry & loading system
- [ ] Create intent module contract & validate existing intents
- [ ] Create storage adapter contract & implement filesystem adapter
- [ ] Create LLM behavior hook system (basic pipeline)

### Phase 2: Module Migration (Weeks 3-4)

- [ ] Migrate date, math, weather, conversion intents as modules
- [ ] Migrate RiveScript handler as module
- [ ] Migrate filesystem storage as adapter module
- [ ] Implement hot-reload for intents (dev mode)
- [ ] Create module scaffolding CLI (`npm run scaffold:intent`)

### Phase 3: Frontend Refactoring (Weeks 5-6)

- [ ] Decompose useBetty into smaller hooks
- [ ] Refactor API client to be module-aware
- [ ] Update Console & Drive components to use new hooks
- [ ] Add module info display to settings panel
- [ ] Create UI for enabling/disabling modules

### Phase 4: Developer Environment (Weeks 7-8)

- [ ] Create dev launcher (dev.mjs) with hot-reload
- [ ] Write MODULE_DEVELOPMENT.md guide
- [ ] Create 2-3 example modules (recipe intent, custom storage adapter, tool-calling behavior)
- [ ] Set up Docker Compose for standardized dev environment
- [ ] Add test framework for modules

### Phase 5: Documentation & Polish (Week 9)

- [ ] Complete all inline code documentation
- [ ] Create troubleshooting guide
- [ ] Package releases with built-in modules
- [ ] Create GitHub templates for module distribution

---

## Part 9: Key Design Decisions

### 9.1 Why Monorepo Over Multi-Repo?

**Decision:** Monorepo (pnpm workspaces)

**Rationale:**
- Single `npm install` for all packages & modules
- Shared types across packages
- Atomic updates to contracts
- Easier dependency management for module authors
- Simpler CI/CD pipeline

### 9.2 Why Module Registry at Runtime vs Build-Time?

**Decision:** Runtime registry (scan & load at startup)

**Rationale:**
- Developers can add modules without rebuilding core
- Hot-reload during development
- Users can install/uninstall modules dynamically
- No complex build tooling required

### 9.3 Intent Priority System vs Hard-Coded Order?

**Decision:** Priority-based system (0-100 scale)

**Rationale:**
- Built-in intents get priority 90+ (run first)
- Custom intents default to 50 (run middle)
- Developers can override priority if needed
- No merge conflicts from adding intents

### 9.4 Frontend Hooks vs Redux/Zustand?

**Decision:** Decomposed hooks + composition (React best practices)

**Rationale:**
- Simpler than Redux for small app
- Better tree-shaking than Zustand
- Hooks encourage feature isolation
- Can add Zustand later if complexity grows

---

## Part 10: API Contract Examples

### 10.1 Chat Endpoint Evolution

**Current:**
```
POST /chat
{ messages, mode, model, fileContext, pastedAttachments }
→ { reply, quick? }
```

**With Module System:**
```
POST /api/v1/chat
{
  messages,
  mode,
  model,
  fileContext,
  pastedAttachments,
  
  // NEW: Module configuration
  enabledBehaviors?: string[],     // ["core-pipeline", "tool-calling"]
  moduleConfig?: Record<string, any>
}
→ {
  reply,
  quick,
  metadata: {
    intent: "math",               // Which intent handled it
    behaviors: ["core-pipeline"], // Which behaviors ran
    executionTime: 150            // ms
    model: "qwen2:0.5b"
  }
}
```

### 10.2 Module Discovery Endpoint

**New:**
```
GET /api/modules/registry
→ {
  intents: [
    {
      id: "builtin-math",
      name: "Math",
      version: "1.0.0",
      priority: 95,
      enabled: true,
      handles: ["calculate", "solve"]
    },
    ...
  ],
  adapters: [...],
  behaviors: [...]
}
```

---

## Summary: Your Refactoring Path

### What Changes (Architecture)
1. **Modular:** Intent handlers, storage adapters, LLM behaviors are plugins
2. **Registry-based:** Runtime discovery and loading of modules
3. **Hooked:** LLM pipeline uses hooks (beforeRequest, afterResponse, etc.)
4. **Decomposed:** Frontend breaks useBetty into smaller, testable pieces

### What Stays the Same (User-Facing)
- Web UI remains identical
- Same /chat API (backward compatible)
- Same file storage (/api/files, /api/drive)
- Same modes, models, personalities

### Developer Benefits
- Add custom intents without modifying core
- Swap storage backend (filesystem → SQLite → Supabase)
- Extend LLM pipeline (tool calling, memory, reasoning)
- Develop modules in isolation with hot-reload
- Clear, testable contracts for each module type

### Adoption Path for Your Team
1. **Phase 1:** Implement core module registry (2 weeks)
2. **Phase 2:** Migrate existing intents as modules (2 weeks)
3. **Phase 3:** Refactor frontend hooks (2 weeks)
4. **Phase 4:** Build developer environment & examples (2 weeks)
5. **Phase 5:** Document & release (1 week)

**Total:** ~9 weeks, incremental value delivered each phase

---

## Appendix: File Reference Quick Guide

| File | Current Role | Post-Refactor |
|------|---|---|
| `betty-server/server.js` | Monolithic Express server | `/packages/core/src/express-setup.ts` + router delegated to registry |
| `betty-server/intents/index.js` | Hardcoded intent router | `/packages/core/src/intent-router.ts` (registry-based) |
| `betty-server/intents/*.js` | Inline intent handlers | `/modules/intents/*/src/handler.js` (module packages) |
| `betty-server/betty/*.md` | System prompts | `/packages/core/src/prompts/` (same files, cleaner location) |
| `frontend/src/hooks/useBetty.ts` | Monolithic state hook | Decomposed into `/hooks/use*.ts` + composition in `useBetty` |
| `frontend/src/api/drive.ts` | Drive API client | Expanded to `/api/client.ts` (unified API client) |
| `data/notes/` | Notes storage (hardcoded path) | Via `StorageAdapter` interface (path configurable) |
| `data/drive/` | File storage (hardcoded path) | Via `StorageAdapter` interface (path configurable) |

---

**Next Step:** Review this analysis with your team. Once approved, Phase 1 can begin with monorepo setup and ModuleRegistry implementation.
