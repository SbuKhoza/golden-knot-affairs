/*
 * Fills the admin-uploaded fillable *program* PDF (an AcroForm designed in
 * Canva/Acrobat) with the order of the day from `settings.programItems`.
 *
 * Expected field names on the template (any subset works; the number of
 * slots is detected from the template itself):
 *   programTime_N, programEvent_N, programDescription_N   (N = 1, 2, 3 …)
 *   additionalMessage                                     (closing message)
 *
 * When the program has more items than the template has slots, the template
 * page is repeated: each extra page is a fresh copy of the template filled
 * with the next batch of items, so nothing is ever dropped.
 *
 * If the uploaded PDF has no program fields at all (a finished, non-fillable
 * design), the caller should just open the file as-is.
 */

import { downloadBlob } from "@/utils/pdf";
import { getColorScheme } from "@/utils/pdfThemes";
import { setFieldTextColor } from "@/utils/pdfFieldColor";

const FIELD_STYLES = {
  programTime: { fontSize: 12, minFontSize: 8 },
  programEvent: { fontSize: 13, minFontSize: 8 },
  programDescription: { fontSize: 8.5, minFontSize: 6 },
  additionalMessage: { fontSize: 11, minFontSize: 7 },
};

export class ProgramTemplateError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ProgramTemplateError";
    this.code = code;
  }
}

/** Number of program slots on the template (highest N found across the program fields). */
export function countProgramSlots(form) {
  let max = 0;
  for (const field of form.getFields()) {
    const m = /^program(?:Time|Event|Description)_(\d+)$/.exec(field.getName());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

function fittedFontSize(field, value, font, fontSize, minFontSize) {
  try {
    const widths = field.acroField
      .getWidgets()
      .map((w) => w.getRectangle().width)
      .filter((w) => Number.isFinite(w) && w > 0);
    if (!widths.length) return fontSize;
    const available = Math.max(1, Math.min(...widths) - 4);
    const textWidth = String(value)
      .split(/\r?\n/)
      .reduce((max, line) => Math.max(max, font.widthOfTextAtSize(line, fontSize)), 0);
    if (textWidth <= available) return fontSize;
    return Math.max(minFontSize, fontSize * (available / textWidth));
  } catch {
    return fontSize;
  }
}

function applyText(field, value, font, { fontSize, minFontSize }, color) {
  field.setText(value);
  field.setFontSize(fittedFontSize(field, value, font, fontSize, minFontSize));
  setFieldTextColor(field, color);
  field.updateAppearances(font);
}

/**
 * Pure function (no fetch / DOM): takes the template bytes, returns the
 * filled, flattened PDF bytes. `pdfLib` is the imported `pdf-lib` module.
 */
export async function fillProgramTemplateBytes(templateBytes, settings, pdfLib) {
  const { PDFDocument, StandardFonts, rgb } = pdfLib;

  let probe;
  try {
    probe = await PDFDocument.load(templateBytes);
  } catch (err) {
    throw new ProgramTemplateError(
      "LOAD_FAILED",
      `The uploaded program isn't a valid PDF: ${err.message}`,
    );
  }

  const slots = countProgramSlots(probe.getForm());
  if (slots === 0) {
    throw new ProgramTemplateError("NOT_FILLABLE", "The uploaded program has no program fields.");
  }

  const items = (settings.programItems || []).filter((item) => item && (item.time || item.event));
  const message = settings.programMessage || settings.weddingMessage || "";

  const scheme = getColorScheme(settings.colorSchemeId)?.colors || {};
  const ink = Array.isArray(scheme.ink)
    ? rgb(scheme.ink[0] / 255, scheme.ink[1] / 255, scheme.ink[2] / 255)
    : rgb(45 / 255, 40 / 255, 34 / 255);

  const pageCount = Math.max(1, Math.ceil(items.length / slots));
  const output = await PDFDocument.create();

  for (let p = 0; p < pageCount; p++) {
    // A fresh copy per page: field names repeat across pages, so each page
    // is filled and flattened on its own before being merged.
    const doc = await PDFDocument.load(templateBytes);
    const form = doc.getForm();
    const serif = await doc.embedFont(StandardFonts.TimesRoman);
    const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
    const serifItalic = await doc.embedFont(StandardFonts.TimesRomanItalic);
    let fallback = null;

    const fill = async (name, value, font, style) => {
      if (!value) return;
      let field;
      try {
        field = form.getTextField(name);
      } catch {
        return; // not on this template
      }
      try {
        applyText(field, String(value), font, style, ink);
      } catch {
        // Characters outside WinAnsi (Times can't encode them) — use Helvetica.
        try {
          fallback ||= await doc.embedFont(StandardFonts.Helvetica);
          applyText(field, String(value), fallback, style, ink);
        } catch {
          /* leave this one field blank rather than failing the download */
        }
      }
    };

    const batch = items.slice(p * slots, p * slots + slots);
    for (let i = 0; i < batch.length; i++) {
      const n = i + 1;
      const item = batch[i];
      await fill(`programTime_${n}`, item.time, serifBold, FIELD_STYLES.programTime);
      await fill(`programEvent_${n}`, item.event, serif, FIELD_STYLES.programEvent);
      await fill(
        `programDescription_${n}`,
        item.description,
        serifItalic,
        FIELD_STYLES.programDescription,
      );
    }

    if (p === pageCount - 1) {
      await fill("additionalMessage", message, serifItalic, FIELD_STYLES.additionalMessage);
    }

    form.flatten();
    const [page] = await output.copyPages(doc, [0]);
    output.addPage(page);
  }

  return output.save();
}

async function fetchTemplate(url) {
  try {
    // Firebase Storage has no CORS headers, so go through the same-origin proxy first.
    let res = await fetch(`/api/public/invitation-template?url=${encodeURIComponent(url)}`);
    if (!res.ok) res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.arrayBuffer();
  } catch (err) {
    throw new ProgramTemplateError(
      "FETCH_FAILED",
      `Couldn't fetch the program template: ${err.message}`,
    );
  }
}

/**
 * Downloads the uploaded program filled with the order of the day.
 * A non-fillable upload is opened unchanged, as before.
 */
export async function downloadFilledProgramTemplate(settings) {
  const url = settings.programPdfUrl;
  if (!url) throw new ProgramTemplateError("NO_TEMPLATE", "No program PDF has been uploaded.");

  const bytes = await fetchTemplate(url);
  const pdfLib = await import("pdf-lib");

  let filled;
  try {
    filled = await fillProgramTemplateBytes(bytes, settings, pdfLib);
  } catch (err) {
    if (err instanceof ProgramTemplateError && err.code === "NOT_FILLABLE") {
      // Finished design with nothing to fill: hand it over unchanged. (A
      // download, not window.open, since popups after an await get blocked.)
      downloadBlob(new Blob([bytes], { type: "application/pdf" }), "wedding-program.pdf");
      return;
    }
    throw err;
  }

  downloadBlob(new Blob([filled], { type: "application/pdf" }), "wedding-program.pdf");
}
