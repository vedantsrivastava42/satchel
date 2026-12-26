const WIDTH = 440

/** A small picture of a file: the first page of a PDF, or the image itself. */
export async function drawThumbnail(blob: Blob): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  if (blob.type === 'application/pdf') await drawFirstPage(blob, canvas)
  else {
    const image = await createImageBitmap(blob)
    const scale = Math.min(1, WIDTH / image.width)
    canvas.width = image.width * scale
    canvas.height = image.height * scale
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    image.close()
  }
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
}

async function drawFirstPage(blob: Blob, canvas: HTMLCanvasElement) {
  // Loaded only when there is a PDF to draw. Reading PDFs is left to the device's own viewer.
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default

  /** Hands over only the parts of the file that the first page needs, so large files stay cheap. */
  class Slices extends pdfjs.PDFDataRangeTransport {
    requestDataRange(begin: number, end: number) {
      void blob
        .slice(begin, end)
        .arrayBuffer()
        .then((part) => this.onDataRange(begin, new Uint8Array(part)))
    }
  }
  const task = pdfjs.getDocument({
    range: new Slices(blob.size, null),
    disableAutoFetch: true,
    disableStream: true,
  })
  try {
    const page = await (await task.promise).getPage(1)
    const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width })
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, viewport }).promise
  } finally {
    void task.destroy()
  }
}
