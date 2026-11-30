import { PrintMargins } from '../types';

export const DEFAULT_PRINT_MARGINS: PrintMargins = {
  top: 15,
  right: 15,
  bottom: 15,
  left: 15,
};

export const DEFAULT_LANDSCAPE_PRINT_MARGINS: PrintMargins = {
  top: 12,
  right: 12,
  bottom: 12,
  left: 12,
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

export const LANDSCAPE_PRINT_DIALOG_TIP =
  'প্রিন্ট ডায়ালগে Layout = Landscape, Margins = Default, Scale = 100%, Headers and footers = বন্ধ রাখুন।';

export type A4PrintOrientation = 'portrait' | 'landscape';

function clampMarginValue(val: unknown, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_PRINT_MARGIN_MM, Math.min(MAX_PRINT_MARGIN_MM, Math.round(num * 10) / 10));
}

function resolveMarginsWithDefault(
  margins: Partial<PrintMargins> | null | undefined,
  defaults: PrintMargins
): PrintMargins {
  if (!margins) {
    return { ...defaults };
  }
  return {
    top: clampMarginValue(margins.top, defaults.top),
    right: clampMarginValue(margins.right, defaults.right),
    bottom: clampMarginValue(margins.bottom, defaults.bottom),
    left: clampMarginValue(margins.left, defaults.left),
  };
}

/**
 * Resolves user portrait print margins, ensuring minimum 8mm on every side and 15mm defaults.
 */
export function resolvePrintMargins(margins?: Partial<PrintMargins> | null): PrintMargins {
  return resolveMarginsWithDefault(margins, DEFAULT_PRINT_MARGINS);
}

/**
 * Resolves user landscape print margins, ensuring minimum 8mm on every side and 12mm defaults.
 */
export function resolveLandscapePrintMargins(margins?: Partial<PrintMargins> | null): PrintMargins {
  return resolveMarginsWithDefault(margins, DEFAULT_LANDSCAPE_PRINT_MARGINS);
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
 * Unified A4 page-box print CSS for both portrait (210mm x 296mm) and landscape (297mm x 209.5mm) reports.
 * Uses @page { size: A4 <orientation>; margin: 0; } and places literal mm margins as
 * box-sizing: border-box padding on each fixed A4 page box so browser dialog margin presets
 * or headers/footers cannot strip margins, uncenter content, or create blank trailing pages.
 */
export function buildA4PrintPageCss(
  margins?: Partial<PrintMargins> | null,
  pageClassName: string = 'due-shared-a4-page',
  orientation: A4PrintOrientation = 'portrait'
): string {
  const isLandscape = orientation === 'landscape';
  const m = isLandscape
    ? resolveLandscapePrintMargins(margins)
    : resolvePrintMargins(margins);
  const pageWidthMm = isLandscape ? '297mm' : '210mm';
  const pageHeightMm = isLandscape ? '209.5mm' : '296mm';
  const pageSizeRule = isLandscape ? 'A4 landscape' : 'A4 portrait';

  return `
    @page {
      size: ${pageSizeRule};
      margin: 0;
    }
    @media print {
      html, body {
        width: ${pageWidthMm} !important;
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
      .printable-area,
      .monthly-sales-preview-frame,
      .monthly-sales-preview-scaler {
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
      .printable-area > * + *,
      .monthly-sales-preview-scaler > * + * {
        margin-top: 0 !important;
      }
      .printable-a4-page.${pageClassName} {
        width: ${pageWidthMm} !important;
        min-width: ${pageWidthMm} !important;
        max-width: ${pageWidthMm} !important;
        height: ${pageHeightMm} !important;
        min-height: ${pageHeightMm} !important;
        max-height: ${pageHeightMm} !important;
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

/**
 * Shared A4 portrait CSS for all বাকি/Due print entry points.
 */
export function buildDuePrintPageCss(
  margins?: Partial<PrintMargins> | null,
  pageClassName: string = 'due-shared-a4-page'
): string {
  return buildA4PrintPageCss(margins, pageClassName, 'portrait');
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

export interface MonthlySalesPrintRowCapacities {
  contentWidthMm: number;
  contentHeightMm: number;
  rowHeightMm: number;
  page1HeaderMm: number;
  contHeaderMm: number;
  theadMm: number;
  tfootMm: number;
  footerAndSigMm: number;
  contFooterMm: number;
  page1WithTotals: number;
  page1NoTotals: number;
  contWithTotals: number;
  contNoTotals: number;
}

/**
 * Calculates exact safe row capacities for A4 landscape Monthly Sales report
 * (297mm x 209.5mm) using literal landscape margins. At default 12mm margins,
 * contentHeightMm = 185.5mm -> all 31 dates + totals + signatures fit cleanly
 * on 1 landscape page at >= 5mm row height and >= 8.5pt text. Larger custom
 * margins cleanly overflow onto Page 2+ while keeping totals with >= 2 rows.
 */
export function calculateMonthlySalesPrintRowCapacities(
  margins?: Partial<PrintMargins> | null
): MonthlySalesPrintRowCapacities {
  const m = resolveLandscapePrintMargins(margins);
  const contentWidthMm = Math.max(150, Math.round((297 - m.left - m.right) * 10) / 10);
  const contentHeightMm = Math.max(90, Math.round((209.5 - m.top - m.bottom) * 10) / 10);
  const rowHeightMm = 5.0;

  const page1HeaderMm = 9.5;
  const contHeaderMm = 6.5;
  const theadMm = 5.0;
  const tfootMm = 5.0;
  const footerAndSigMm = 9.0;
  const contFooterMm = 4.0;
  const safetyBufferMm = 1.5;

  const page1WithTotals = Math.max(
    3,
    Math.floor(
      (contentHeightMm - page1HeaderMm - theadMm - tfootMm - footerAndSigMm - safetyBufferMm) /
        rowHeightMm
    )
  );
  const page1NoTotals = Math.max(
    5,
    Math.floor(
      (contentHeightMm - page1HeaderMm - theadMm - contFooterMm - safetyBufferMm) / rowHeightMm
    )
  );
  const contWithTotals = Math.max(
    4,
    Math.floor(
      (contentHeightMm - contHeaderMm - theadMm - tfootMm - footerAndSigMm - safetyBufferMm) /
        rowHeightMm
    )
  );
  const contNoTotals = Math.max(
    6,
    Math.floor(
      (contentHeightMm - contHeaderMm - theadMm - contFooterMm - safetyBufferMm) / rowHeightMm
    )
  );

  return {
    contentWidthMm,
    contentHeightMm,
    rowHeightMm,
    page1HeaderMm,
    contHeaderMm,
    theadMm,
    tfootMm,
    footerAndSigMm,
    contFooterMm,
    page1WithTotals,
    page1NoTotals,
    contWithTotals,
    contNoTotals,
  };
}
