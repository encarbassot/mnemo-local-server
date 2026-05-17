export interface FileEntry {
  name: string
  size: number
  modified: string
  ext: string
  isDir: boolean
}

export interface StorageAdapterModule {
  name: string
  type: 'storage'
  read(path: string): Promise<string>
  write(path: string, content: string): Promise<void>
  delete(path: string): Promise<void>
  list(dir: string): Promise<FileEntry[]>
  rename(from: string, to: string): Promise<void>
  mkdir(dir: string): Promise<void>
  exists(path: string): Promise<boolean>
}
