# Implementation Decision Matrix

## Part A: Current vs Proposed Comparison

### Data Storage & File Management

| Aspect | Current | Proposed |
|--------|---------|----------|
| **Storage Backend** | Hardcoded filesystem (`data/notes/`, `data/drive/`) | Pluggable adapter (filesystem, Supabase, SQLite, S3) |
| **How to Change Storage** | Modify core `server.js` file paths | Load different adapter module via env var |
| **Storage Initialization** | Auto on startup | Module init method called by registry |
| **Multi-storage Support** | Not possible | Yes, via adapter pattern |
| **Testing Different Backends** | Manual code changes + restart | Swap adapter config + reload |

### Intent Handling

| Aspect | Current | Proposed |
|--------|---------|----------|
| **How Intents Work** | Hardcoded array in `intents/index.js` | Registry scans `/modules/intents/`, loads by priority |
| **Adding New Intent** | Edit core file, restart server | Drop folder in `/modules/intents/`, auto-loaded |
| **Intent Order** | Array order (fragile, merge conflicts) | Priority field (50-100 scale) |
| **Built-in vs Custom** | All treated same | Built-in get priority 90+, custom default 50 |
| **Hot-reload** | No, requires full restart | Yes, watch mode auto-reloads |
| **Namespace Isolation** | No, global function imports | Yes, each intent is own package with package.json |

### LLM Pipeline

| Aspect | Current | Proposed |
|--------|---------|----------|
| **System Prompt** | Built at request time from files | Files + behavior hooks (beforeRequest) |
| **Ollama Only** | Yes, hardcoded | Adapters can swap provider (Ollama → Llamafile → APIs) |
| **Pipeline Extensibility** | None, inline logic | Behavior hooks (beforeRequest, afterResponse) |
| **Tool Calling** | Not supported | Via behavior module |
| **Memory/Context** | Per-request only | Behaviors can maintain state across requests |
| **File Context Injection** | Hardcoded XML wrapper logic | Pluggable via behavior module |

### Frontend State Management

| Aspect | Current | Proposed |
|--------|---------|----------|
| **Hook Architecture** | Monolithic `useBetty` (400+ lines) | Decomposed: `useMessageHistory`, `useAudioPipeline`, `useSettings` |
| **Testability** | Hard (one giant hook) | Easy (small, focused hooks) |
| **API Client** | Simple `driveApi` object | Module-aware client from registry |
| **Module Discovery** | Frontend doesn't know about modules | New `/api/modules/registry` endpoint |
| **Audio State** | Inside hook | Separate `useAudioPipeline` hook |
| **Settings Per Mode** | Flat structure | Behavior hooks can customize per mode |

---

## Part B: Implementation Priorities

### Must-Have (Phase 1-2: Weeks 1-4)

Priority **P0** — Core enablement, unlocks everything:

- [ ] ModuleRegistry class (scan, load, initialize)
- [ ] Intent module contract & validator
- [ ] Storage adapter contract & filesystem adapter
- [ ] Hot-reload mechanism (file watcher)
- [ ] Module CLI scaffolder
- [ ] Migrate existing 5 intents to modules

**Why First:** Without this, nothing else can be tested. This is the foundation.

**Effort:** ~80-100 dev hours

**Deliverable:** Can create custom intent modules and verify they load/execute.

---

### High-Value (Phase 3: Weeks 5-6)

Priority **P1** — User-visible improvements:

- [ ] Frontend hook decomposition (useBetty → 3 hooks)
- [ ] Module info UI (display loaded modules in settings)
- [ ] Storage adapter selection UI
- [ ] Hot-reload feedback (toast when module reloads)

**Why Second:** Frontend developers can iterate while backend engineers finish Phase 2.

**Effort:** ~40-60 dev hours

**Deliverable:** Developers can switch storage adapters via UI; easier to test multiple backends.

---

### Nice-to-Have (Phase 4: Weeks 7-8)

