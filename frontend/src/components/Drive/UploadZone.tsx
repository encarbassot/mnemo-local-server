import { useRef, useState } from 'react'
import { driveApi } from '../../api/drive'
import styles from './UploadZone.module.css'

interface UploadProgress {
  name: string
  pct: number
}

interface UploadZoneProps {
  currentPath: string
  onComplete: () => void
}

export function UploadZone({ currentPath, onComplete }: UploadZoneProps) {
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState<UploadProgress[]>([])
  const [uploading, setUploading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  function updateProgress(name: string, pct: number) {
    setProgress(prev => {
      const idx = prev.findIndex(p => p.name === name)
      if (idx === -1) return [...prev, { name, pct }]
      const next = [...prev]
      next[idx] = { name, pct }
      return next
    })
  }

  async function handleFiles(files: FileList | File[]) {
    const arr = Array.from(files)
    if (!arr.length) return
    setUploading(true)
    setProgress(arr.map(f => ({ name: f.name, pct: 0 })))
    try {
      await driveApi.upload(currentPath, arr, updateProgress)
      onComplete()
    } catch (e) {
      console.error('[upload]', e)
    } finally {
      setUploading(false)
      setProgress([])
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files)
  }

  return (
    <div
      className={`${styles.zone} ${dragging ? styles.zoneDragging : ''}`}
      onDragOver={e => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onClick={() => !uploading && inputRef.current?.click()}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        className={styles.hidden}
        onChange={e => e.target.files && handleFiles(e.target.files)}
      />

      {uploading ? (
        <div className={styles.progressList}>
          {progress.map(p => (
            <div key={p.name} className={styles.progressItem}>
              <span className={styles.progressName}>{p.name}</span>
              <div className={styles.progressTrack}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${p.pct}%` }}
                />
              </div>
              <span className={styles.progressPct}>{p.pct}%</span>
            </div>
          ))}
        </div>
      ) : (
        <span className={styles.hint}>
          {dragging ? 'drop to upload' : 'drop files here or click to select'}
        </span>
      )}
    </div>
  )
}
