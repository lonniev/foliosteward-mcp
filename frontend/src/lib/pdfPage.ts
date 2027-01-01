import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

const PREVIEW_PX = 900;

/** The first page of a PDF as a picture. The reader is fetched only when a PDF is first shown. */
export async function firstPagePicture(pdf: Blob): Promise<Blob> {
  const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  GlobalWorkerOptions.workerSrc = workerUrl;
  const reading = getDocument({
    data: new Uint8Array(await pdf.arrayBuffer()),
    // Scans and older papers lean on these; vite.config.ts copies them into the build.
    wasmUrl: "/pdf/wasm/",
    standardFontDataUrl: "/pdf/standard_fonts/",
    cMapUrl: "/pdf/cmaps/",
    cMapPacked: true,
  });
  try {
    const page = await (await reading.promise).getPage(1);
    const viewport = page.getViewport({ scale: PREVIEW_PX / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The page could not be drawn."))), "image/png");
    });
  } finally {
    void reading.destroy();
  }
}
