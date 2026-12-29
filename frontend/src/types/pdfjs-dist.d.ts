declare module "pdfjs-dist/legacy/build/pdf.mjs" {
  export interface PdfTextItem {
    str?: string;
    transform?: number[];
  }
  export interface PdfPage {
    getTextContent(): Promise<{ items: PdfTextItem[] }>;
  }
  export interface PdfDocument {
    numPages: number;
    getPage(pageNum: number): Promise<PdfPage>;
  }
  export const GlobalWorkerOptions: { workerSrc: string };
  export function getDocument(src: { data: Uint8Array; useSystemFonts?: boolean }): {
    promise: Promise<PdfDocument>;
  };
}
