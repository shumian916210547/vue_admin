const labels = { type:"类型", label:"名称", search:"查询", listed:"列表", required:"必填", disabled:"禁用", target:"关联目标" };

/**
 * @param {object[]} tables 当前管理员可见的业务配置。 @returns {object[]} 检索索引与人工复核线索，不包含业务数据。
 * 仅归纳当前可见字段，不断言隐藏查询或同名配置不符合企业规则。
 */
export function indexFields(tables) {
  return tables.flatMap(table => {
    const frequencies = new Map();
    for (const field of table.fields) {
      const label = field.label.trim().toLowerCase();
      if (label) frequencies.set(label,(frequencies.get(label)||0)+1);
    }
    return table.fields.map(field => {
      const hints = [];
      if (!field.label) hints.push("缺显示名");
      else if (frequencies.get(field.label.trim().toLowerCase()) > 1) hints.push("同表显示名重复");
      if (field.required && field.disabled) hints.push("必填但禁用");
      if (field.search && !field.listed) hints.push("可查但不在列表");
      return { ...field, owner:table.key, table:table.label, hints,
        text:[table.key,table.label,field.key,field.label,field.target].join(" ").toLowerCase() };
    });
  });
}

/**
 * @param {object} left 基准配置。 @param {object} right 对比配置。
 * @returns {object[]} 同名技术键的实质差异及两侧缺项，不做改表和数据转换。
 */
export function compareTables(left,right) {
  if (!left || !right || left.key === right.key) return [];
  const a = new Map(left.fields.map(f => [f.key,f]));
  const b = new Map(right.fields.map(f => [f.key,f]));
  const changes = [];
  for (const key of [...new Set([...a.keys(),...b.keys()])].sort()) {
    const x = a.get(key), y = b.get(key);
    const differences = !x ? ["仅右表"] : !y ? ["仅左表"] : Object.keys(labels)
      .filter(k => x[k] !== y[k])
      .map(k => labels[k] + " " + valueText(x[k]) + " → " + valueText(y[k]));
    if (differences.length) changes.push({key,differences});
  }
  return changes;
}
/** @param {string|boolean} value 字段属性。 @returns {string} 区分否和空值。 */
function valueText(value) { return typeof value === "boolean" ? value ? "是" : "否" : value || "空"; }

/**
 * @param {object[]} tables 当前企业验证过的结构。 @param {string} start 待改动的表。
 * @returns {object[]} 反向广度优先，列出所有可达的引用边及其最近层级，环和自引用不重复遍历。
 */
export function incoming(tables,start) {
  const links = new Map();
  for (const table of tables) {
    for (const field of table.fields) {
      if (!field.target) continue;
      if (!links.has(field.target)) links.set(field.target,[]);
      links.get(field.target).push({ owner:table.key,key:field.key,target:field.target });
    }
  }
  const queue = [start], depths = new Map([[start,0]]), result = [];
  for (let i=0; i<queue.length; i++) {
    const dest = queue[i], depth = depths.get(dest) + 1;
    for (const edge of links.get(dest) || []) {
      result.push({...edge,depth});
      if (!depths.has(edge.owner)) {
        depths.set(edge.owner,depth);
        queue.push(edge.owner);
      }
    }
  }
  return result;
}
