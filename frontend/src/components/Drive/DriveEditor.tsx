import { useEffect, useRef, useState } from 'react'
import { driveApi } from '../../api/drive'
import type { FileContext } from '../../hooks/useBetty'
import styles from './DriveEditor.module.css'

// ── Helpers ───────────────────────────────────────────────────────────────────

const TEXT_EXTS = new Set([
  'txt', 'md', 'markdown', 'json', 'yaml', 'yml', 'toml', 'ini', 'env',
  'js', 'ts', 'jsx', 'tsx', 'mjs', 'cjs',
  'html', 'htm', 'css', 'scss', 'less',
  'py', 'rb', 'rs', 'go', 'java', 'c', 'cpp', 'h', 'hpp', 'cs',
  'sh', 'bash', 'zsh', 'fish',
  'xml', 'svg', 'csv', 'log',
])

export function isTextFile(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return TEXT_EXTS.has(ext)
}

// ── Component ─────────────────────────────────────────────────────────────────

interface DriveEditorProps {
  filePath: string
  onClose: () => void
  onSetContextFile?: (f: FileContext | null) => void
  contextFilePath?: string | null
}

export function DriveEditor({ filePath, onClose, onSetContextFile, contextFilePath }: DriveEditorProps) {
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const fileName = filePath.split('/').pop() ?? filePath
  const isContext = contextFilePath === filePath

  useEffect(() => {
    setLoading(true)
    setError(null)
    driveApi.readFile(filePath)
      .then(text => { setContent(text); setDirty(false) })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [filePath])

  useEffect(() => {
    if (!loading) requestAnimationFrame(() => textareaRef.current?.focus())
  }, [loading])

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await driveApi.saveFile(filePath, content)
      setDirty(false)
      if (isContext) onSetContextFile?.({ path: filePath, content })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'save failed')
    } finally {
      setSaving(false)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') {
      e.preventDefault()
      save()
    }
    if (e.key === 'Escape') onClose()
  }

  function toggleContext() {
    if (isContext) {
      onSetContextFile?.(null)
    } else {
      onSetContextFile?.({ path: filePath, content })
    }
  }

  return (
    <div className={styles.overlay} onKeyDown={handleKeyDown}>
      <div className={styles.editor}>

        <div className={styles.header}>
          <span className={styles.fileName}>{fileName}</span>
          <span className={styles.headerActions}>
            {dirty && <span className={styles.unsaved}>unsaved</span>}
            {error && <span className={styles.error}>{error}</span>}
            {onSetContextFile && (
              <button
                className={`${styles.btn} ${isContext ? styles.btnActive : ''}`}
                onClick={toggleContext}
                title={isContext ? 'Remove from context' : 'Set as Betty context'}
              >
                {isContext ? '📄 in context' : '📄 set context'}
              </button>
            )}
            <button
              className={styles.btn}
              onClick={save}
              disabled={saving || !dirty}
              title="Save (⌘S)"
            >
              {saving ? 'saving…' : 'save'}
            </button>
            <button className={styles.closeBtn} onClick={onClose} title="Close">✕</button>
          </span>
        </div>

        <div className={styles.body}>
          {loading ? (
            <div className={styles.status}>loading…</div>
          ) : (
            <textarea
              ref={textareaRef}
              className={styles.textarea}
              value={content}
              onChange={e => { setContent(e.target.value); setDirty(true) }}
              spellCheck={false}
            />
          )}
        </div>

      </div>
    </div>
  )
}
