import plugin from '../../../lib/plugins/plugin.js'
import * as Atlas from '../apps/index.js'
import { replyDeleteSk } from '../apps/user.js'
import { currentDeleteMenu } from '../model/skDeleteMenu.js'
import { render } from './render.js'

const routes = Object.entries(Atlas.rule).map(([fn, rule]) => [fn, new RegExp(rule.reg)])
// 星铁前缀先匹配星铁图鉴，未命中时仍允许原神图鉴接手。
const srRoutes = routes.slice()
const gsIndex = routes.findIndex(([fn]) => fn === 'AtlasAlias')
const srIndex = routes.findIndex(([fn]) => fn === 'srAtlasAlias')
srRoutes[gsIndex] = routes[srIndex]
srRoutes[srIndex] = routes[gsIndex]

export class atlas extends plugin {
  constructor (e) {
    let rule = {
      reg: '.+',
      fnc: 'dispatch',
      log: false
    }
    super({
      name: 'xiaoyao-cvs-plugin',
      desc: '图鉴插件',
      event: 'message',
      priority: 50,
      rule: [rule],
    })
  }

  // 在框架过滤非指令和纯图片之前，仅接管发起人在原会话中的下一条消息。
  getContext (type, isGroup) {
    if (!type && !isGroup) {
      const menu = currentDeleteMenu(this.e)
      if (menu) return { onDeleteReply: menu }
    }
    return super.getContext?.(type, isGroup)
  }

  async onDeleteReply (menu) {
    try {
      return await replyDeleteSk(this.e, menu)
    } catch (error) {
      logger.error('[SK删除] 处理选择失败', error?.name)
      await this.e.reply('删除 SK 时发生错误，请核对绑定情况。')
      return true
    }
  }

  accept () {
    this.e.original_msg = this.e.original_msg || this.e.msg
  }

  async dispatch (e) {
    let msg = e.original_msg || ''
    if (!msg) {
      return false
    }
    msg = msg.replace(/#|＃/, '#').trim()
    // 仅展开这两条指令的游戏前缀，不改写其他插件收到的消息。
    const shortcut = /^([,，.．。｡])(刷新ck|扫码登录)$/.exec(msg)
    if (shortcut) {
      const prefix = /[,，]/.test(shortcut[1]) ? '#星布' : '#因缘'
      msg = prefix + shortcut[2]
    }
    const rules = /^(?:\*|#(?:星铁|星穹铁道))/.test(msg) ? srRoutes : routes
    for (const [fn, pattern] of rules) {
      if (Atlas[fn] && pattern.test(msg)) {
        let ret = await Atlas[fn](e, {
          render
        })
        if (ret === true) {
          return true
        }
      }
    }

    return false
  }
}
