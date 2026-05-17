interface Message {
    role: 'user' | 'assistant';
    content: string;
}
interface FileContext {
    path: string;
    content: string;
}
interface PastedAttachment {
    name: string;
    content: string;
}

interface IntentContext {
    messages: Message[];
    mode: string;
    model: string;
}
interface IntentResult {
    reply: string;
    quick: boolean;
}
interface IntentModule {
    name: string;
    priority: number;
    handle(text: string, ctx: IntentContext): Promise<IntentResult | null>;
}

interface FileEntry {
    name: string;
    size: number;
    modified: string;
    ext: string;
    isDir: boolean;
}
interface StorageAdapterModule {
    name: string;
    type: 'storage';
    read(path: string): Promise<string>;
    write(path: string, content: string): Promise<void>;
    delete(path: string): Promise<void>;
    list(dir: string): Promise<FileEntry[]>;
    rename(from: string, to: string): Promise<void>;
    mkdir(dir: string): Promise<void>;
    exists(path: string): Promise<boolean>;
}

interface BehaviorContext {
    mode: string;
    personality: string;
    model: string;
    fileContext?: FileContext;
    pastedAttachments?: PastedAttachment[];
}
interface LLMBehaviorModule {
    name: string;
    type: 'behavior';
    priority: number;
    buildSystemPrompt(ctx: BehaviorContext): Promise<string>;
    postProcess?(reply: string, ctx: BehaviorContext): string;
}

export type { BehaviorContext, FileContext, FileEntry, IntentContext, IntentModule, IntentResult, LLMBehaviorModule, Message, PastedAttachment, StorageAdapterModule };
