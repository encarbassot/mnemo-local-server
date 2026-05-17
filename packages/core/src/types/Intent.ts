import type { Message } from './Message.js'

export interface IntentContext {
  messages: Message[]
  mode: string
  model: string
}

export interface IntentResult {
  reply: string
  quick: boolean
}

export interface IntentModule {
  name: string
  priority: number
  handle(text: string, ctx: IntentContext): Promise<IntentResult | null>
}
