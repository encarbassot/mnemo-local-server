import { useEffect, useState, useRef } from 'react'
import { driveApi, type FileEntry } from '../../api/drive'
import type { FileContext } from '../../hooks/useBetty'
import { FileGrid } from './FileGrid'
import { UploadZone } from './UploadZone'
import { DriveEditor } from './DriveEditor'
import styles from './Drive.module.css'

const DRIVE_DRAG_MIME = 'application/x-yggdrasil-drive-item'

interface DriveDragData {
  name: string
  fromDir: string
  isDir: boolean
}

export type { DriveDragData }

interface DriveProps {
  onSetContextFile?: (f: FileContext | null) => void
  contextFilePath?: string | null
}

interface SummaryPreview {
  path: string
  summary: string
  generatedAt: string
}

export function Drive({ onSetContextFile, contextFilePath }: DriveProps) {
  const [currentPath, setCurrentPath] = useState('')
  const [files, setFiles] = useState<FileEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploadVisible, setUploadVisible] = useState(false)
  const [mkdirPrompt, setMkdirPrompt] = useState(false)
  const [newTextPrompt, setNewTextPrompt] = useState(false)
  const [editingFile, setEditingFile] = useState<string | null>(null)
  const [contentDropActive, setContentDropActive] = useState(false)
  const [crumbDropTarget, setCrumbDropTarget] = useState<string | null>(null)
  const [draggedItem, setDraggedItem] = useState<DriveDragData | null>(null)
  const [summaryPreview, setSummaryPreview] = useState<SummaryPreview | null>(null)
  const mkdirInputRef = useRef<HTMLInputElement>(null)
  const newTextInputRef = useRef<HTMLInputElement>(null)

  function hasExternalFiles(dt: DataTransfer) {
    return Array.from(dt.types).includes('Files')
  }

  function parseDriveDragData(dt: DataTransfer): DriveDragData | null {
    if (draggedItem) return draggedItem
    const raw = dt.getData(DRIVE_DRAG_MIME)
    if (!raw) return null
    try {
      return JSON.parse(raw) as DriveDragData
    } catch {
      return null
    }
  }

  async function refresh() {
    setLoading(true)
    setError(null)
    try {
      setFiles(await driveApi.list(currentPath))
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'failed to load')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh() }, [currentPath])

  function navigate(name: string) {
    setCurrentPath(p => p ? `${p}/${name}` : name)
  }

  function navigateTo(idx: number) {
    const parts = currentPath.split('/').filter(Boolean)
    setCurrentPath(parts.slice(0, idx + 1).join('/'))
  }

  async function handleDelete(name: string) {
    const filePath = currentPath ? `${currentPath}/${name}` : name
    await driveApi.delete(filePath)
    refresh()
  }

  async function handleRename(oldName: string, newName: string) {
    const from = currentPath ? `${currentPath}/${oldName}` : oldName
    const to   = currentPath ? `${currentPath}/${newName}` : newName
    await driveApi.rename(from, to)
    refresh()
  }

  async function handleMove(name: string, targetDir: string) {
    const from = currentPath ? `${currentPath}/${name}` : name
    const to = targetDir ? `${targetDir}/${name}` : name
    if (from === to) return
    if (targetDir === from || targetDir.startsWith(`${from}/`)) return
    await driveApi.rename(from, to)
    refresh()
  }

  function handleDownload(name: string) {
    driveApi.download(currentPath ? `${currentPath}/${name}` : name)
  }

  function handleEdit(name: string) {
    setEditingFile(currentPath ? `${currentPath}/${name}` : name)
  }

  async function handlePin(name: string) {
    const filePath = currentPath ? `${currentPath}/${name}` : name
    if (contextFilePath === filePath) {
      onSetContextFile?.(null)
      return
    }
    try {
      const content = await driveApi.readFile(filePath)
      onSetContextFile?.({ path: filePath, content })
    } catch (e) {
      console.error('[drive] pin failed:', e)
    }
  }

  async function handlePreviewSummary(name: string) {
    const filePath = currentPath ? `${currentPath}/${name}` : name
    try {
      const data = await driveApi.summarize(filePath)
      setSummaryPreview({
        path: data.path,
        summary: data.summary,
        generatedAt: data.generatedAt,
      })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'summary failed')
    }
  }

  async function handlePinSummary(name: string) {
    const filePath = currentPath ? `${currentPath}/${name}` : name
    try {
      const data = await driveApi.summarize(filePath)
      onSetContextFile?.({
        path: `${data.path} (llm-summary)`,
        content: data.summary,
      })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'summary failed')
    }
  }

  async function handleMkdir(e: React.FormEvent) {
    e.preventDefault()
    const name = mkdirInputRef.current?.value.trim()
    if (!name) return
    const newPath = currentPath ? `${currentPath}/${name}` : name
    await driveApi.mkdir(newPath)
    setMkdirPrompt(false)
    if (mkdirInputRef.current) mkdirInputRef.current.value = ''
    refresh()
  }

  async function handleCreateTextFile(e: React.FormEvent) {
    e.preventDefault()
    const rawName = newTextInputRef.current?.value.trim()
    if (!rawName) return
    const fileName = rawName.includes('.') ? rawName : `${rawName}.txt`
    const filePath = currentPath ? `${currentPath}/${fileName}` : fileName
    await driveApi.saveFile(filePath, '')
    setNewTextPrompt(false)
    if (newTextInputRef.current) newTextInputRef.current.value = ''
    refresh()
  }

  async function handleUploadDroppedFiles(filesToUpload: FileList | File[]) {
    const arr = Array.from(filesToUpload)
    if (!arr.length) return
    try {
      await driveApi.upload(currentPath, arr, () => {})
      refresh()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'upload failed')
    }
  }

  async function handleMoveFromDrop(data: DriveDragData, targetDir: string) {
    const from = data.fromDir ? `${data.fromDir}/${data.name}` : data.name
    const to = targetDir ? `${targetDir}/${data.name}` : data.name
    if (from === to) return
    if (data.isDir && (targetDir === from || targetDir.startsWith(`${from}/`))) return
    try {
      await driveApi.rename(from, to)
      refresh()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'move failed')
    } finally {
      setDraggedItem(null)
    }
  }

  async function handleContentDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setContentDropActive(false)

    const dragData = parseDriveDragData(e.dataTransfer)
    if (dragData) {
      await handleMoveFromDrop(dragData, currentPath)
      return
    }

    if (e.dataTransfer.files.length) {
      await handleUploadDroppedFiles(e.dataTransfer.files)
    }

    setDraggedItem(null)
  }

  const crumbs = currentPath.split('/').filter(Boolean)
  const crumbDropLabel = crumbDropTarget === null ? null : crumbDropTarget || 'drive'

  return (
    <div className={styles.drive}>
      {/* Toolbar */}
      <div className={styles.toolbar}>
        <div className={styles.breadcrumbs}>
          <span
            className={`${styles.crumb} ${crumbDropTarget === '' ? styles.crumbDropTarget : ''}`}
            onClick={() => setCurrentPath('')}
            onDragOver={e => {
              const dragData = parseDriveDragData(e.dataTransfer)
              if (!dragData) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              setCrumbDropTarget('')
            }}
            onDragLeave={e => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
              setCrumbDropTarget(prev => (prev === '' ? null : prev))
            }}
            onDrop={e => {
              e.preventDefault()
              const dragData = parseDriveDragData(e.dataTransfer)
              setCrumbDropTarget(null)
              if (!dragData) return
              void handleMoveFromDrop(dragData, '')
            }}
          >
            drive
          </span>
          {crumbs.map((seg, i) => (
            <span key={i}>
              <span className={styles.crumbSep}> / </span>
              <span
                className={`${styles.crumb} ${crumbDropTarget === crumbs.slice(0, i + 1).join('/') ? styles.crumbDropTarget : ''}`}
                onClick={() => navigateTo(i)}
                onDragOver={e => {
                  const dragData = parseDriveDragData(e.dataTransfer)
                  if (!dragData) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  setCrumbDropTarget(crumbs.slice(0, i + 1).join('/'))
                }}
                onDragLeave={e => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
                  setCrumbDropTarget(null)
                }}
                onDrop={e => {
                  e.preventDefault()
                  const dragData = parseDriveDragData(e.dataTransfer)
                  const target = crumbs.slice(0, i + 1).join('/')
                  setCrumbDropTarget(null)
                  if (!dragData) return
                  void handleMoveFromDrop(dragData, target)
                }}
              >
                {seg}
              </span>
            </span>
          ))}
          {draggedItem && crumbDropLabel !== null && (
            <span className={styles.crumbTooltip}>
              move to {crumbDropLabel}
            </span>
          )}
        </div>
        <div className={styles.actions}>
          {newTextPrompt ? (
            <form className={styles.mkdirForm} onSubmit={handleCreateTextFile}>
              <input
                ref={newTextInputRef}
                className={styles.mkdirInput}
                placeholder="file name (.txt)"
                autoFocus
                onKeyDown={e => e.key === 'Escape' && setNewTextPrompt(false)}
              />
              <button type="submit" className={styles.toolBtn}>ok</button>
              <button type="button" className={styles.toolBtn} onClick={() => setNewTextPrompt(false)}>✕</button>
            </form>
          ) : (
            <button className={styles.toolBtn} onClick={() => setNewTextPrompt(true)}>+ text</button>
          )}
          {mkdirPrompt ? (
            <form className={styles.mkdirForm} onSubmit={handleMkdir}>
              <input
                ref={mkdirInputRef}
                className={styles.mkdirInput}
                placeholder="folder name"
                autoFocus
                onKeyDown={e => e.key === 'Escape' && setMkdirPrompt(false)}
              />
              <button type="submit" className={styles.toolBtn}>ok</button>
              <button type="button" className={styles.toolBtn} onClick={() => setMkdirPrompt(false)}>✕</button>
            </form>
          ) : (
            <button className={styles.toolBtn} onClick={() => setMkdirPrompt(true)}>+ folder</button>
          )}
          <button
            className={`${styles.toolBtn} ${uploadVisible ? styles.toolBtnActive : ''}`}
            onClick={() => setUploadVisible(v => !v)}
          >
            upload
          </button>
        </div>
      </div>

      {/* Upload zone */}
      {uploadVisible && (
        <UploadZone
          currentPath={currentPath}
          onComplete={() => { setUploadVisible(false); refresh() }}
        />
      )}

      {/* File grid */}
      <div
        className={`${styles.content} ${contentDropActive ? styles.contentDropActive : ''}`}
        onDragOver={e => {
          const canDrop = !!parseDriveDragData(e.dataTransfer) || hasExternalFiles(e.dataTransfer)
          if (!canDrop) return
          e.preventDefault()
          e.dataTransfer.dropEffect = parseDriveDragData(e.dataTransfer) ? 'move' : 'copy'
          setContentDropActive(true)
        }}
        onDragLeave={e => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
          setContentDropActive(false)
        }}
        onDrop={e => { void handleContentDrop(e) }}
      >
        {loading && <div className={styles.status}>loading...</div>}
        {error  && <div className={styles.statusError}>{error}</div>}
        {!loading && !error && (
          <FileGrid
            files={files}
            currentPath={currentPath}
            draggedItem={draggedItem}
            onDragItemChange={setDraggedItem}
            onNavigate={navigate}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onRename={handleRename}
            onMove={handleMove}
            onDownload={handleDownload}
            onPin={onSetContextFile ? handlePin : undefined}
            onPreviewSummary={handlePreviewSummary}
            onPinSummary={onSetContextFile ? handlePinSummary : undefined}
            contextFilePath={contextFilePath}
          />
        )}
      </div>

      {summaryPreview && (
        <div className={styles.summaryOverlay} onClick={() => setSummaryPreview(null)}>
          <div className={styles.summaryPanel} onClick={e => e.stopPropagation()}>
            <div className={styles.summaryHeader}>
              <div className={styles.summaryTitle}>llm descriptor</div>
              <button className={styles.toolBtn} onClick={() => setSummaryPreview(null)}>close</button>
            </div>
            <div className={styles.summaryMeta}>
              {summaryPreview.path} • {new Date(summaryPreview.generatedAt).toLocaleString()}
            </div>
            <pre className={styles.summaryBody}>{summaryPreview.summary}</pre>
          </div>
        </div>
      )}

      {editingFile !== null && (
        <DriveEditor
          filePath={editingFile}
          onClose={() => setEditingFile(null)}
          onSetContextFile={onSetContextFile}
          contextFilePath={contextFilePath}
        />
      )}
    </div>
  )
}
