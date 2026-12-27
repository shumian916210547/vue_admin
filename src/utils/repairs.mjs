/**
 * @param {string[][]} cells 解析所得源记录。 @returns {object[]} 每条保留原始序号，修正不修改原始文件。
 */
export function draftRows(cells) {
  return cells.map((values, i) => ({ line: i + 1, values: values.slice(), held: false }));
}

/**
 * @param {object[]} rows 本地草稿。 @param {string[]} mapping 源列到目标标识。
 * @param {boolean} [held] 是否选择暂缓项。 @returns {object} 保留本地行号供还原显示，忽略列永不进入投影。
 */
export function project(rows, mapping, held = false) {
  const selected = rows.filter((row) => row.held === held);
  return { lines: selected.map((row) => row.line), cells: selected.map((row) => row.values.filter((_, i) => !!mapping[i])) };
}

/**
 * @param {object[]} rows 正在编辑的行。 @param {number} column 源列下标。 @param {string} from 精确文本，空串表示空白格。
 * @param {string} to 新值。 @returns {number[]} 将发生实际改变的源数据序号，始终跳过暂缓项。
 */
export function matchLines(rows, column, from, to) {
  return rows.filter(({ held, values }) => {
    const value = values[column];
    return !held && value !== undefined && value !== to && (from === "" ? !value.trim() : value === from);
  }).map(({ line }) => line);
}
