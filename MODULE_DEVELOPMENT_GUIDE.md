# Module Development Quick Reference

## 1. Creating Your First Intent Module

### Quick Start

```bash
# Create module directory
mkdir -p modules/intents/my-first-intent/src

# Navigate into it
cd modules/intents/my-first-intent
```

### Step 1: Create package.json

```json
{
  "name": "@clawbot/intent-my-first-intent",
  "version": "1.0.0",
  "description": "Custom intent handler for my use case",
  "main": "dist/index.js",
  "type": "module",
  "scripts": {
    "build": "tsc src/index.ts --outDir dist --declaration",
    "dev": "tsc src/index.ts --outDir dist --declaration --watch"
  },
  "dependencies": {
    "@clawbot/types": "workspace:*"
  },
  "devDependencies": {
    "typescript": "^5.0.0"
  }
}
```

### Step 2: Create Intent Handler (src/index.ts)

```typescript
import type { IntentModule } from '@clawbot/types';

const myFirstIntent: IntentModule = {
  name: 'my-first-intent',
  version: '1.0.0',
  description: 'Handles custom greetings',
  priority: 50,  // Run after built-in intents (90+)
  
  async handle(text: string): Promise<string | null> {
    const lower = text.toLowerCase();
    
    // Return matched response or null if no match
    if (lower.includes('hello') && lower.includes('world')) {
      return '👋 Hello! Welcome to my custom intent.';
    }
    
    if (lower.startsWith('greet:')) {
      const name = text.replace('greet:', '').trim();
      return `🎉 Howdy, ${name}! Glad to see you.`;
    }
    
    // No match — let next intent try
    return null;
  },
  
  // Optional: Initialize resources
  async init(config?: any) {
    console.log('[my-first-intent] initialized');
    // Connect to APIs, load data files, etc.
  },
  
  // Optional: Cleanup
  async destroy() {
    console.log('[my-first-intent] destroyed');
  }
};

export default myFirstIntent;
```

### Step 3: Test It

```bash
# Build
npm run build

# Create simple test
cat > test.js << 'EOF'
import handler from './dist/index.js';

const result = await handler.handle('hello world');
console.log('Result:', result);
EOF

node test.js
# Output: Result: 👋 Hello! Welcome to my custom intent.
```

---

## 2. Creating a Storage Adapter Module

### Quick Start

```bash
mkdir -p modules/storage/my-custom-storage/src
cd modules/storage/my-custom-storage
```

### package.json

```json
{
  "name": "@clawbot/storage-my-custom",
  "version": "1.0.0",
  "description": "Custom storage adapter (SQLite, Supabase, etc.)",
  "main": "dist/adapter.js",
  "type": "module"
}
```

### src/adapter.ts

```typescript
import type {
  StorageAdapter,
  FileEntry,
  FileSummary,
  NoteMetadata
} from '@clawbot/types';

export class MyCustomStorageAdapter implements StorageAdapter {
  name = 'my-custom-storage';
  version = '1.0.0';
  
  private dbConnection: any;
  
  constructor(connectionString: string) {
    this.dbConnection = this.connect(connectionString);
  }
  
  // ─── Notes API ─────────────────────────────────
  
  async listNotes(): Promise<NoteMetadata[]> {
    // Query your database
    const notes = await this.dbConnection.query(
      'SELECT filename, title, emoji FROM notes'
    );
    return notes;
  }
  
  async readNote(filename: string): Promise<string> {
    const result = await this.dbConnection.query(
      'SELECT content FROM notes WHERE filename = ?',
      [filename]
    );
    if (!result.length) throw new Error('Note not found');
    return result[0].content;
  }
  
  async saveNote(filename: string, content: string): Promise<void> {
    await this.dbConnection.query(
      'INSERT OR REPLACE INTO notes (filename, content) VALUES (?, ?)',
      [filename, content]
    );
  }
  
  async deleteNote(filename: string): Promise<void> {
    await this.dbConnection.query(
      'DELETE FROM notes WHERE filename = ?',
      [filename]
    );
  }
  
  // ─── Drive API ─────────────────────────────────
  
  async listDir(path: string): Promise<FileEntry[]> {
    // Query files in path
    const files = await this.dbConnection.query(
      'SELECT name, size, modified, ext, isDir FROM files WHERE path = ?',
      [path]
    );
    return files;
  }
  
  async readFile(path: string): Promise<string> {
    const result = await this.dbConnection.query(
      'SELECT content FROM files WHERE path = ?',
      [path]
    );
    if (!result.length) throw new Error('File not found');
    return result[0].content;
  }
  
  async saveFile(path: string, content: string): Promise<void> {
    const size = content.length;
    const modified = new Date().toISOString();
    
    await this.dbConnection.query(
      'INSERT OR REPLACE INTO files (path, content, size, modified) VALUES (?, ?, ?, ?)',
      [path, content, size, modified]
    );
  }
  
  async deleteFile(path: string): Promise<void> {
    await this.dbConnection.query(
      'DELETE FROM files WHERE path = ?',
      [path]
    );
  }
  
  async mkdir(path: string): Promise<void> {
    await this.dbConnection.query(
      'INSERT INTO files (path, isDir, size, modified) VALUES (?, 1, 0, ?)',
      [path, new Date().toISOString()]
    );
  }
  
  async rename(from: string, to: string): Promise<void> {
    await this.dbConnection.query(
      'UPDATE files SET path = ? WHERE path = ?',
      [to, from]
    );
  }
  
  async summarize(path: string): Promise<FileSummary> {
    const content = await this.readFile(path);
    return {
      path,
      summary: this.generateSummary(content),
      sampled: false,
      generatedAt: new Date().toISOString()
    };
  }
  
  async upload(dirPath: string, files: FileEntry[]): Promise<void> {
    for (const file of files) {
      await this.saveFile(`${dirPath}/${file.name}`, '');
    }
  }
  
  // ─── Private Helpers ───────────────────────────
  
  private connect(connectionString: string) {
    // Initialize your database connection
    // This is a stub; implement based on your DB choice
  }
  
  private generateSummary(content: string): string {
    // Parse content and extract summary
    return content.slice(0, 500);
  }
}

export default new MyCustomStorageAdapter(
  process.env.STORAGE_CONNECTION_STRING || 'default'
);
```

