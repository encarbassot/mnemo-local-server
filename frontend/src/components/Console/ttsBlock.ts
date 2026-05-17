import { ViewPlugin, Decoration, WidgetType, EditorView } from '@codemirror/view'
import type { DecorationSet } from '@codemirror/view'

class TTSSpeakWidget extends WidgetType {
  constructor(private speakText: (text: string) => void) { super() }

  toDOM(view: EditorView): HTMLElement {
    const btn = document.createElement('button')
    btn.title = 'Read aloud'
    btn.contentEditable = 'false'
    btn.style.cssText = [
      'display:inline-flex',
      'align-items:center',
      'justify-content:center',
      'width:18px',
      'height:18px',
      'margin-left:6px',
      'padding:0',
      'border:none',
      'border-radius:3px',
      'background:transparent',
      'color:#475569',
      'cursor:pointer',
      'vertical-align:middle',
      'flex-shrink:0',
      'transition:color 120ms ease,background 120ms ease',
    ].join(';')

    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" width="12" height="12">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
    </svg>`

    btn.addEventListener('mouseover', () => {
      btn.style.color = '#e2e8f0'
      btn.style.background = '#1e1e1e'
    })
    btn.addEventListener('mouseout', () => {
      btn.style.color = '#475569'
      btn.style.background = 'transparent'
    })

    btn.addEventListener('mousedown', (e) => {
      e.preventDefault()
      const { from, to } = view.state.selection.main
      const text = from !== to
        ? view.state.sliceDoc(from, to)
        : view.state.doc.toString()
      if (text.trim()) this.speakText(text)
    })

    return btn
  }

  eq(other: TTSSpeakWidget) { return other.speakText === this.speakText }
  ignoreEvent() { return false }
}

export function createTTSBlock(speakText: (text: string) => void) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = buildDecos(view, speakText)
      }

      update(update: { docChanged: boolean; selectionSet: boolean; view: EditorView }) {
        if (update.docChanged || update.selectionSet) {
          this.decorations = buildDecos(update.view, speakText)
        }
      }
    },
    { decorations: (v) => v.decorations }
  )
}

function buildDecos(view: EditorView, speakText: (text: string) => void): DecorationSet {
  const endPos = view.state.doc.length
  return Decoration.set([
    Decoration.widget({ widget: new TTSSpeakWidget(speakText), side: 1 }).range(endPos),
  ])
}
