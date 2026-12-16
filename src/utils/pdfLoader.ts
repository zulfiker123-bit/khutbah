import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export type PDFDocumentProxy = pdfjsLib.PDFDocumentProxy;

export interface PdfDocumentHandle {
  doc: PDFDocumentProxy;
  destroy: () => Promise<void>;
}

if (typeof window !== 'undefined' && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export async function openPdfDocument(blob: Blob): Promise<PdfDocumentHandle> {
  const buffer = await blob.arrayBuffer();
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
  });

  let destroyed = false;
  const destroy = async () => {
    if (destroyed) return;
    destroyed = true;
    await loadingTask.destroy().catch(() => {});
  };

  try {
    const doc = await loadingTask.promise;
    return { doc, destroy };
  } catch (err) {
    await destroy();
    throw err;
  }
}

export async function inspectPdfPageCount(blob: Blob): Promise<number> {
  const handle = await openPdfDocument(blob);
  try {
    return Math.max(1, handle.doc.numPages);
  } finally {
    await handle.destroy();
  }
}
