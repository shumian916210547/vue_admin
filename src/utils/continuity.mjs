const rights = { query: "查看", insert: "新增", edit: "编辑", remove: "删除" };
const keys = Object.keys(rights);
/** @param {object} row 当前矩阵行。 @returns {string[]} 仅计算已选菜单且具有查看的配置项，不展开组织或实际用户。 */
function granted(row) { return row?.listed && row.query ? ["query", ...keys.filter((key) => row.write.includes(key))] : []; }
/** @param {object} row 当前矩阵行。 @returns {string} 保留无查看、历史按钮等矛盾，不能当作业务操作授权。 */
function describe(row) {
  if (!row) return "无配置";
  return [row.listed ? "已选" : "未选", row.query ? "查看" : "无查看", ...row.write.map((key) => rights[key])].join("、");
}
/** @param {string[]} actions 查询和写操作。 @returns {string} 纯文本动作名称。 */
function words(actions) { return actions.map((key) => rights[key]).join("、"); }

/**
 * @param {object} report 当前一次管理员检查。 @returns {object|null} 用本次序号关联同名岗位、页面和有效人数。
 * 不向外部发送数据，无权限写入。旧接口缺少汇总时关闭交接功能。
 */
export function continuity(report) {
  const source = report?.continuity;
  if (!source) return null;
  const roles = source.roles.map((role, i) => ({ label: role.name + "（岗" + (i + 1) + "）", members: role.members, pages: new Map() }));
  const pages = source.pages.map((page, i) => ({
    label: page.name + "（页" + (i + 1) + "）", menu: page.menu,
    staff: Object.fromEntries(keys.map((key) => [key, []])),
  }));
  for (const row of report.matrix) {
    const role = roles[row.roleNo], page = pages[row.pageNo];
    role.pages.set(row.pageNo, row);
    if (!role.members) continue;
    for (const key of granted(row)) page.staff[key].push(role);
  }
  const groups = new Map();
  const posts = roles.map((role) => {
    const profile = [...role.pages].sort(([a],[b]) => a - b).map(([n, row]) => [n, describe(row)]);
    if (profile.length) {
      const signature = JSON.stringify(profile);
      if (!groups.has(signature)) groups.set(signature, []);
      groups.get(signature).push(role);
    }
    const counts = keys.map((key) => [...role.pages.values()].filter((row) => granted(row).includes(key)).length);
    return {
      title: role.label, badge: role.members + " 人", area: "position",
      note: keys.map((key,i) => rights[key] + " " + counts[i] + " 页").join(" · "),
      warning: !role.members || !counts[0],
      tags: [!role.members && "empty", !counts[0] && "none", counts[3] && "remove"],
    };
  });
  const twins = [...groups.values()].filter((group) => group.length > 1).map((group) => ({
    title: group.map((role) => role.label).join("、"), badge: group.length + " 个岗位", area: "position",
    note: group[0].pages.size + " 页的菜单选择和四项权限配置相同，仍须核对系统权限、组织和实际用途。",
    tags: [], warning: false,
  }));
  const coverage = pages.map(({ label, menu, staff }) => {
    const count = staff.query.length;
    const total = staff.query.reduce((sum, role) => sum + role.members, 0);
    const single = keys.slice(1).filter((key) => staff[key].length === 1);
    const notes = [menu ? "菜单已挂载" : "菜单不可见", total + " 人有查询配置",
      ...keys.slice(1).map((key) => rights[key] + " " + staff[key].length + " 岗")];
    if (count === 1) notes.push("唯一查询岗 " + staff.query[0].label);
    for (const key of single) notes.push("唯一" + rights[key] + "岗 " + staff[key][0].label);
    return { title: label, area: "position", badge: count + " 个在用岗", note: notes.join(" · "),
      tags: [!count && "none", count === 1 && "single", single.length && "critical", !menu && "hidden"],
      warning: count <= 1 || single.length > 0 || !menu };
  });
  return { roles, pages, posts, twins, coverage };
}

/**
 * @param {object} index 本次配置汇总。 @param {number} left 基准岗位序号。 @param {number} right 对照岗位序号。
 * @returns {object[]} 两岗有配置的页面并集，逐页比较选择和权限，无副作用。
 */
export function compare(index, left, right) {
  const first = index.roles[left], second = index.roles[right];
  if (!first || !second || left === right) return [];
  const ids = new Set([...first.pages.keys(), ...second.pages.keys()]);
  return [...ids].map((n) => {
    const a = first.pages.get(n), b = second.pages.get(n);
    const same = describe(a) === describe(b);
    return { title: index.pages[n].label, badge: same ? "相同" : !a ? "仅对照" : !b ? "仅基准" : "有差异",
      note: first.label + " " + describe(a) + " → " + second.label + " " + describe(b), area: "position",
      tags: [same ? "same" : "diff", !a && "right", !b && "left"], warning: !same };
  });
}

/**
 * @param {object} index 本次配置汇总。 @param {number} selected 暂时移出的普通岗位序号。
 * @returns {object[]} 只针对在用岗位的已有查询配置，计算哪些操作不再有其他在用岗承接。不会改变岗位或成员。
 */
export function handover(index, selected) {
  const role = index.roles[selected];
  if (!role?.members) return [];
  return [...role.pages].filter(([,row]) => granted(row).length).map(([n,row]) => {
    const page = index.pages[n];
    const lost = granted(row).filter((key) => page.staff[key].length === 1);
    const remaining = page.staff.query.filter((item) => item !== role);
    const note = [role.label + " 暂离 " + role.members + " 人", lost.length ? "缺少 " + words(lost) : "所有操作均有其他在用岗",
      "剩余查询岗 " + remaining.length + " 个、" + remaining.reduce((sum, item) => sum + item.members, 0) + " 人"];
    if (!page.menu) note.push("菜单不可见");
    return { title: page.label, note: note.join(" · "), badge: lost.length ? "待交接" : "有配置", area: "position",
      tags: [lost.length ? "lost" : "ok", ...lost], warning: !!lost.length };
  });
}
