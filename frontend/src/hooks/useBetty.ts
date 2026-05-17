import { useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import type { Message, FileContext, PastedAttachment } from '@clawbot/core'

const VOICES = [
  'af_heart', 'af_bella', 'af_nicole', 'af_sarah', 'af_sky',
  'af_alloy', 'af_aoede', 'af_jessica', 'af_kore', 'af_nova', 'af_river',
  'am_adam', 'am_michael', 'am_echo', 'am_eric', 'am_fenrir', 'am_liam', 'am_onyx', 'am_puck', 'am_santa',
  'bf_emma', 'bf_isabella', 'bf_alice', 'bf_lily',
  'bm_george', 'bm_lewis', 'bm_daniel', 'bm_fable',
]

export const PERSONALITIES = ['helpful', 'concise', 'curious', 'dev'] as const
export type LLMModel = string
export type Personality = typeof PERSONALITIES[number]

export type { Message, FileContext, PastedAttachment }

export interface LoadProgress {
  stt: number
  tts: number
}

export interface AudioRefs {
  ctx:            React.MutableRefObject<AudioContext | null>
  start:          React.MutableRefObject<number>
  duration:       React.MutableRefObject<number>
  paraCumulative: React.MutableRefObject<number[]>
}

export interface BettyHook {
  messages: Message[]
  isLoading: boolean
  loadProgress: LoadProgress
  isProcessing: boolean
  isRecording: boolean
  isPlaying: boolean
  isAudioActive: boolean
  audioRefs: AudioRefs
  voiceIndex: number
  mode: string
  modes: string[]
  models: string[]
  model: LLMModel
  personality: Personality
  contextFile: FileContext | null
  respond: (text: string, withSpeech?: boolean, pastedAttachments?: PastedAttachment[]) => void
  respondSilent: (text: string, pastedAttachments?: PastedAttachment[]) => void
  speakText: (text: string) => void
  pauseAudio: () => void
  resumeAudio: () => void
  stopAudio: () => void
  clearHistory: () => void
  startRecording: () => void
  stopRecording: () => void
  setVoiceIndex: (i: number) => void
  setMode: (m: string) => void
  setModel: (m: LLMModel) => void
  setPersonality: (p: Personality) => void
  setContextFile: (f: FileContext | null) => void
}

function store<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { return fallback }
}
function storeSave(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value))
}

