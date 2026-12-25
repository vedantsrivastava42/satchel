// Parts of the File System Access API (Chrome and Edge) that TypeScript doesn't describe yet.
interface Window {
  showDirectoryPicker?: (options?: { mode?: 'read'; id?: string }) => Promise<FileSystemDirectoryHandle>
}
interface FileSystemHandle {
  queryPermission(options: { mode: 'read' }): Promise<PermissionState>
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>
}
interface FileSystemDirectoryHandle {
  values(): AsyncIterable<FileSystemHandle>
}
