import { type Picked } from '../data/items'

export type SheetState =
  | { type: 'add'; parentId: string | null }
  | { type: 'files'; parentId: string | null; picked: Picked[]; handle?: FileSystemDirectoryHandle }
  | { type: 'sync'; id: string }
  | { type: 'link'; parentId: string | null; url?: string; title?: string }
  | { type: 'folder'; parentId: string | null }
  | { type: 'edit'; id: string }
  | { type: 'move'; ids: string[] }
  | { type: 'send'; ids: string[] }
  | { type: 'delete'; ids: string[] }
  | { type: 'devices'; code?: string }
  | { type: 'storage' }

export type OpenSheet = (s: SheetState | null) => void
