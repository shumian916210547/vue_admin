import { data_dict } from "@/utils/dataDict";
import { CsvSheet, escapeCell } from "@/utils/csv";

/**
 * @param {object[]} columns 显式选择的有序列。
 * @param {object} options 标题模式、逐列别名、勾选的遮盖列集合。
 * @returns {object[]} 保留标识和展示标题。禁止输出空标题或相同标题，避免接收方误认列。
 */
export function headings(columns, options) {
  const seen = new Set();
  return columns.map((column) => {
    const key = column.key;
    const title = (options.keys ? key : options.aliases[key] ?? column.title).trim();
    if (!title || seen.has(title) || /[\r\n\x00]/.test(title)) throw new Error("标题不能为空、重复或跨行，请调整别名或改用字段标识");
    seen.add(title);
    return { key, title, mask: options.masked.includes(key) };
  });
}

/** @param {unknown} text 格式化单元格。 @returns {string} 仅保留长文本末四位，短内容全遮盖。 */
export function conceal(text) {
  const value = Array.from(String(text ?? ""));
  if (!value.length) return "";
  return value.length <= 4 ? "****" : "****" + value.slice(-4).join("");
}

/**
 * @param {object} col 当前已选列和遮盖策略。
 * @param {object} row 已验证业务行。
 * @param {object} fields 字段类型。
 * @param {boolean} typed 是否生成严格标量 JSON。
 * @returns {unknown} 可读或机器值，JSON 不嵌入关联对象和数组，非法类型抛错。
 */
export function cell(col, row, fields, typed) {
  const value = row[col.key];
  if (!typed && col.mask) return conceal(data_dict(col, row, fields));
  if (!typed) return data_dict(col, row, fields);
  const field = fields[col.key];
  if (!["Date", "Number", "String", "Boolean"].includes(field.type) ||
      ["ElUpload", "RichTextEditor", "ElInputPassword"].includes(field.editComponent)) {
    throw new Error("JSON 只支持基础标量，请取消勾选关联、附件或复杂列");
  }
  if (value == null) return null;
  if (col.mask) return conceal(data_dict(col, row, fields));
  if (field.type === "Date") {
    const iso = value?.__type === "Date" ? value.iso : value;
    if (typeof iso === "string" && Number.isFinite(Date.parse(iso))) return new Date(iso).toISOString();
  } else if (field.type === "Number" ? Number.isFinite(value) : typeof value === field.type.toLowerCase()) return value;
  throw new Error("字段与当前类型不一致，请刷新后核对");
}

/** @param {unknown} value 原始文本。 @returns {string} 控制符换为空格，避免值中的换行伪造下一条任务。 */
function line(value) { return String(value ?? "").replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu, " "); }

/**
 * @param {object[]} rows 已选择的原行。 @param {object[]} columns 当前交付标题与遮盖。
 * @param {object} fields 页面字段类型。 @param {string} format 交付格式。
 * @param {string[]} required 必填列。 @param {string[]} identity 组成唯一标识的 1–3 列，空数组关闭。
 * @returns {void} 按文件最终格式比较标识，空值或首处碰撞抛出选中行序号，不回显单元格。无网络和持久化。
 */
export function inspectDelivery(rows, columns, fields, format, required, identity) {
  const heading = (value) => format === "csv" ? escapeCell(value) : format === "checklist" ? line(value) : value;
  if (new Set(columns.map(col => heading(col.title))).size !== columns.length) throw new Error("转义后的标题重复，请调整别名");
  if (!required.length && !identity.length) return;
  const byKey = new Map(columns.map(col => [col.key, col]));
  const keys = [...new Set([...required, ...identity])];
  if (identity.length > 3 || keys.some(key => !byKey.has(key))) throw new Error("请核对校验列，标识最多三列");
  const seen = new Map();
  let size = 0;
  for (const [index, row] of rows.entries()) {
    const values = [];
    for (const key of keys) {
      const col = byKey.get(key);
      const value = cell(col, row, fields, format === "json");
      if (row[key] == null || (typeof row[key] === "string" && !row[key].trim()) || value == null || !String(value).trim()) {
        throw new Error(`所选第 ${index + 1} 行缺少 ${col.title}`);
      }
      if (identity.includes(key)) values.push(heading(value));
    }
    if (!identity.length) continue;
    const text = JSON.stringify(values);
    size += text.length;
    if (size > 4000000) throw new Error("标识合计过长，请缩小范围");
    if (seen.has(text)) throw new Error(`交付标识重复，所选第 ${seen.get(text)}、${index + 1} 行，请核对遮盖或组成列`);
    seen.set(text, index + 1);
  }
}

/**
 * @param {object[]} rows 按源顺序确认的行。
 * @param {object[]} columns 已验证输出列。
 * @param {object} fields 当前字段。
 * @param {string} format csv、json 或 checklist。
 * @returns {{content:string,ext:string,mime:string}} 仅导出明示的投影。CSV 复用公式转义，清点单为无脚本纯文本。
 */
export function artifact(rows, columns, fields, format) {
  inspectDelivery(rows, columns, fields, format, [], []);
  const values = rows.map((row) => columns.map((col) => cell(col, row, fields, format === "json")));
  if (format === "json") {
    const meta = columns.map(({ key, title, mask }) => ({ key, title, type: mask ? "String" : fields[key].type, masked: mask }));
    return { content: JSON.stringify({ format: "ledger-values-v1", columns: meta, rows: values }), ext: "json", mime: "application/json" };
  }
  if (format === "checklist") {
    const blocks = values.map((cells, index) => [
      `□ 第 ${index + 1} 项`, ...cells.map((value, i) => "  " + line(columns[i].title) + "　" + line(value)),
      "  实核 ________    差异 ________    经手人 ________",
    ].join("\r\n"));
    return { content: `清点交接单　共 ${rows.length} 项\r\n日期 __________　复核人 __________\r\n\r\n` + blocks.join("\r\n\r\n"),
      ext: "txt", mime: "text/plain" };
  }
  if (format !== "csv") throw new Error("导出格式无效");
  return { content: new CsvSheet(columns.map((col) => col.title), values).content, ext: "csv", mime: "text/csv" };
}

/** @param {string} name 受控表标识。 @param {object} file artifact 结果。 @returns {void} 下载并延迟撤销临时 URL。 */
export function deliver(name, file) {
  const blob = new Blob([file.ext === "json" ? "" : "\uFEFF", file.content], { type: file.mime + ";charset=utf-8" });
  const link = document.createElement("a");
  link.download = name + "." + file.ext;
  link.href = URL.createObjectURL(blob);
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}
