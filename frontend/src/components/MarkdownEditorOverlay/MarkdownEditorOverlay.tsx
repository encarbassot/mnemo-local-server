import { useEffect, useState } from 'react'
import { TextEditor } from '@elio/components/elio-inputs/TextEditor'
import styles from './MarkdownEditorOverlay.module.css'

interface MarkdownEditorOverlayProps {
  filename: string
  onClose: () => void
}

export function MarkdownEditorOverlay({ filename, onClose }: MarkdownEditorOverlayProps) {
  const [content, setContent] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch(`/api/files/${encodeURIComponent(filename)}`)
      .then(r => r.text())
      .then(text => { setContent(text); setLoaded(true) })
      .catch(console.error)
  }, [filename])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleSave() {
    setSaving(true)
    try {
      await fetch(`/api/files/${encodeURIComponent(filename)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      })
      onClose()
    } catch (e) {
      console.error('[overlay] save failed:', e)
    }
    setSaving(false)
  }

  const title = filename.replace(/\.md$/, '')

  return (
    <div className={styles.backdrop} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className={styles.panel}>
        <div className={styles.header}>
          <span className={styles.title}>{title}</span>
          <div className={styles.actions}>
            <button className={styles.saveBtn} onClick={handleSave} disabled={saving}>
              {saving ? 'saving...' : 'save'}
            </button>
            <button className={styles.closeBtn} onClick={onClose} aria-label="Close">×</button>
          </div>
        </div>
        <div className={styles.body}>
          {loaded && (
            <TextEditor
              value={content}
              onChange={setContent}
              autoFocus
              placeholder="start writing..."
            />
          )}
        </div>
      </div>
    </div>
  )
}