---

## 3. Creating an LLM Behavior Module

### Quick Start

```bash
mkdir -p modules/behaviors/my-behavior/src
cd modules/behaviors/my-behavior
```

### src/index.ts

```typescript
import type {
  LLMBehavior,
  ChatRequest,
  ChatResponse
} from '@clawbot/types';

export class MyLLMBehavior implements LLMBehavior {
  name = 'my-behavior';
  priority = 60;  // Run after core (90+), before custom (< 50)
  
  /**
   * Modify system prompt before sending to Ollama
   */
  async modifySystemPrompt(prompt: string): Promise<string> {
    // Example: Add persona instructions
    return prompt + '\n\n[Custom behavior]: Always respond concisely.';
  }
  
  /**
   * Hook: before sending request to Ollama
   * Use to inject tools, modify messages, etc.
   */
  async beforeRequest(req: ChatRequest): Promise<ChatRequest> {
    console.log(`[${this.name}] before request:`, {
      messageCount: req.messages.length,
      model: req.model
    });
    
    // Example: Add memory context
    // const memory = await this.loadMemory(req.userId);
    // req.messages.unshift({ role: 'system', content: memory });
    
    return req;
  }
  
  /**
   * Hook: after receiving response from Ollama
   * Use to parse tool calls, inject results, etc.
   */
  async afterResponse(res: ChatResponse): Promise<ChatResponse> {
    console.log(`[${this.name}] after response`, {
      replyLength: res.reply.length
    });
    
    // Example: Parse <tool-call> tags
    const toolCallMatch = res.reply.match(/<tool-call>(.*?)<\/tool-call>/s);
    if (toolCallMatch) {
      const toolCall = JSON.parse(toolCallMatch[1]);
      const result = await this.executeTool(toolCall);
      res.reply += `\n[Tool executed: ${result}]`;
    }
    
    return res;
  }
  
  /**
   * Optional: Initialize resources
   */
  async init() {
    console.log(`[${this.name}] initialized`);
  }
  
  /**
   * Optional: Cleanup
   */
  async destroy() {
    console.log(`[${this.name}] destroyed`);
  }
  
  // ─── Private Helpers ───────────────────────────
  
  private async executeTool(toolCall: any) {
    // Implement tool execution
    return 'Tool executed successfully';
  }
}

export default new MyLLMBehavior();
```

---

## 4. Module Loading in Core

### How the Registry Loads Modules

```typescript
// /packages/core/src/module-registry.ts

async loadModules(modulesDir: string) {
  const types = ['intents', 'storage', 'behaviors', 'ui-components'];
  
  for (const type of types) {
    const typeDir = path.join(modulesDir, type);
    const moduleNames = fs.readdirSync(typeDir);
    
    for (const moduleName of moduleNames) {
      const modulePath = path.join(typeDir, moduleName);
      const pkgPath = path.join(modulePath, 'package.json');
      
      if (!fs.existsSync(pkgPath)) continue;
      
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const module = await import(path.join(modulePath, pkg.main));
      
      // Validate contract
      if (type === 'intents') {
        if (!module.default.handle) {
          throw new Error(`Invalid intent module: ${moduleName}`);
        }
        this.intents.set(moduleName, module.default);
      }
      
      // Similar for adapters, behaviors, etc.
      
      // Call init if available
      if (module.default.init) {
        await module.default.init();
      }
    }
  }
}
```

---

## 5. Environment Variables for Modules

### .env (project root)

