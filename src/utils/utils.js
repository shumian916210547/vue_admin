/**
 * 复制表单与详情数据，保留日期、空值和循环引用；函数按引用保留，避免执行字符串代码。
 * @param {unknown} payload 必填，要复制的数据；允许 null、undefined 和函数。
 * @param {Map<object, object>} [map=new Map()] 可选，本次递归已复制对象的引用表。
 * @returns {unknown} 独立的数据副本；原始值和函数直接返回，无外部副作用。
 */
export const deepClone = (payload, map = new Map()) => {
  if (payload === null || typeof payload !== "object") return payload;
  if (map.has(payload)) return map.get(payload);
  if (payload instanceof Date) return new Date(payload.getTime());
  if (payload instanceof RegExp) return new RegExp(payload.source, payload.flags);
  const res = Array.isArray(payload) ? [] : Object.create(Object.getPrototypeOf(payload));
  map.set(payload, res);
  Reflect.ownKeys(payload).forEach((key) => {
    Object.defineProperty(res, key, {
      ...Object.getOwnPropertyDescriptor(payload, key),
      ...(Object.prototype.hasOwnProperty.call(Object.getOwnPropertyDescriptor(payload, key), "value")
        ? { value: deepClone(payload[key], map) }
        : {}),
    });
  });
  return res;
};

/**
 * 
 * @param {*} fn 
 * @param {*} wait 
 * @returns 
 */
/* 防抖 */
export const debounce = (fn, wait) => {
  let timer = null;
  return () => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(fn, wait);
  };
};

/**
 * 
 * @param {*} arr 
 * @param {*} key 
 * @returns 
 */
/* 处理图片数组转string */
export const arrayImgsToString = (arr, key) => {
  let urls = "";
  arr.forEach((item, index) => {
    urls += item[key];
    if (index != 0 && index != arr.length - 1) {
      urls += ",";
    }
  });
  return urls;
};

/**
 * 
 * @param {*} arr1 
 * @param {*} arr2 
 * @returns 
 */
/* 判断数组相同 */
export const arraysContentAreEqual = (arr1, arr2) => {
  if (arr1.length !== arr2.length) {
    return false;
  }
  const sortedArr1 = arr1.slice().sort();
  const sortedArr2 = arr2.slice().sort();
  return sortedArr1.every((value, index) => value === sortedArr2[index]);
};

/* 判断数据类型 */
export const dataDefault = (payload) => {
  switch (payload) {
    case "Array":
      return [];
    case "Object":
      return {};
    default:
      return undefined;
  }
};
