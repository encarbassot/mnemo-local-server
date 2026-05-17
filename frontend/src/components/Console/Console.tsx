import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import type { Message, LoadProgress, AudioRefs, LLMModel, Personality, FileContext, PastedAttachment } from '../../hooks/useBetty'
import { PERSONALITIES } from '../../hooks/useBetty'
import { TextEditor } from '@elio/components/elio-inputs/TextEditor'
import { InputDropdown } from '@elio/components/elio-inputs/InputDropdown'
import styles from './Console.module.css'
import { createTTSBlock } from './ttsBlock'

const BAR_WIDTH = 20

function bar(pct: number) {
  const filled = Math.round((pct / 100) * BAR_WIDTH)
  return '█'.repeat(filled) + '░'.repeat(BAR_WIDTH - filled)
}

function parseFileUpdate(content: string): { text: string; fileContent: string | null } {
  const match = content.match(/<file-update>([\s\S]*?)<\/file-update>/)
  if (!match) return { text: content, fileContent: null }
  const text = content.replace(/<file-update>[\s\S]*?<\/file-update>/, '').trim()
  return { text, fileContent: match[1].trim() }
}

interface ContextData {
  base: string
  mode: { name: string; content: string }
}

interface ConsoleProps {
  messages: Message[]
  isProcessing: boolean
  isLoading: boolean
  loadProgress: LoadProgress
  isRecording: boolean
  isPlaying: boolean
  isAudioActive: boolean
  audioRefs: AudioRefs
  model: LLMModel
  personality: Personality
  models: string[]
  mode: string
  onSubmit: (text: string, pastedAttachments?: PastedAttachment[]) => void
  onSubmitWithSpeech: (text: string, pastedAttachments?: PastedAttachment[]) => void
  onRecordStart: () => void
  onRecordStop: () => void
  onSpeakMessage: (text: string) => void
  onPauseAudio: () => void
  onResumeAudio: () => void
  onStopAudio: () => void
  onClearHistory: () => void
  onModelChange: (m: LLMModel) => void
  onPersonalityChange: (p: Personality) => void
  contextFile?: FileContext | null
  onApplyFileUpdate?: (content: string) => void
  onClearContext?: () => void
}

interface PasteItem extends PastedAttachment {
  id: number
}

