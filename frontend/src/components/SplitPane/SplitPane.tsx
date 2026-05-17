import { useCallback, useEffect, useRef, useState } from 'react'
import styles from './SplitPane.module.css'

interface SplitPaneProps {
  left: React.ReactNode
  right: React.ReactNode
}

const STORAGE_KEY = 'betty_split'
const DEFAULT_PCT = 40
const MIN_PCT     = 20
const MAX_PCT     = 70

export function SplitPane({ left, right }: SplitPaneProps) {
  const [leftPct, setLeftPct] = useState<number>(() => {
    const stored = parseFloat(localStorage.getItem(STORAGE_KEY) ?? '')
    return isNaN(stored) ? DEFAULT_PCT : stored
  })
  const dragging = useRef(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const startDrag = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    dragging.current = true
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
  }, [])

  useEffect(() => {
    function onMove(e: MouseEvent) {
      if (!dragging.current || !containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      const pct  = ((e.clientX - rect.left) / rect.width) * 100
      const clamped = Math.min(MAX_PCT, Math.max(MIN_PCT, pct))
      setLeftPct(clamped)
      localStorage.setItem(STORAGE_KEY, String(clamped))
    }
    function onUp() {
      dragging.current = false
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    return () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
  }, [])

  return (
    <div className={styles.container} ref={containerRef}>
      <div className={styles.pane} style={{ width: `${leftPct}%` }}>
        {left}
      </div>
      <div
        className={styles.divider}
        onMouseDown={startDrag}
      />
      <div className={styles.pane} style={{ width: `${100 - leftPct - 0.3}%` }}>
        {right}
      </div>
    </div>
  )
}
