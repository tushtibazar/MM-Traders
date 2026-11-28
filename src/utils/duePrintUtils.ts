import { PrintMargins } from '../types';

export const DEFAULT_PRINT_MARGINS: PrintMargins = {
  top: 15,
  right: 15,
  bottom: 15,
  left: 15,
};

export const LEGACY_DEFAULT_PRINT_MARGINS: PrintMargins = {
  top: 14,
  right: 12,
  bottom: 14,
  left: 12,
};

export const MIN_PRINT_MARGIN_MM = 8;
export const MAX_PRINT_MARGIN_MM = 40;

export const DUE_PRINT_DIALOG_TIP =
  'প্রিন্ট ডায়ালগে Margins = Default, Scale = 100%, Headers and footers = বন্ধ রাখুন।';

function clampMarginValue(val: unknown, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_PRINT_MARGIN_MM, Math.min(MAX_PRINT_MARGIN_MM, Math.round(num * 10) / 10));
}

/**
 * Resolves user print margins, ensuring minimum 8mm on every side and 15mm defaults.
 */
export function resolvePrintMargins(margins?: Partial<PrintMargins> | null): PrintMargins {
  if (!margins) {
    return { ...DEFAULT_PRINT_MARGINS };
  }
  return {
    top: clampMarginValue(margins.top, DEFAULT_PRINT_MARGINS.top),
    right: clampMarginValue(margins.right, DEFAULT_PRINT_MARGINS.right),
    bottom: clampMarginValue(margins.bottom, DEFAULT_PRINT_MARGINS.bottom),
    left: clampMarginValue(margins.left, DEFAULT_PRINT_MARGINS.left),
  };
}

/**
 * Migrates legacy default margins (14/12/14/12) to the new 15/15/15/15 default.
 * Any custom margins set by the owner are strictly preserved (and clamped >= 8mm).
 */
export function migrateLegacyPrintMargins(margins?: Partial<PrintMargins> | null): PrintMargins {
  if (!margins) {
    return { ...DEFAULT_PRINT_MARGINS };
  }
  const top = Number(margins.top);
  const right = Number(margins.right);
  const bottom = Number(margins.bottom);
  const left = Number(margins.left);

  if (
    top === LEGACY_DEFAULT_PRINT_MARGINS.top &&
    right === LEGACY_DEFAULT_PRINT_MARGINS.right &&
    bottom === LEGACY_DEFAULT_PRINT_MARGINS.bottom &&
    left === LEGACY_DEFAULT_PRINT_MARGINS.left
  ) {
    return { ...DEFAULT_PRINT_MARGINS };
  }

  return resolvePrintMargins(margins);
}

/**
 * Shared A4 portrait CSS for all বাকি/Due print entry points.
 * Uses @page { size: A4 portrait; margin: 0; } and places the literal mm margins
 * as box-sizing: border-box padding on each fixed 210mm x 296mm page box so that
 * browser print dialog margin/header presets cannot strip white space.
 */
export function buildDuePrintPageCss(
  margins?: Partial<PrintMargins> | null,
  pageClassName: string = 'due-shared-a4-page'
): string {
  const m = resolvePrintMargins(margins);
  return `
    @page {
      size: A4 portrait;
      margin: 0;
    }
    @media print {
      html, body {
        width: 210mm !important;
        height: auto !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        overflow: visible !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body > *:not(.print-modal-overlay) {
        display: none !important;
      }
      .no-print {
        display: none !important;
      }
      .print-modal-overlay,
      .print-preview-scroll,
      .printable-area {
        position: static !important;
        display: block !important;
        width: auto !important;
        height: auto !important;
        min-height: 0 !important;
        max-height: none !important;
        margin: 0 !important;
        padding: 0 !important;
        background: transparent !important;
        overflow: visible !important;
        border: none !important;
        box-shadow: none !important;
        transform: none !important;
        zoom: 1 !important;
      }
      .printable-area > * + * {
        margin-top: 0 !important;
      }
      .printable-a4-page.${pageClassName} {
        width: 210mm !important;
        min-width: 210mm !important;
        max-width: 210mm !important;
        height: 296mm !important;
        min-height: 296mm !important;
        max-height: 296mm !important;
        padding: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm !important;
        margin: 0 !important;
        box-sizing: border-box !important;
        overflow: hidden !important;
        transform: none !important;
        zoom: 1 !important;
        page-break-after: always !important;
        break-after: page !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        background: #ffffff !important;
        box-shadow: none !important;
        border: none !important;
        border-radius: 0 !important;
        display: flex !important;
        flex-direction: column !important;
        justify-content: space-between !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .printable-a4-page.${pageClassName}:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }
    }
  `;
}

export interface DuePrintRowCapacities {
  contentWidthMm: number;
  contentHeightMm: number;
  rowHeightMm: number;
  page1WithSig: number;
  page1NoSig: number;
  contWithSig: number;
  contNoSig: number;
}

/**
 * Calculates safe row capacities per page from the physical content area
 * height (296 - top - bottom) so changing margins in Settings never causes
 * rows to clip, split across pages, or spill onto blank trailing pages.
 */
export function calculateDuePrintRowCapacities(
  margins?: Partial<PrintMargins> | null
): DuePrintRowCapacities {
  const m = resolvePrintMargins(margins);
  const contentWidthMm = Math.max(100, 210 - m.left - m.right);
  const contentHeightMm = Math.max(150, 296 - m.top - m.bottom);
  const rowHeightMm = 6.5;

  const footerMm = 6.5;
  const page1HeaderMm = 32;
  const contHeaderMm = 10.5;
  const theadMm = 7.5;
  const tfootAndSigMm = 39;
  const safetyBufferMm = 4;

  const page1WithSig = Math.max(
    4,
    Math.floor((contentHeightMm - footerMm - page1HeaderMm - theadMm - tfootAndSigMm - safetyBufferMm) / rowHeightMm)
  );
  const page1NoSig = Math.max(
    6,
    Math.floor((contentHeightMm - footerMm - page1HeaderMm - theadMm - safetyBufferMm) / rowHeightMm)
  );
  const contWithSig = Math.max(
    6,
    Math.floor((contentHeightMm - footerMm - contHeaderMm - theadMm - tfootAndSigMm - safetyBufferMm) / rowHeightMm)
  );
  const contNoSig = Math.max(
    8,
    Math.floor((contentHeightMm - footerMm - contHeaderMm - theadMm - safetyBufferMm) / rowHeightMm)
  );

  return {
    contentWidthMm,
    contentHeightMm,
    rowHeightMm,
    page1WithSig,
    page1NoSig,
    contWithSig,
    contNoSig,
  };
}
