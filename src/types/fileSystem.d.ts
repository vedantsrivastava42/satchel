// Parts of the File System Access API that TypeScript lacks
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
