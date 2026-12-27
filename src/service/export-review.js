import { request } from "@/service/api-client";

/**
 * @param {string} className 已打开业务表。
 * @param {object[]} rows 当前确认的有序行，只传标识，不上传原值。
 * @param {object[]} columns 已选展示列。
 * @param {Function} valid 请求期间未关闭、未切换范围时为真。
 * @returns {Promise<boolean>} 每段重新授权、核对行数和版本，期间取消则返回 false。旧 API 仍按标识重查但不支持列校验。
 */
export async function verifyOutput(className, rows, columns, valid) {
  for (let start = 0; start < rows.length; start += 500) {
    if (!valid()) return false;
    const part = rows.slice(start, start + 500);
    const ids = part.map((item) => item.objectId);
    const res = await request({ method: "post", url: "/data/query", data: {
      className, filters: [{ field: "objectId", operator: "containedIn", value: ids }], select: ["updatedAt"],
      limit: ids.length, exportColumns: columns.map((item) => item.key),
    } });
    if (!valid()) return false;
    const versions = new Map(res.data.map((item) => [item.objectId, item.updatedAt]));
    if (res.count !== part.length || versions.size !== part.length ||
        part.some((item) => !item.updatedAt || versions.get(item.objectId) !== item.updatedAt)) {
      throw Object.assign(new Error("已选记录发生变化或不再可见，请关闭并刷新列表"), { code: "EXPORT_STALE" });
    }
  }
  return valid();
}
