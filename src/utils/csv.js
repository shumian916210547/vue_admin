/**
 * 序列化 CSV 单元格，防止 Excel 等电子表格将不可信文本解释为公式。
 * @param {unknown} value 单元格原始值；空值使用空字符串。
 * @returns {string} 已转义引号并包裹双引号的 CSV 单元格。
 */
export const escapeCell = (value) => {
  let text = String(value ?? "");
  // 表格软件可能忽略前导空白、控制字符或将全角操作符转换为 ASCII。
  if (/^[\s\u0000-\u001F\u007F-\u009F]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
};

export class CsvSheet {
  /**
   * 构建带 CRLF 换行的 CSV 内容；每一格均经过公式注入防护。
   * @param {unknown[]} columns 标题行。
   * @param {unknown[][]} rows 数据行。
   */
  constructor(columns, rows) {
    this.content = [columns, ...rows]
      .map((row) => row.map(escapeCell).join(","))
      .join("\r\n");
  }

  /**
   * 触发浏览器下载，并在下载启动后释放 Blob URL。
   * @param {string} fileName CSV 文件名称。
   * @returns {void} 浏览器下载副作用；触发失败时异常由调用者处理。
   */
  download(fileName) {
    const blob = new Blob(["\uFEFF", this.content], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    try {
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
    } finally {
      link.remove();
      // Safari 等浏览器可能异步读取下载地址，不能在 click 同一事件循环内撤销。
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}
