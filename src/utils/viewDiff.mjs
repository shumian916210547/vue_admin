/**
 * @param {object} stored 已核验的私有配置。 @param {object} draft 上次查询与当前布局。 @param {object} [cards] 草稿卡片。
 * @returns {string[]} 只报告变化要素和字段标识。精确清单按集合比较，区间端点保持顺序。无网络或持久化。
 */
export function viewDiff(stored, draft, cards) {
  const before = stored.view;
  const changes = [];
  const different = (a,b) => JSON.stringify(a) !== JSON.stringify(b);
  const normalize = value => Array.isArray(value) && value.every(part => typeof part === "string") ? [...value].sort() : value;
  for (const key of new Set([...Object.keys(before.where), ...Object.keys(draft.where)])) {
    if (different(normalize(before.where[key]), normalize(draft.where[key])) || before.exact[key] !== draft.exact[key]) {
      const type = !Object.hasOwn(before.where,key) ? "新增" : !Object.hasOwn(draft.where,key) ? "移除" : "更改";
      changes.push(type + "条件 · " + key);
    }
  }
  if (before.sort?.field !== draft.sort?.field || before.sort?.direction !== draft.sort?.direction) changes.push("排序改变");
  if (before.pageSize !== draft.pageSize) changes.push("每页条数 " + before.pageSize + " → " + draft.pageSize);
  if (before.density !== draft.density) changes.push("行间距改变");
  if (different(before.columns,draft.columns)) {
    const visible = draft.columns.filter(name => !before.columns.includes(name));
    const hidden = before.columns.filter(name => !draft.columns.includes(name));
    if (visible.length) changes.push("新增列 · " + visible.join("、"));
    if (hidden.length) changes.push("隐藏列 · " + hidden.join("、"));
    if (different(before.columns.filter(k => !hidden.includes(k)),draft.columns.filter(k => !visible.includes(k)))) changes.push("列顺序改变");
  }
  if (["mode","brief","group"].some(key => stored.cards?.[key] !== cards?.[key])) changes.push("卡片设置改变");
  return changes.length ? changes : ["条件与布局一致"];
}
