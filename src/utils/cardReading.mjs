import { decimal, quantity } from "./quantity.mjs";

/**
 * @param {object[]} columns 当前卡片可见列。 @param {object} fields 元数据。
 * @returns {object[]} 仅允许普通标量列，排除图片、密码和嵌套结构，避免借检索展示别的内容。
 */
export function readable(columns, fields) {
  return columns.filter(({ key }) => {
    const field = fields[key];
    return !["image", "avatar"].includes(key) && field?.editComponent !== "ElInputPassword" &&
      ["String", "Boolean", "Date", "Number"].includes(field?.type);
  });
}

/**
 * @param {object[]} entries 当前页行及原始下标。 @param {object} options 含列、焦点列、检索词、空值条件、组内顺序。
 * @param {Function} format 读取可见单元格的展示值，仅在使用对应条件时调用。
 * @returns {object[]} 保留原顺序和原对象引用。空值不吞掉数字 0 或布尔否。关键词按展示文本匹配。
 */
export function selectCards(entries, { columns, focus, keyword, missing }, format) {
  const term = keyword.trim().toLowerCase();
  const targets = focus ? [focus] : columns;
  if (!term && (!missing || !focus)) return entries;
  return entries.filter(({ row }) => targets.some((column) => {
    const text = String(format(column, row) ?? "").trim();
    if (missing && focus) return !text;
    return text.toLowerCase().includes(term);
  }));
}

/**
 * @param {object[]} entries 所有匹配行及原始下标。
 * @param {string} group 可选分组键。 @param {string} key 可选数值键。
 * @param {string} direction 组内排序 asc、desc 或空。
 * @returns {object[]} 按原始标量建组，缺量永远在末尾，精确合计有效数字并报告样本数，未填写不当零。
 */
export function groupCards(entries, group, key, direction) {
  const sections = new Map();
  for (const item of entries) {
    const label = group ? item.row[group] ?? null : null;
    if (!sections.has(label)) {
      const title = label === null ? "未填写" : typeof label === "boolean" ? (label ? "是" : "否") : JSON.stringify(label);
      sections.set(label, { id: sections.size, title, items: [], sum: 0n, count: 0 });
    }
    const section = sections.get(label);
    section.items.push(item);
    if (!key || !Number.isFinite(item.row[key])) continue;
    section.sum += quantity(item.row[key]);
    section.count++;
  }
  return [...sections.values()].map((section) => {
    if (key && direction) section.items.sort((a, b) => {
      const x = a.row[key], y = b.row[key];
      if (!Number.isFinite(x) || !Number.isFinite(y)) return Number(Number.isFinite(y)) - Number(Number.isFinite(x));
      return direction === "desc" ? y - x : x - y;
    });
    return { ...section, sum: section.count ? decimal(section.sum) : "无样本" };
  });
}