Priority **P2** — Developer experience:

- [ ] LLM behavior hook system (tool-calling example)
- [ ] Module example pack (recipe intent, Supabase adapter, tools behavior)
- [ ] Docker Compose dev environment
- [ ] VS Code launch configs
- [ ] Example module GitHub template

**Why Later:** Works without these; makes dev faster but not required.

**Effort:** ~60-80 dev hours

**Deliverable:** Developers have templates and examples to copy from.

---

### Polish (Phase 5: Week 9+)

Priority **P3** — Documentation & scaling:

- [ ] Complete MODULE_DEVELOPMENT.md with troubleshooting
- [ ] Record video tutorials (creating first module)
- [ ] Package npm registry bundles
- [ ] Set up module distribution system
- [ ] Automated module testing CI/CD

**Why Last:** Works without these; makes it easier to share but doesn't block functionality.

**Effort:** ~40-60 dev hours

**Deliverable:** Team and external developers can create/share modules independently.

---

## Part C: Quick ROI Analysis

### Week 1: Core Registry (P0)

```
Effort: 20 hours
Value: Foundation laid, can validate approach
ROI: Enables all other work
```

### Week 2-3: Intent Migration (P0)

```
Effort: 40 hours (5 existing intents × 8 hours each)
Value: Proof that existing code can be modularized
ROI: Derisking the entire architecture
```

### Week 4: Hot-Reload + Scaffolder (P0)

```
Effort: 20 hours
Value: Developer friction drops 80% (no server restart)
ROI: Developer velocity 2-3x faster
```

### Week 5-6: Frontend Decomposition (P1)

```
Effort: 40 hours
Value: Easier to add features, test, debug
ROI: Maintenance burden reduces by 50%
```

### Week 7-8: Behaviors + Examples (P2)

```
Effort: 60 hours
Value: Show what's possible, docs for others
ROI: Enables external module ecosystem
```

### Total Investment

```
Weeks 1-9: ~180-200 dev hours
Team Size:  1-2 senior engineers
Timeline:   9 weeks concurrent work
ROI Start:  Week 4 (hot-reload unlocks velocity)
Break-Even: Week 6 (easier maintenance > implementation cost)
```

---

## Part D: Decision Points

### Decision 1: Monorepo Tool

**Options:**
- pnpm workspaces (recommended)
- npm workspaces (simpler, less mature)
- Lerna (overkill for this scale)
- Turborepo (overkill, no builds yet)

**Recommendation:** **pnpm workspaces**
- Fast, efficient, de-duped node_modules
- Clear `workspace:*` protocol
- Widely used in React ecosystem

---

### Decision 2: Module Hot-Reload Strategy

**Options:**
- A) File watcher → NodeJS require.cache clear → reimport
- B) Child process isolation → restart on change
- C) IPC communication to live-update registry

**Recommendation:** **Option A (simple file watcher)**
- Lowest latency (<500ms reload)
- Works for development
- No infrastructure needed
- Easy to test

**Production:** Consider Option B for stability.

---

### Decision 3: Frontend Hook Testing

**Options:**
- Jest (with react-hooks-testing-library)
- Vitest (faster, ESM native)
- Custom test harness

**Recommendation:** **Vitest**
- Same API as Jest
- Native ESM (matches project)
- Faster startup
- Simpler to configure

---

### Decision 4: Storage Adapter Validation

**Question:** Should adapter implement all methods or can it be partial?

**Recommendation:** All methods required
- Fail at load-time if contract violated
- Prevents runtime surprises
- Each adapter must support:
  - Notes API (listNotes, readNote, saveNote, deleteNote)
  - Drive API (listDir, readFile, saveFile, deleteFile, mkdir, rename)
  - Metadata (summarize, upload)

---

### Decision 5: Module Versioning

**Question:** How to handle breaking changes in @clawbot/types?

