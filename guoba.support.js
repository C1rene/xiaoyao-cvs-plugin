import {
	Cfg
} from "./components/index.js";
/**
 *  支持锅巴
 *  锅巴插件：https://gitee.com/guoba-yunzai/guoba-plugin.git
 *  组件类型，可参考 https://vvbin.cn/doc-next/components/introduction.html
 *  https://antdv.com/components/overview-cn/
 */

export function supportGuoba() {
  return {
    pluginInfo: {
      name: 'xiaoyao-cvs-plugin',
      title: 'xiaoyao-cvs-Plugin',
      author: '@逍遥 @cvs',
      authorLink: 'https://gitee.com/Ctrlcvs',
      link: 'https://gitee.com/Ctrlcvs/xiaoyao-cvs-plugin',
      isV3: true,
      description: '提供原神、星穹铁道图鉴及账号凭证管理功能',
      // 显示图标，此为个性化配置
      // 图标可在 https://icon-sets.iconify.design 这里进行搜索
      icon: 'mdi:stove',
      // 图标颜色，例：#FF0000 或 rgb(255, 0, 0)
      iconColor: '#6bb9dd',
    },
    // 配置项信息
    configInfo: {
      // 配置项 schemas
      schemas: [
        { component: 'SOFT_GROUP_BEGIN', label: '图鉴设置' },
        {
          field: 'sys.Atlas', label: '图鉴匹配查询', component: 'Switch',
          bottomHelpMessage: '开启后需带“图鉴”后缀。关闭后可直接使用 # 加名称查询。'
        },
        {
          field: 'sr.Search', label: '星铁图鉴查询', component: 'Switch',
          bottomHelpMessage: '启用星铁角色和光锥图鉴。'
        },
        {
          field: 'sr.Atlas', label: '星铁图鉴匹配查询', component: 'Switch',
          bottomHelpMessage: '开启后需带“图鉴”后缀。关闭后可用 *昔涟 等简写。'
        },
        {
          field: 'Atlas.all', label: '图鉴目录开关', component: 'Switch',
          bottomHelpMessage: '控制原神图鉴查询及目录。'
        },
        { component: 'SOFT_GROUP_BEGIN', label: '系统设置' },
        {
          field: 'ck.sk', label: '拦截绑定ck自动获取stoken', component: 'Switch',
          bottomHelpMessage: '与 #图鉴设置获取sk 共用开关。'
        },
        {
          field: 'mhy.qrcode', label: '扫码绑定', component: 'Select',
          componentProps: {
            allowClear: false,
            options: [
              { label: '0 · 不限制', value: 0 },
              { label: '1 · 仅限群聊', value: 1 },
              { label: '2 · 仅限私聊', value: 2 },
              { label: '3 · 禁用', value: 3 }
            ]
          }
        },
        {
          field: 'sys.help', label: '图鉴作为默认帮助', component: 'Switch',
          bottomHelpMessage: '关闭后仍可使用 #图鉴帮助。'
        }
      ],
      getConfigData() {
        return Cfg.merged()
      },
      setConfigData(data, { Result }) {
        try {
          Cfg.setMany(data)
          return Result.ok({}, '保存成功~')
        } catch (error) {
          return Result.error('保存失败，' + error.message)
        }
      }
    },
  }
}
