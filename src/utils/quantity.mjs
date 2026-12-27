const scale = 324;
export const unit = 10n ** BigInt(scale);

/**
 * @param {number|string} input 台账返回的有限数值或剪贴板十进制文本。
 * @returns {bigint|null} 按台账实际显示值和粘贴原文换成同尺度整数，超长、非十进制、极端量级拒绝。
 * 单元格原文不先转浮点，避免大整数、十进制相减及容差边界误判。无法还原入库前已丢失的精度。
 */
export function quantity(input) {
  const text = typeof input === "string" ? input.trim() : String(input);
  if (text.length > 640 || !Number.isFinite(Number(text))) return null;
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!match || (!match[2] && !match[3]) || (match[4] && typeof input !== "number")) return null;
  const exponent = scale + Number(match[4] || 0) - (match[3]?.length || 0);
  if (exponent < 0) return null;
  return BigInt((match[1] || "") + match[2] + (match[3] || "")) * 10n ** BigInt(exponent);
}

/** @param {bigint} amount 同尺度整数数量。 @returns {string} 出表时去除小数末尾多余零，不用科学记数法。 */
export function decimal(amount) {
  const raw = (amount < 0n ? -amount : amount).toString().padStart(scale + 1, "0");
  const digits = raw.slice(-scale).replace(/0+$/, "");
  return (amount < 0n ? "-" : "") + raw.slice(0, -scale) + (digits ? "." + digits : "");
}
