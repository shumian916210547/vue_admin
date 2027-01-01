/**
 * 按 Excel 风格双引号解析逗号、分号或制表符表，拒绝错列和超限，不推断公式或编码。
 * @param {string} text 仅在当前浏览器读取的 UTF-8 文件内容。 @param {string} delimiter 分隔符。
 * @returns {{headers:string[],cells:string[][]}} 原始单元格，格式错误时整体拒绝，不执行脚本。
 */
export function parseSheet(text, delimiter) {
  if (!text || text.length > 65536 || new TextEncoder().encode(text).length > 65536 || text.includes("\0") || ![",", "\t", ";"].includes(delimiter)) throw new Error("请使用 64 KiB 以内的 UTF-8 CSV 或粘贴表格");
  const data = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = [];
  let line = [], cell = "", quoted = false, closed = false;
  for (let i = 0; i < data.length; i++) {
    const ch = data[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (data[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === delimiter || ch === "\n") {
      line.push(cell);
      if (line.length > 32) throw new Error("最多读取 32 个源列");
      cell = "";
      closed = false;
      if (ch === "\n") { lines.push(line); line = []; }
    } else if (closed || (ch === '"' && cell)) throw new Error("第 " + (lines.length + 1) + " 条记录的引号不完整");
    else if (ch === '"') quoted = true;
    else cell += ch;
  }
  if (quoted) throw new Error("末尾引号未闭合");
  if (!data.endsWith("\n")) lines.push([...line, cell]);
  if (lines.length < 2 || lines.length > 21) throw new Error("需要一行表头和 1 至 20 行数据");
  const headers = lines.shift().map((item) => item.trim());
  if (headers.length > 32 || headers.some((title) => !title || title.length > 80) || new Set(headers).size !== headers.length) throw new Error("表头为空、过长或重复");
  const failed = lines.findIndex((row) => row.length !== headers.length);
  if (failed !== -1) throw new Error("第 " + (failed + 1) + " 条数据与表头列数不一致。表头 " + headers.length + " 列，该行 " + lines[failed].length + " 列");
  return { headers, cells: lines };
}

/**
 * @param {string[]} headers 唯一源表头。 @param {object[]} columns 已授权标量字段。
 * @param {object} saved 本人已保存映射。 @returns {string[]} 已保存且仍有效时按标题匹配，重名不猜测。
 */
export function align(headers, columns, saved = {}) {
  return headers.map((header) => {
    const index = saved.headers?.indexOf(header) ?? -1;
    if (index >= 0) return columns.some((item) => item.key === saved.keys[index]) ? saved.keys[index] : "";
    const choices = columns.filter((item) => item.label === header || item.key === header);
    return choices.length === 1 ? choices[0].key : "";
  });
}