export function Console({
  messages,
  isProcessing,
  isLoading,
  loadProgress,
  isRecording,
  isPlaying,
  isAudioActive,
  audioRefs,
  model,
  personality,
  models,
  mode,
  onSubmit,
  onSubmitWithSpeech,
  onRecordStart,
  onRecordStop,
  onSpeakMessage,
  onPauseAudio,
  onResumeAudio,
  onStopAudio,
  onClearHistory,
  onModelChange,
  onPersonalityChange,
  contextFile,
  onApplyFileUpdate,
  onClearContext,
}: ConsoleProps) {
  const logRef        = useRef<HTMLDivElement>(null)
  const fillRef       = useRef<HTMLDivElement>(null)
  const [inputVal, setInputVal]           = useState('')
  const [speakingIdx, setSpeakingIdx]     = useState<number | null>(null)
  const [activeParaIdx, setActiveParaIdx] = useState<number>(0)
  const [cogOpen, setCogOpen]             = useState(false)
  const [contextData, setContextData]     = useState<ContextData | null>(null)
  const [ctxLoading, setCtxLoading]       = useState(false)
  const [expandedSection, setExpandedSection] = useState<'base' | 'mode' | 'file' | null>(null)
  const [pastes, setPastes]               = useState<PasteItem[]>([])
  const [nextPasteNumber, setNextPasteNumber] = useState(1)
  const [openPasteId, setOpenPasteId]     = useState<number | null>(null)

  const ttsExtension = useMemo(() => createTTSBlock(onSpeakMessage), [onSpeakMessage])

  const fetchContext = useCallback(() => {
    setCtxLoading(true)
    fetch(`/api/context?mode=${encodeURIComponent(mode)}`)
      .then(r => r.json())
      .then(data => setContextData(data))
      .catch(() => {})
      .finally(() => setCtxLoading(false))
  }, [mode])

  useEffect(() => {
    if (cogOpen) fetchContext()
  }, [cogOpen, fetchContext])

  // Clear speaking index when audio stops
  useEffect(() => {
    if (!isAudioActive) { setSpeakingIdx(null); setActiveParaIdx(0) }
  }, [isAudioActive])

  // Auto-set speakingIdx for respond+speak (no manual click)
  useEffect(() => {
    if (isAudioActive && speakingIdx === null) {
      const idx = messages.reduceRight((found, m, i) => found === -1 && m.role === 'assistant' ? i : found, -1)
      if (idx !== -1) setSpeakingIdx(idx)
    }
  }, [isAudioActive, speakingIdx, messages])

  // Drive progress bar via RAF — direct DOM mutation, no React state
  useEffect(() => {
    if (!isAudioActive) return
    let rafId: number
    const tick = () => {
      const ctx = audioRefs.ctx.current
      if (ctx) {
        const elapsed  = ctx.currentTime - audioRefs.start.current
        const progress = Math.min(elapsed / audioRefs.duration.current, 1)
        if (fillRef.current) fillRef.current.style.width = `${progress * 100}%`

        const cumul = audioRefs.paraCumulative.current
        if (cumul.length > 0) {
          const idx = cumul.findIndex(t => elapsed < t)
          setActiveParaIdx(idx === -1 ? cumul.length - 1 : idx)
        }
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isAudioActive, audioRefs])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [messages, isProcessing])

  function handleSpeak(text: string, idx: number) {
    setSpeakingIdx(idx)
    onSpeakMessage(text)
  }

  function handleStop(idx: number) {
    onStopAudio()
    setSpeakingIdx(null)
    // reset fill
    if (fillRef.current) fillRef.current.style.width = '0%'
  }

  function handlePaste(e: React.ClipboardEvent<HTMLElement>) {
    const pastedText = e.clipboardData.getData('text/plain')
    if (!pastedText.trim()) return
    e.preventDefault()

    setNextPasteNumber(n => {
      const next: PasteItem = {
        id: Date.now() + n,
        name: `Paste #${n}`,
        content: pastedText,
      }
      setPastes(prev => [...prev, next])
      return n + 1
    })
  }

  function send(withSpeech: boolean) {
    const text = inputVal.trim()
    if (!text && pastes.length === 0) return

    const payload = pastes.map(({ name, content }) => ({ name, content }))
    const messageText = text || 'Please use the attached paste snippets as context.'
    setInputVal('')
    setPastes([])
    setOpenPasteId(null)
    withSpeech ? onSubmitWithSpeech(messageText, payload) : onSubmit(messageText, payload)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault()
      setInputVal(v => v + '\n')
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      send(e.metaKey || e.ctrlKey)
    }
  }

  function handleEditorKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      send(e.shiftKey)
    }
  }

  const isMultiline = inputVal.includes('\n')
  const hasText     = inputVal.trim().length > 0
  const hasPayload  = hasText || pastes.length > 0
  const disabled    = isLoading || isProcessing
  const openPaste   = pastes.find(p => p.id === openPasteId) ?? null

  return (
    <div className={styles.console}>

      {/* ── Loading bars ───────────────────────────────────────────────────── */}
      {isLoading && (
        <div className={styles.loading}>
          <div className={styles.barRow}>
            <span className={styles.barLabel}>STT</span>
            <span className={styles.bar}>{bar(loadProgress.stt)}</span>
            <span className={styles.barPct}>{String(Math.round(loadProgress.stt)).padStart(3)}%</span>
          </div>
          <div className={styles.barRow}>
            <span className={styles.barLabel}>TTS</span>
            <span className={styles.bar}>{bar(loadProgress.tts)}</span>
            <span className={styles.barPct}>{String(Math.round(loadProgress.tts)).padStart(3)}%</span>
          </div>
        </div>
      )}

      {/* ── Message log ────────────────────────────────────────────────────── */}
      {messages.length > 0 && (
        <div className={styles.logHeader}>
          <span className={styles.logCount}>{messages.length} message{messages.length !== 1 ? 's' : ''}</span>
          <button className={styles.clearBtn} onClick={onClearHistory} title="Clear conversation">
            clear
          </button>
        </div>
      )}
      <div className={styles.log} ref={logRef}>
        {messages.map((m, i) => {
          const isThisSpeaking = speakingIdx === i
          const { text: displayText, fileContent } = m.role === 'assistant'
            ? parseFileUpdate(m.content)
            : { text: m.content, fileContent: null }
          return (
            <div key={i} className={styles.line}>
              <span className={styles.lineText}>
                <span className={styles.role}>{m.role === 'user' ? 'you' : 'betty'}</span>
                <span className={styles.sep}>: </span>
                <span className={styles.content}>
                {isThisSpeaking
                  ? (displayText.includes('\n')
                      ? displayText.split(/\n/)
                      : displayText.split(/(?<=\. )/)
                    ).map((para, pi) => (
                      <span
                        key={pi}
                        className={`${styles.para} ${activeParaIdx === pi ? styles.paraActive : ''}`}
                      >
                        {para}
                      </span>
                    ))
                  : displayText
                }
              </span>
              </span>
              {fileContent && onApplyFileUpdate && (
                <button
                  className={styles.applyBtn}
                  onClick={() => onApplyFileUpdate(fileContent)}
                  title="Apply changes to file"
                >
                  apply to {contextFile?.path.split('/').pop() ?? 'file'}
                </button>
              )}
              <span className={`${styles.actions} ${isThisSpeaking ? styles.actionsVisible : ''}`}>
                <button
                  className={styles.actionBtn}
                  onClick={() => navigator.clipboard.writeText(m.content)}
                  title="Copy"
                >
                  <CopyIcon />
                </button>
                {m.role === 'assistant' && (
                  <button
                    className={`${styles.actionBtn} ${isThisSpeaking ? styles.actionBtnActive : ''}`}
                    onClick={() => isThisSpeaking ? handleStop(i) : handleSpeak(m.content, i)}
                    title={isThisSpeaking ? 'Stop' : 'Speak'}
                  >
                    <SpeakIcon />
                  </button>
                )}
              </span>
            </div>
          )
        })}
        {isProcessing && (
          <div className={styles.line}>
            <span className={styles.lineText}>
              <span className={styles.role}>betty</span>
              <span className={styles.sep}>: </span>
              <span className={styles.cursor}>▋</span>
            </span>
          </div>
        )}
      </div>

      {/* ── Audio footer ───────────────────────────────────────────────────── */}
      {isAudioActive && (
        <div className={styles.audioFooter}>
          <span className={styles.audioTrack}>
            <span ref={fillRef} className={styles.audioFill} />
          </span>
          <button
            className={styles.audioBtn}
            onClick={isPlaying ? onPauseAudio : onResumeAudio}
            aria-label={isPlaying ? 'pause' : 'resume'}
          >
            {isPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            className={styles.audioBtn}
            onClick={() => speakingIdx !== null && handleStop(speakingIdx)}
            aria-label="stop"
          >
            <CloseIcon />
          </button>
        </div>
      )}

      {/* ── Input row ──────────────────────────────────────────────────────── */}
      {isMultiline ? (
        <div className={styles.editorArea}>
          <div
            className={styles.editorWrap}
            onKeyDown={handleEditorKeyDown}
            onPasteCapture={handlePaste}
          >
            <TextEditor
              value={inputVal}
              onChange={setInputVal}
              autoFocus
              placeholder="write your message..."
              cmExtensions={[ttsExtension]}
            />
          </div>
          <div className={styles.editorFooter}>
            <span className={styles.editorHint}>⌘↩ send · ⌘⇧↩ send + speak</span>
            <div className={styles.sendGroup}>
              <button
                className={`${styles.btn} ${styles.sendBtn}`}
                onClick={() => send(false)}
                disabled={disabled}
                title="Send  (⌘ Enter)"
              >
                <SendIcon />
              </button>
              <button
                className={`${styles.btn} ${styles.speakBtn}`}
                onClick={() => send(true)}
                disabled={disabled}
                title="Send + speak  (⌘ ⇧ Enter)"
              >
                <VoiceSendIcon />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className={`${styles.inputRow} ${isRecording ? styles.recording : ''}`}>
          <input
            className={styles.input}
            type="text"
            value={inputVal}
            onChange={e => setInputVal(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            disabled={disabled || isRecording}
            placeholder={isRecording ? 'recording...' : isProcessing ? 'thinking...' : 'message  (⇧↩ for markdown)'}
            autoComplete="off"
          />

          {hasPayload ? (
            <div className={styles.sendGroup}>
              <button
                className={`${styles.btn} ${styles.sendBtn}`}
                onClick={() => send(false)}
                disabled={disabled}
                title="Send  (Enter)"
              >
                <SendIcon />
              </button>
              <button
                className={`${styles.btn} ${styles.speakBtn}`}
                onClick={() => send(true)}
                disabled={disabled}
                title="Send + speak  (⌘ Enter)"
              >
                <VoiceSendIcon />
              </button>
            </div>
          ) : (
            <button
              className={`${styles.btn} ${isRecording ? styles.stopBtn : styles.micBtn}`}
              onClick={isRecording ? onRecordStop : onRecordStart}
              disabled={disabled}
              aria-label={isRecording ? 'stop recording' : 'record'}
            >
              {isRecording ? <StopIcon /> : <MicIcon />}
            </button>
          )}
        </div>
      )}

      {pastes.length > 0 && (
        <div className={styles.pasteBar}>
          {pastes.map(paste => (
            <div key={paste.id} className={styles.pasteChip}>
              <button
                className={styles.pasteLink}
                onClick={() => setOpenPasteId(paste.id)}
                title={`Open ${paste.name}`}
              >
                {paste.name}
              </button>
              <button
                className={styles.pasteRemove}
                onClick={() => {
                  setPastes(prev => prev.filter(p => p.id !== paste.id))
                  setOpenPasteId(current => current === paste.id ? null : current)
                }}
                title={`Remove ${paste.name}`}
              >
                x
              </button>
            </div>
          ))}
        </div>
      )}

      {openPaste && (
        <div className={styles.pasteModalBackdrop} onClick={() => setOpenPasteId(null)}>
          <div className={styles.pasteModal} onClick={e => e.stopPropagation()}>
            <div className={styles.pasteModalHeader}>
              <span>{openPaste.name}</span>
              <button
                className={styles.pasteModalClose}
                onClick={() => setOpenPasteId(null)}
                title="Close"
              >
                x
              </button>
            </div>
            <pre className={styles.pasteModalBody}>{openPaste.content}</pre>
          </div>
        </div>
      )}

      {/* ── Context pill ───────────────────────────────────────────────────── */}
      {contextFile && (
        <div className={styles.contextPill}>
          <span className={styles.contextPillName}>📄 {contextFile.path.split('/').pop()}</span>
          <button className={styles.contextPillClose} onClick={onClearContext} title="Remove context">✕</button>
        </div>
      )}

      {/* ── Cog panel (collapsible) ─────────────────────────────────────────── */}
      {cogOpen && (
        <div className={styles.cogPanel}>
          <div className={styles.cogConfigSection}>
            <div className={styles.configItem}>
              <span className={styles.configLabel}>model:</span>
              <InputDropdown
                direction="up"
                className={styles.compactSelect}
                value={model}
                onChange={v => v && onModelChange(v as LLMModel)}
                options={models.map(m => ({ value: m, label: m }))}
              />
            </div>
            <div className={styles.configItem}>
              <span className={styles.configLabel}>personality:</span>
              <InputDropdown
                direction="up"
                searchable
                className={styles.compactSelect}
                value={personality}
                onChange={v => v && onPersonalityChange(v as Personality)}
                options={PERSONALITIES.map(p => ({ value: p, label: p }))}
              />
            </div>
          </div>
          <div className={styles.cogDivider} />
          <div className={styles.ctxSection}>
            <div className={styles.ctxTitle}>context</div>
            <div className={styles.ctxRow}>
              <span className={styles.ctxKey}>messages</span>
              <span className={styles.ctxVal}>{messages.length}</span>
            </div>
            {ctxLoading ? (
              <div className={styles.ctxVal}>loading...</div>
            ) : (
              <>
                <CtxExpandable
                  label="base.md"
                  content={contextData?.base}
                  expanded={expandedSection === 'base'}
                  onToggle={() => setExpandedSection(v => v === 'base' ? null : 'base')}
                />
                <CtxExpandable
                  label={`${mode}.md`}
                  content={contextData?.mode.content || '(empty)'}
                  expanded={expandedSection === 'mode'}
                  onToggle={() => setExpandedSection(v => v === 'mode' ? null : 'mode')}
                />
                {contextFile && (
                  <CtxExpandable
                    label={`file: ${contextFile.path.split('/').pop()}`}
                    content={
                      contextFile.content.length > 3000
                        ? contextFile.content.slice(0, 3000) + '\n...'
                        : contextFile.content
                    }
                    expanded={expandedSection === 'file'}
                    onToggle={() => setExpandedSection(v => v === 'file' ? null : 'file')}
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Footer bar ──────────────────────────────────────────────────────── */}
      <div className={styles.footerBar}>
        <button
          className={`${styles.cogBtn} ${cogOpen ? styles.cogBtnActive : ''}`}
          onClick={() => setCogOpen(v => !v)}
          title="Settings & context"
        >
          <CogIcon />
        </button>
      </div>
    </div>
  )
}

// ── Icons ─────────────────────────────────────────────────────────────────────

function CtxExpandable({
  label,
  content,
  expanded,
  onToggle,
}: {
  label: string
  content: string | undefined
  expanded: boolean
  onToggle: () => void
}) {
  return (
    <div className={styles.ctxExpandable}>
      <button className={styles.ctxExpandBtn} onClick={onToggle}>
        <span className={styles.ctxKey}>{label}</span>
        <span className={styles.ctxChevron}>{expanded ? '▾' : '▸'}</span>
      </button>
      {expanded && (
        <pre className={styles.ctxContent}>{content ?? '(loading...)'}</pre>
      )}
    </div>
  )
}

function CogIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0" />
      <line x1="12" y1="19" x2="12" y2="22" />
      <line x1="8" y1="22" x2="16" y2="22" />
    </svg>
  )
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="19" x2="12" y2="5" />
      <polyline points="5 12 12 5 19 12" />
    </svg>
  )
}

function VoiceSendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  )
}

function StopIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <rect x="6" y="6" width="12" height="12" rx="1" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

function SpeakIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    </svg>
  )
}
