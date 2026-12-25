export type Kind = 'folder' | 'file' | 'link' | 'note'

export type Item = {
  id: string
  kind: Kind
  /** null means the top level. Top-level folders are shown as "collections". */
  parentId: string | null
  name: string
  /** Description shown under the name. */
  note: string
  createdAt: number
  updatedAt: number
  color?: string
  url?: string
  body?: string
  mime?: string
  size?: number
  /** Fingerprint of the contents, see hash.ts. Missing on files saved before it existed. */
  hash?: string
  // Local only, never sent to another device:
  from?: string
  fresh?: boolean
  sentTo?: Record<string, number>
  /** Last opened here, or arrived here. */
  activeAt?: number
  /** Folders only: devices that get anything new in here without being asked. */
  syncTo?: string[]
}

export type Device = { id: string; name: string; secret: string; pairedAt: number; lastSeen?: number }

export type Self = { id: string; name: string }

export type Outgoing = { key: string; deviceId: string; itemId: string; seq: number }

/** A folder on this computer that a folder here is linked to. `files` remembers what was already seen, by path. */
export type Source = {
  folderId: string
  handle: FileSystemDirectoryHandle
  name: string
  files: Record<string, { id: string; size: number; mtime: number }>
  dirs: Record<string, string>
  checkedAt: number
}

/** A file that is part way through arriving. Its bytes are in the `chunks` store. */
export type Partial_ = { id: string; item: Item; path: Item[]; at: number }
