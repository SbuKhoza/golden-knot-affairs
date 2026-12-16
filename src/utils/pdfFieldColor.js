/*
 * pdf-lib 1.17 has no `PDFTextField.setTextColor`. The text colour lives in
 * the field's default-appearance (/DA) string, which pdf-lib reads when it
 * regenerates the appearance, so set it there instead.
 */
export function setFieldTextColor(field, color) {
  if (typeof field.setTextColor === "function") {
    field.setTextColor(color);
    return;
  }
  const { red, green, blue } = color || {};
  if (![red, green, blue].every(Number.isFinite)) return;

  const fmt = (n) => Number(n.toFixed(4));
  const op = `${fmt(red)} ${fmt(green)} ${fmt(blue)} rg`;
  const da = field.acroField.getDefaultAppearance() || "/Helv 0 Tf";
  const stripped = da
    .replace(/[\d.\-]+\s+g(?=\s|$)/g, "")
    .replace(/[\d.\-]+\s+[\d.\-]+\s+[\d.\-]+\s+rg(?=\s|$)/g, "")
    .replace(/[\d.\-]+\s+[\d.\-]+\s+[\d.\-]+\s+[\d.\-]+\s+k(?=\s|$)/g, "")
    .trim();
  field.acroField.setDefaultAppearance(`${op} ${stripped}`);
}
