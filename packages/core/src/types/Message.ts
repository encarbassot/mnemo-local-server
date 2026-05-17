export interface Message {
  role: 'user' | 'assistant'
  content: string
}

export interface FileContext {
  path: string
  content: string
}

export interface PastedAttachment {
  name: string
  content: string
}