export function useBetty(): BettyHook {
  // history is the single source of truth — ref for API calls, state for rendering
  const historyRef = useRef<Message[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadProgress, setLoadProgress] = useState<LoadProgress>({ stt: 0, tts: 0 })
  const [isProcessing, setIsProcessing] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isAudioActive, setIsAudioActive] = useState(false) // true while audio loaded (playing or paused)
  const [voiceIndex, setVoiceIndexState] = useState(() => {
    const vpm = store<Record<string, string>>('betty_voice_per_mode', {})
    const savedMode = store<string>('betty_mode', 'relax')
    const idx = VOICES.indexOf(vpm[savedMode] ?? 'af_sarah')
    return idx === -1 ? 0 : idx
  })
  const [mode, setModeState]         = useState<string>(() => store('betty_mode', 'relax'))
  const [modes, setModes]             = useState<string[]>(['driver', 'relax'])
  const [models, setModels]           = useState<string[]>([])
  const [model, setModelState]        = useState<LLMModel>(() => store('betty_model', ''))
  const [personality, setPersonalityState] = useState<Personality>(() => store('betty_personality', 'helpful'))
  const [contextFile, setContextFile] = useState<FileContext | null>(null)

  const transcriberRef   = useRef<((audio: Float32Array) => Promise<{ text: string }>) | null>(null)
  const ttsRef           = useRef<{ generate: (text: string, opts: { voice: string }) => Promise<{ audio: Float32Array }> } | null>(null)
  const audioCtxRef      = useRef<AudioContext | null>(null)
  const recorderRef      = useRef<MediaRecorder | null>(null)
  const streamRef        = useRef<MediaStream | null>(null)
  const audioChunksRef   = useRef<Blob[]>([])
  const currentSrcRef    = useRef<AudioBufferSourceNode | null>(null)
  const currentPlayCtxRef= useRef<AudioContext | null>(null)
  const playStartRef     = useRef<number>(0)
  const playDurationRef  = useRef<number>(1)
  const paraCumulativeRef= useRef<number[]>([])
  const modeRef          = useRef(mode)
  const voiceIndexRef    = useRef(voiceIndex)
  const modelRef         = useRef(model)
  const personalityRef   = useRef(personality)
  const contextFileRef   = useRef(contextFile)

  useEffect(() => { modeRef.current = mode }, [mode])
  useEffect(() => { voiceIndexRef.current = voiceIndex }, [voiceIndex])
  useEffect(() => { modelRef.current = model }, [model])
  useEffect(() => { personalityRef.current = personality }, [personality])
  useEffect(() => { contextFileRef.current = contextFile }, [contextFile])

  function pushMessage(msg: Message): Message[] {
    const next = [...historyRef.current, msg]
    historyRef.current = next
    setMessages(next)
    return next
  }

  async function pushAnimatedMessage(text: string, wordDelay = 50) {
    // Create message with empty content
    const msg: Message = { role: 'assistant', content: '' }
    const next = [...historyRef.current, msg]
    historyRef.current = next
    setMessages([...next])

    // Animate words into the same message
    const words = text.split(' ')
    let current = ''
    for (const word of words) {
      current += (current ? ' ' : '') + word
      msg.content = current
      setMessages([...historyRef.current])
      await new Promise(r => setTimeout(r, wordDelay))
    }
  }

  // ── Audio progress RAF ────────────────────────────────────────────────────
  // (removed — progress tracked in Console via audioRefs)

  // ── Core speak ────────────────────────────────────────────────────────────
  function stopCurrentAudio() {
    if (currentSrcRef.current) {
      currentSrcRef.current.onended = null
      try { currentSrcRef.current.stop() } catch { /* already stopped */ }
      currentSrcRef.current = null
    }
    if (currentPlayCtxRef.current) {
      currentPlayCtxRef.current.close()
      currentPlayCtxRef.current = null
    }
    setIsPlaying(false)
    setIsAudioActive(false)
  }

  /**
   * Kokoro silently truncates inputs beyond ~500 phonemes (~80 words).
   * Split text at sentence boundaries into ≤50-word chunks, generate each,
   * then concatenate all Float32Arrays before playing as a single buffer.
   */
  function splitIntoChunks(text: string, maxWords = 50): string[] {
    const sentences = text.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+$/g) ?? [text]
    const chunks: string[] = []
    let current = ''
    for (const sentence of sentences) {
      const combined = current ? `${current} ${sentence}` : sentence
      if (current && combined.trim().split(/\s+/).length > maxWords) {
        chunks.push(current.trim())
        current = sentence
      } else {
        current = combined
      }
    }
    if (current.trim()) chunks.push(current.trim())
    return chunks
  }

  async function speak(text: string) {
    if (!ttsRef.current) return
    stopCurrentAudio()
    const voice = VOICES[voiceIndexRef.current]

    // Split into paragraphs, generate audio per paragraph (each may be sub-split
    // to stay under Kokoro's token cap), then track cumulative durations for highlight.
    const paragraphs = (text.includes('\n')
      ? text.split(/\n/)
      : text.split(/(?<=\. )/)
    ).map(s => s.trim()).filter(Boolean)
    if (paragraphs.length === 0) return

    const paraAudios: Float32Array[] = []
    for (const para of paragraphs) {
      const chunks = splitIntoChunks(para, 50)
      const parts: Float32Array[] = []
      for (const chunk of chunks) {
        const { audio } = await ttsRef.current.generate(chunk, { voice })
        parts.push(audio as Float32Array)
      }
      const len = parts.reduce((n, p) => n + p.length, 0)
      const paraAudio = new Float32Array(len)
      let off = 0
      for (const p of parts) { paraAudio.set(p, off); off += p.length }
      paraAudios.push(paraAudio)
    }

    // Cumulative end-times per paragraph (seconds, sampleRate = 24000)
    const cumulative: number[] = []
    let acc = 0
    for (const pa of paraAudios) { acc += pa.length / 24000; cumulative.push(acc) }
    paraCumulativeRef.current = cumulative

    // Concatenate all paragraphs into one buffer
    const totalLength = paraAudios.reduce((n, p) => n + p.length, 0)
    const audio = new Float32Array(totalLength)
    let offset = 0
    for (const pa of paraAudios) { audio.set(pa, offset); offset += pa.length }

    const ctx = new AudioContext()
    const buffer = ctx.createBuffer(1, audio.length, 24000)
    buffer.copyToChannel(audio as Float32Array<ArrayBuffer>, 0)

    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.connect(ctx.destination)

    currentSrcRef.current  = src
    currentPlayCtxRef.current = ctx
    playStartRef.current   = ctx.currentTime
    playDurationRef.current = buffer.duration

    src.start()
    setIsPlaying(true)
    setIsAudioActive(true)

    return new Promise<void>((resolve) => {
      src.addEventListener('ended', () => {
        currentSrcRef.current = null
        setIsPlaying(false)
        setIsAudioActive(false)
        resolve()
      })
    })
  }

  // ── Audio controls (exposed) ──────────────────────────────────────────────
  const pauseAudio = useCallback(() => {
    if (!currentPlayCtxRef.current || currentPlayCtxRef.current.state !== 'running') return
    currentPlayCtxRef.current.suspend()
    setIsPlaying(false)
  }, [])

  const resumeAudio = useCallback(() => {
    if (!currentPlayCtxRef.current || currentPlayCtxRef.current.state !== 'suspended') return
    currentPlayCtxRef.current.resume()
    setIsPlaying(true)
  }, [])

  const stopAudio = useCallback(() => {
    stopCurrentAudio()
  }, [])

  const speakText = useCallback((text: string) => {
    speak(text).catch(console.error)
  }, [])

  // ── Server chat ───────────────────────────────────────────────────────────
  // Not useCallback — always reads the latest historyRef and modeRef
  async function sendToServer(history: Message[], pastedAttachments?: PastedAttachment[]): Promise<string> {
    const body: Record<string, unknown> = {
      messages: history,
      mode: modeRef.current,
      model: modelRef.current,
      personality: personalityRef.current,
    }
    if (contextFileRef.current) body.fileContext = contextFileRef.current
    if (pastedAttachments?.length) body.pastedAttachments = pastedAttachments
    const res = await fetch('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const { reply, error } = await res.json()
    if (error) throw new Error(error)
    return reply as string
  }

  // respond is a ref so it's always current, but stable for callers
  const respondRef = useRef(async (text: string, withSpeech = true, pastedAttachments?: PastedAttachment[]) => {
    setIsProcessing(true)
    const history = pushMessage({ role: 'user', content: text })
    try {
      const reply = await sendToServer(history, pastedAttachments)
      await pushAnimatedMessage(reply)
      setIsProcessing(false)
      if (withSpeech) await speak(reply)
    } catch (e) {
      console.error('[betty] respond error:', e)
    }
    setIsProcessing(false)
  })

  // Keep the ref body up-to-date every render so it closes over the latest speak/sendToServer
  respondRef.current = async (text: string, withSpeech = true, pastedAttachments?: PastedAttachment[]) => {
    setIsProcessing(true)
    const history = pushMessage({ role: 'user', content: text })
    try {
      const reply = await sendToServer(history, pastedAttachments)
      await pushAnimatedMessage(reply)
      setIsProcessing(false)
      if (withSpeech) await speak(reply)
    } catch (e) {
      console.error('[betty] respond error:', e)
    }
    setIsProcessing(false)
  }

  const respond = useCallback((text: string, withSpeech?: boolean, pastedAttachments?: PastedAttachment[]) => {
    return respondRef.current(text, withSpeech, pastedAttachments)
  }, [])

  const clearHistory = useCallback(() => {
    historyRef.current = []
    setMessages([])
  }, [])

  // ── Recording ─────────────────────────────────────────────────────────────
  async function handleRecordingStop() {
    const chunks = [...audioChunksRef.current]
    audioChunksRef.current = []
    if (!audioCtxRef.current || !transcriberRef.current || chunks.length === 0) return
    const blob = new Blob(chunks)
    const arrayBuffer = await blob.arrayBuffer()
    const decoded = await audioCtxRef.current.decodeAudioData(arrayBuffer)
    const { text } = await transcriberRef.current(decoded.getChannelData(0))
    await respondRef.current(text, true)
  }

  const startRecording = useCallback(async () => {
    if (recorderRef.current?.state === 'recording') return
    audioChunksRef.current = []
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    streamRef.current = stream
    const recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (e) => audioChunksRef.current.push(e.data)
    recorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop())
      streamRef.current = null
      handleRecordingStop()
    }
    recorderRef.current = recorder
    recorder.start()
    setIsRecording(true)
  }, [])

  const stopRecording = useCallback(() => {
    if (!recorderRef.current || recorderRef.current.state !== 'recording') return
    recorderRef.current.stop()
    setIsRecording(false)
  }, [])

  const setVoiceIndex = useCallback((i: number) => {
    setVoiceIndexState(i)
    const vpm = store<Record<string, string>>('betty_voice_per_mode', {})
    vpm[modeRef.current] = VOICES[i]
    storeSave('betty_voice_per_mode', vpm)
  }, [])

  const setMode = useCallback((m: string) => {
    setModeState(m)
    storeSave('betty_mode', m)
    const vpm = store<Record<string, string>>('betty_voice_per_mode', {})
    const idx = VOICES.indexOf(vpm[m] ?? 'af_sarah')
    setVoiceIndexState(idx === -1 ? 0 : idx)
  }, [])

  const setModel = useCallback((m: LLMModel) => {
    setModelState(m)
    storeSave('betty_model', m)
  }, [])

  const setPersonality = useCallback((p: Personality) => {
    setPersonalityState(p)
    storeSave('betty_personality', p)
  }, [])

  // ── Init ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false

    async function init() {
      const { pipeline } = await import('@huggingface/transformers')
      if (cancelled) return

      const transcriber = await pipeline(
        'automatic-speech-recognition',
        'onnx-community/whisper-tiny.en',
        {
          device: 'webgpu' as const,
          dtype: { encoder_model: 'fp32' as const, decoder_model_merged: 'fp32' as const },
          progress_callback: ({ status, progress }: { status: string; progress?: number }) => {
            if (status === 'downloading' && progress != null)
              setLoadProgress(p => ({ ...p, stt: progress }))
            else if (status === 'loading')
              setLoadProgress(p => ({ ...p, stt: 99 }))
          },
        }
      )
      if (cancelled) return
      transcriberRef.current = transcriber as unknown as (audio: Float32Array) => Promise<{ text: string }>
      setLoadProgress(p => ({ ...p, stt: 100 }))

      const { KokoroTTS } = await import('kokoro-js')
      if (cancelled) return

      const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-ONNX', {
        dtype: 'fp32',
        device: 'webgpu',
        progress_callback: ({ status, progress }: { status: string; progress?: number }) => {
          if (status === 'downloading' && progress != null)
            setLoadProgress(p => ({ ...p, tts: progress }))
          else if (status === 'loading')
            setLoadProgress(p => ({ ...p, tts: 99 }))
        },
      })
      if (cancelled) return
      ttsRef.current = tts as typeof ttsRef.current
      setLoadProgress(p => ({ ...p, tts: 100 }))

      const modesRes = await fetch('/modes').catch(() => null)
      if (!cancelled && modesRes?.ok) setModes(await modesRes.json())

      const modelsRes = await fetch('/api/models').catch(() => null)
      if (!cancelled && modelsRes?.ok) {
        const fetched: string[] = await modelsRes.json()
        setModels(fetched)
        // use stored model if still installed, else fall back to first
        const stored = store<string>('betty_model', '')
        const valid  = fetched.includes(stored) ? stored : (fetched[0] ?? '')
        setModelState(valid)
        modelRef.current = valid
      }

      audioCtxRef.current = new AudioContext({ sampleRate: 16000 })
      setIsLoading(false)
    }

    init().catch(console.error)
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return {
    messages,
    isLoading,
    loadProgress,
    isProcessing,
    isRecording,
    isPlaying,
    isAudioActive,
    audioRefs: { ctx: currentPlayCtxRef, start: playStartRef, duration: playDurationRef, paraCumulative: paraCumulativeRef },
    voiceIndex,
    mode,
    modes,
    models,
    model,
    personality,
    contextFile,
    respond,
    respondSilent: (text: string, pastedAttachments?: PastedAttachment[]) => respondRef.current(text, false, pastedAttachments),
    speakText,
    pauseAudio,
    resumeAudio,
    stopAudio,
    clearHistory,
    startRecording,
    stopRecording,
    setVoiceIndex,
    setMode,
    setModel,
    setPersonality,
    setContextFile,
  }
}
