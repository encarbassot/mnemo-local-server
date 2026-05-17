import { useEffect, useRef, useState } from 'react'
import { fileEmoji, formatSize, type FileEntry } from '../../api/drive'
import { isTextFile } from './DriveEditor'
import type { DriveDragData } from './Drive'
import styles from './FileGrid.module.css'

const DRIVE_DRAG_MIME = 'application/x-yggdrasil-drive-item'

interface FileGridProps {
  files: FileEntry[]
  currentPath: string
  draggedItem: DriveDragData | null
  onDragItemChange: (item: DriveDragData | null) => void
  onNavigate: (name: string) => void
  onEdit: (name: string) => void
  onDelete: (name: string) => void
  onRename: (oldName: string, newName: string) => void
  onMove: (name: string, targetDir: string) => void
  onDownload: (name: string) => void
  onPin?: (name: string) => void
  onPreviewSummary: (name: string) => void
  onPinSummary?: (name: string) => void
  contextFilePath?: string | null
}

interface ContextMenuState {
  x: number
  y: number
  file: FileEntry
}

export function FileGrid({ files, currentPath, draggedItem, onDragItemChange, onNavigate, onEdit, onDelete, onRename, onMove, onDownload, onPin, onPreviewSummary, onPinSummary, contextFilePath }: FileGridProps) {
  const [selected, setSelected] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [dropFolder, setDropFolder] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!contextMenu) return

    function handlePointerDown(e: Event) {
      if (menuRef.current?.contains(e.target as Node)) return
      setContextMenu(null)
    }

    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setContextMenu(null)
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('scroll', handlePointerDown, true)
    window.addEventListener('keydown', handleEsc)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('scroll', handlePointerDown, true)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [contextMenu])

  function parseDragData(dt: DataTransfer): DriveDragData | null {
    if (draggedItem) return draggedItem
    const raw = dt.getData(DRIVE_DRAG_MIME)
    if (!raw) return null
    try {
      return JSON.parse(raw) as DriveDragData
    } catch {
      return null
    }
  }

  if (files.length === 0) {
    return <div className={styles.empty}>empty</div>
  }

  function startRename(name: string) {
    setRenaming(name)
    setRenameVal(name)
  }

  function commitRename(original: string) {
    const trimmed = renameVal.trim()
    if (trimmed && trimmed !== original) onRename(original, trimmed)
    setRenaming(null)
  }

  function runAndClose(action: () => void) {
    setContextMenu(null)
    action()
  }

  return (
    <>
      <div className={styles.grid}>
        {files.map(f => {
        const isSelected = selected === f.name
        const isRenaming = renaming === f.name
        const filePath = currentPath ? `${currentPath}/${f.name}` : f.name
        const isPinned = !f.isDir && isTextFile(f.name) && contextFilePath === filePath

        return (
          <div
            key={f.name}
            className={`${styles.card} ${isSelected ? styles.cardSelected : ''} ${isPinned ? styles.cardPinned : ''} ${dropFolder === f.name ? styles.cardDropTarget : ''}`}
            draggable={!isRenaming}
            onClick={() => {
              if (f.isDir) onNavigate(f.name)
              else if (isTextFile(f.name)) onEdit(f.name)
              else setSelected(s => s === f.name ? null : f.name)
            }}
            onContextMenu={e => {
              e.preventDefault()
              setSelected(f.name)
              setContextMenu({
                x: e.clientX,
                y: e.clientY,
                file: f,
              })
            }}
            onDragStart={e => {
              const payload: DriveDragData = { name: f.name, fromDir: currentPath, isDir: f.isDir }
              onDragItemChange(payload)
              e.dataTransfer.setData(DRIVE_DRAG_MIME, JSON.stringify(payload))
              e.dataTransfer.setData('text/plain', f.name)
              e.dataTransfer.effectAllowed = 'move'
            }}
            onDragEnd={() => {
              setDropFolder(null)
              onDragItemChange(null)
            }}
            onDragOver={e => {
              if (!f.isDir) return
              const dragData = parseDragData(e.dataTransfer)
              if (!dragData) return
              e.preventDefault()
              e.stopPropagation()
              e.dataTransfer.dropEffect = 'move'
              setDropFolder(f.name)
            }}
            onDragLeave={e => {
              if (!f.isDir) return
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
              setDropFolder(prev => (prev === f.name ? null : prev))
            }}
            onDrop={e => {
              if (!f.isDir) return
              e.preventDefault()
              e.stopPropagation()
              const dragData = parseDragData(e.dataTransfer)
              setDropFolder(null)
              if (!dragData) return
              const targetDir = currentPath ? `${currentPath}/${f.name}` : f.name
              onMove(dragData.name, targetDir)
              onDragItemChange(null)
            }}
          >
            <span className={styles.icon}>{fileEmoji(f.ext, f.isDir)}</span>

            {isRenaming ? (
              <input
                className={styles.renameInput}
                value={renameVal}
                autoFocus
                onChange={e => setRenameVal(e.target.value)}
                onBlur={() => commitRename(f.name)}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); commitRename(f.name) }
                  if (e.key === 'Escape') setRenaming(null)
                }}
                onClick={e => e.stopPropagation()}
              />
            ) : (
              <span className={styles.name}>{f.name}</span>
            )}

            {!f.isDir && (
              <span className={styles.meta}>
                {formatSize(f.size)}
              </span>
            )}
          </div>
        )
      })}
      </div>

      {contextMenu && (
        <div
          ref={menuRef}
          className={styles.contextMenu}
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          {contextMenu.file.isDir ? (
            <button
              className={styles.contextMenuItem}
              onClick={() => runAndClose(() => onNavigate(contextMenu.file.name))}
            >
              Open folder
            </button>
          ) : (
            <>
              {isTextFile(contextMenu.file.name) && onPin && (
                <button
                  className={styles.contextMenuItem}
                  onClick={() => runAndClose(() => onPin(contextMenu.file.name))}
                >
                  {contextFilePath === (currentPath ? `${currentPath}/${contextMenu.file.name}` : contextMenu.file.name)
                    ? 'Unpin from Betty context'
                    : 'Pin as Betty context'}
                </button>
              )}

              {isTextFile(contextMenu.file.name) && (
                <button
                  className={styles.contextMenuItem}
                  onClick={() => runAndClose(() => onEdit(contextMenu.file.name))}
                >
                  Edit
                </button>
              )}

              <button
                className={styles.contextMenuItem}
                onClick={() => runAndClose(() => onDownload(contextMenu.file.name))}
              >
                Download
              </button>

              <button
                className={styles.contextMenuItem}
                onClick={() => runAndClose(() => onPreviewSummary(contextMenu.file.name))}
              >
                Preview LLM descriptor
              </button>

              {onPinSummary && (
                <button
                  className={styles.contextMenuItem}
                  onClick={() => runAndClose(() => onPinSummary(contextMenu.file.name))}
                >
                  Pin LLM descriptor as context
                </button>
              )}
            </>
          )}

          <button
            className={styles.contextMenuItem}
            onClick={() => runAndClose(() => startRename(contextMenu.file.name))}
          >
            Rename
          </button>

          <button
            className={`${styles.contextMenuItem} ${styles.contextMenuItemDanger}`}
            onClick={() => runAndClose(() => onDelete(contextMenu.file.name))}
          >
            Delete
          </button>
        </div>
      )}
    </>
  )
}
