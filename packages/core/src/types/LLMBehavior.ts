import type { FileContext, PastedAttachment } from './Message.js'

export interface BehaviorContext {
  mode: string
  personality: string
  model: string
  fileContext?: FileContext
  pastedAttachments?: PastedAttachment[]
}

export interface LLMBehaviorModule {
  name: string
  type: 'behavior'
  priority: number
  buildSystemPrompt(ctx: BehaviorContext): Promise<string>
  postProcess?(reply: string, ctx: BehaviorContext): string
}
