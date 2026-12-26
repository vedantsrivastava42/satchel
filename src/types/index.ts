export type Kind = 'folder' | 'file' | 'link' | 'note'

export type Item = {
  id: string
  kind: Kind
  /** null is the top level, where folders are called collections. */
  parentId: string | null
  name: string
  /** The description. */
  note: string
  createdAt: number
  updatedAt: number
  color?: string
  url?: string
  body?: string
  mime?: string
  size?: number
  /** Fingerprint of the contents. Older files may lack it. */
  hash?: string
  // The rest stays on this device

  /** The device it came from. */
  from?: string
  /** Shows "New" until opened. */
  fresh?: boolean
  /** The version each device has, by device id. */
  sentTo?: Record<string, number>
  /** Last opened or received. */
  activeAt?: number
  /** Folders only: devices that get new files automatically. */
  syncTo?: string[]
}

export type Device = { id: string; name: string; secret: string; pairedAt: number; lastSeen?: number }

export type Self = { id: string; name: string }

/** Something waiting to be sent. */
export type Outgoing = { key: string; deviceId: string; itemId: string; seq: number }

/** A link to a folder on this computer. `files` is what was seen last time, by path. */
export type Source = {
  folderId: string
  handle: FileSystemDirectoryHandle
  name: string
  files: Record<string, { id: string; size: number; mtime: number }>
  dirs: Record<string, string>
  checkedAt: number
}

/** A half-received file. Its bytes are in `chunks`. */
export type Partial_ = { id: string; item: Item; path: Item[]; at: number }
