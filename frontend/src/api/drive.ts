export interface FileEntry {
  name: string
  size: number
  modified: string
  ext: string
  isDir: boolean
}

export interface FileSummary {
  path: string
  summary: string
  sampled: boolean
  generatedAt: string
}

export const driveApi = {
  async list(dirPath = ''): Promise<FileEntry[]> {
    const params = dirPath ? `?path=${encodeURIComponent(dirPath)}` : ''
    const res = await fetch(`/api/drive${params}`)
    if (!res.ok) throw new Error((await res.json()).error ?? 'list failed')
    return res.json()
  },

  download(filePath: string): void {
    window.location.href = `/api/drive/download?path=${encodeURIComponent(filePath)}`
  },

  async mkdir(dirPath: string): Promise<void> {
    const res = await fetch('/api/drive/mkdir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: dirPath }),
    })
    if (!res.ok) throw new Error((await res.json()).error ?? 'mkdir failed')
  },

  async delete(filePath: string): Promise<void> {
    const res = await fetch('/api/drive', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: filePath }),
    })
    if (!res.ok) throw new Error((await res.json()).error ?? 'delete failed')
  },

  async rename(from: string, to: string): Promise<void> {
    const res = await fetch('/api/drive/rename', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to }),
    })
    if (!res.ok) throw new Error((await res.json()).error ?? 'rename failed')
  },

  async readFile(filePath: string): Promise<string> {
    const res = await fetch(`/api/drive/file?path=${encodeURIComponent(filePath)}`)
    if (!res.ok) throw new Error('read failed')
    return res.text()
  },

  async saveFile(filePath: string, content: string): Promise<void> {
    const res = await fetch('/api/drive/file', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: filePath, content }),
    })
    if (!res.ok) throw new Error((await res.json()).error ?? 'save failed')
  },

  async summarize(filePath: string): Promise<FileSummary> {
    const res = await fetch(`/api/drive/summary?path=${encodeURIComponent(filePath)}`)
    if (!res.ok) throw new Error((await res.json()).error ?? 'summary failed')
    return res.json()
  },

  upload(
    dirPath: string,
    files: File[],
    onProgress: (name: string, pct: number) => void,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let idx = 0

      function uploadNext() {
        if (idx >= files.length) { resolve(); return }
        const file = files[idx++]
        const formData = new FormData()
        formData.append('files', file)

        const xhr = new XMLHttpRequest()
        xhr.open('POST', `/api/drive/upload?path=${encodeURIComponent(dirPath)}`)

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            onProgress(file.name, Math.round((e.loaded / e.total) * 100))
          }
        }

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress(file.name, 100)
            uploadNext()
          } else {
            reject(new Error(`Upload failed: ${file.name}`))
          }
        }

        xhr.onerror = () => reject(new Error(`Network error uploading ${file.name}`))
        xhr.send(formData)
      }

      uploadNext()
    })
  },
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function fileEmoji(ext: string, isDir: boolean): string {
  if (isDir) return '📁'
  const imgs = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico']
  const audio = ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a']
  const video = ['mp4', 'mov', 'avi', 'mkv', 'webm']
  const archive = ['zip', 'tar', 'gz', 'bz2', 'rar', '7z']
  const doc = ['md', 'txt', 'rst']
  if (imgs.includes(ext)) return '🖼️'
  if (audio.includes(ext)) return '🎵'
  if (video.includes(ext)) return '🎬'
  if (archive.includes(ext)) return '📦'
  if (doc.includes(ext)) return '📝'
  return '📄'
}