```bash
# Storage adapter configuration
STORAGE_ADAPTER=filesystem          # or: supabase, sqlite, s3
STORAGE_CONNECTION_STRING=          # Adapter-specific

# Enabled modules (comma-separated)
ENABLED_INTENTS=builtin-date,builtin-math,my-first-intent
ENABLED_STORAGE_ADAPTERS=filesystem
ENABLED_BEHAVIORS=core-pipeline,my-behavior

# Dev mode
MODULE_WATCH=1                      # Enable hot-reload
MODULE_LOG_LEVEL=debug              # Verbose logging
```

---

## 6. Testing Your Module

### Unit Test Example (Jest)

```typescript
// modules/intents/my-first-intent/__tests__/handler.test.ts

import { describe, it, expect } from '@jest/globals';
import handler from '../src/index';

describe('my-first-intent', () => {
  it('should match "hello world"', async () => {
    const result = await handler.handle('hello world');
    expect(result).toBe('👋 Hello! Welcome to my custom intent.');
  });
  
  it('should handle "greet: Alice"', async () => {
    const result = await handler.handle('greet: Alice');
    expect(result).toBe('🎉 Howdy, Alice! Glad to see you.');
  });
  
  it('should return null for unmatched text', async () => {
    const result = await handler.handle('random text');
    expect(result).toBeNull();
  });
});
```

### Run tests

```bash
npm run test

# Or with watch mode
npm run test -- --watch
```

---

## 7. Publishing & Distributing Modules

### Package Your Module

```bash
# Build
npm run build

# Create tarball
npm pack

# Result: @clawbot-intent-my-first-intent-1.0.0.tgz
```

### Share with Team

```bash
# Option 1: Local file
npm install ./dist/@clawbot-intent-my-first-intent-1.0.0.tgz

# Option 2: GitHub release
# Upload to https://github.com/user/repo/releases
# Others install via:
npm install user/repo#v1.0.0

# Option 3: npm registry (if public)
npm publish
```

---

## 8. Priority Levels Reference

| Priority | When to Use | Examples |
|----------|------------|----------|
| 100+ | Must run first, before all | Security, auth checks |
| 90-99 | Built-in intents | Date, Math, Weather |
| 60-89 | Core behaviors/adapters | Storage adapter, core LLM behavior |
| 40-59 | Custom intents (default) | User-created modules |
| 20-39 | Secondary custom | Fallback intents |
| 0-19 | Catch-all, last resort | Generic handlers |

---

## 9. Common Module Patterns

### Pattern: Conditional Response Based on Time

```typescript
async handle(text: string): Promise<string | null> {
  const hour = new Date().getHours();
  
  if (text.includes('good morning')) {
    if (hour < 12) return '🌅 Good morning! Coffee time?';
    return '☀️ It\'s afternoon already!';
  }
  
  return null;
}
```

### Pattern: Async API Call

```typescript
async handle(text: string): Promise<string | null> {
  if (text.includes('current bitcoin price')) {
    const res = await fetch('https://api.coindesk.com/v1/bpi/currentprice/USD.json');
    const data = await res.json();
    return `💰 BTC: $${data.bpi.USD.rate}`;
  }
  
  return null;
}
```

### Pattern: State Management in Behavior

```typescript
export class StatefulBehavior implements LLMBehavior {
  name = 'stateful';
  private conversationMemory: Map<string, string[]> = new Map();
  
  async beforeRequest(req: ChatRequest): Promise<ChatRequest> {
    const userId = req.userId || 'default';
    const memory = this.conversationMemory.get(userId) || [];
    
    // Inject memory into system prompt
    if (memory.length > 0) {
      req.systemPrompt += `\n\nRecent context:\n${memory.join('\n')}`;
    }
    
    return req;
  }
  
  async afterResponse(res: ChatResponse): Promise<ChatResponse> {
    const userId = res.userId || 'default';
    const memory = this.conversationMemory.get(userId) || [];
    
    // Store response in memory (keep last 5)
    memory.push(res.reply);
    this.conversationMemory.set(userId, memory.slice(-5));
    
    return res;
  }
}
```

---

## 10. Debugging Modules

### Enable Debug Logging

```bash
# In .env
MODULE_LOG_LEVEL=debug

# Or in code
if (process.env.MODULE_LOG_LEVEL === 'debug') {
  console.log('[my-module] debug info');
}
```

### Common Issues

| Issue | Solution |
|-------|----------|
| Module not loading | Check `package.json` → `main` field points to built dist |
| Type errors | Ensure `@clawbot/types` is in dependencies |
| Priority not respected | Verify `priority` field is number, not string |
| Hot-reload not working | Check `MODULE_WATCH=1` in .env, restart dev server |
| Storage adapter failing | Validate connection string in .env |

---

**Next Steps:**

1. Copy this template to create your first module
2. Build & test locally
3. Add to `/modules/intents/` (or storage/behaviors)
4. Core will auto-load on restart
5. Share with team!
