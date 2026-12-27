import {
  ElLoading,
  ElAlert, ElAside, ElCalendar, ElCard, ElCheckbox, ElCheckboxGroup,
  ElCol, ElContainer, ElDatePicker, ElDescriptions, ElDescriptionsItem, ElDialog,
  ElDivider, ElDrawer, ElEmpty, ElHeader, ElImage, ElInputNumber,
  ElMain, ElMenu, ElMenuItem, ElOption, ElPagination, ElPopconfirm,
  ElPopover, ElRadio, ElRadioButton, ElRadioGroup, ElRow, ElSelect,
  ElSkeleton, ElSubMenu, ElSwitch, ElTabPane, ElTable, ElTableColumn,
  ElTabs, ElTag, ElTimeline, ElTimelineItem, ElTooltip, ElTree,
  ElTreeSelect, ElUpload,
} from "element-plus";

/**
 * 首次进入登录以外的路由前注册管理控件。仅注册模板实际使用的组件和加载指令。
 * @param {import("vue").App} app 业务应用实例。 @returns {void} 不改变权限和路由。
 */
export function install(app) {
  const components = [
    ElAlert, ElAside, ElCalendar, ElCard, ElCheckbox, ElCheckboxGroup,
    ElCol, ElContainer, ElDatePicker, ElDescriptions, ElDescriptionsItem, ElDialog,
    ElDivider, ElDrawer, ElEmpty, ElHeader, ElImage, ElInputNumber,
    ElMain, ElMenu, ElMenuItem, ElOption, ElPagination, ElPopconfirm,
    ElPopover, ElRadio, ElRadioButton, ElRadioGroup, ElRow, ElSelect,
    ElSkeleton, ElSubMenu, ElSwitch, ElTabPane, ElTable, ElTableColumn,
    ElTabs, ElTag, ElTimeline, ElTimelineItem, ElTooltip, ElTree,
    ElTreeSelect, ElUpload,
  ];
  for (const component of components) app.component(component.name, component);
  app.use(ElLoading);
}