**Recommendation:**
- @clawbot/types = strict SemVer
- Modules pin to major version (e.g., `@clawbot/types: ^1.0.0`)
- Patch/minor changes backward-compatible
- Major changes require module migration

---

## Part E: Risk Mitigation

### Risk 1: Module Registry Becomes Bottleneck

**Mitigation:**
- Registry is lightweight (JSON metadata only)
- Module imports happen in parallel
- Cache registry state to disk
- Monitor load times

### Risk 2: Hot-Reload Causes Memory Leaks

**Mitigation:**
- Require `destroy()` cleanup in contract
- Test module multiple reload cycles
- Monitor heap size in dev mode
- Add cleanup guidance to MODULE_DEVELOPMENT.md

### Risk 3: Backward Compatibility Broken During Refactor

**Mitigation:**
- Keep /chat API response format identical
- All file endpoints stay in place
- Internal refactor only (Express routing remains)
- Comprehensive integration tests before release

### Risk 4: External Developers Can't Create Modules

**Mitigation:**
- Provide working examples (recipe intent, storage adapter, behavior)
- Detailed MODULE_DEVELOPMENT.md with troubleshooting
- Video tutorials
- Community support (Discord/GitHub discussions)
- Linting rules in template to catch common errors

---

## Part F: Success Criteria

### Phase 1 (Week 1-2): Core Infrastructure ✓

```
[ ] ModuleRegistry loads modules from disk
[ ] Can create & load custom intent module
[ ] Hot-reload works (< 500ms)
[ ] No breaking changes to existing API
```

### Phase 2 (Week 3-4): Module Migration ✓

```
[ ] All 5 built-in intents are modules
[ ] Filesystem adapter as module
[ ] Zero regression in functionality
[ ] Performance matches or exceeds current
```

### Phase 3 (Week 5-6): Frontend & UX ✓

```
[ ] useBetty decomposed into 3 hooks
[ ] useBetty still works as before
[ ] Module registry UI visible
[ ] No regression in console/drive functionality
```

### Phase 4 (Week 7-8): Examples & Dev Tools ✓

```
[ ] 3 example modules (recipe intent, Supabase, tool-calling)
[ ] Docker Compose dev environment
[ ] Scaffolder CLI works: npm run scaffold:intent my-test
```

### Phase 5 (Week 9): Documentation & Release ✓

```
[ ] MODULE_DEVELOPMENT.md complete with 10+ examples
[ ] All code documented (JSDoc)
[ ] README explains module system
[ ] Can onboard new developer in < 2 hours
```

---

## Part G: Rollout Plan

### Internal Release (After Phase 2)

**Audience:** Your team only

**What's Ready:**
- Module system works
- Hot-reload enabled
- 5 built-in intents are modules
- Can create custom intents

**NOT Ready:**
- Full documentation
- Example modules
- External developer tooling

**Goal:** Get team feedback, catch bugs

---

### Beta Release (After Phase 4)

**Audience:** Partner developers / beta testers

**What's Ready:**
- Full module system
- Examples & templates
- Developer documentation
- Docker dev environment

**NOT Ready:**
- npm registry packages
- Marketplace for modules
- Support infrastructure

**Goal:** Proof-of-concept with external developers

---

### Public Release (After Phase 5)

**Audience:** Open source community

**What's Ready:**
- Everything above +
- Complete documentation
- Troubleshooting guide
- CI/CD for module testing
- Module registry/marketplace (optional)

**Goal:** Community-driven module ecosystem

---

## Next Steps

1. **Review** this document with your tech lead
2. **Decide** on Phase 1 start date
3. **Assign** engineer(s) to ModuleRegistry
4. **Create** monorepo structure (pnpm init)
5. **Setup** type contracts in @clawbot/types
6. **Kick off** Phase 1 with team

**Questions to discuss:**
- Timeline realistic for your team size?
- Any blockers or dependencies?
- Who leads Phase 1 (registry) vs Phase 3 (frontend)?
- Do you want public module ecosystem or internal only?
