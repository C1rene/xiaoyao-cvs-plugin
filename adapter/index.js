import plugin from '../../../lib/plugins/plugin.js'
import * as Atlas from '../apps/index.js'
import { render } from './render.js'
import { checkAuth, getMysApi } from './mys.js'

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
      fnc: 'dispatch'
    }
    super({
      name: 'xiaoyao-cvs-plugin',
      desc: '图鉴插件',
      event: 'message',
      priority: 50,
      rule: [rule],
    })
    Object.defineProperty(rule, 'log', {
      get: () => !!this.isDispatch
    })
  }

  accept () {
    this.e.original_msg = this.e.original_msg || this.e.msg
  }

  async dispatch (e) {
    let msg = e.original_msg || ''
    if (!msg) {
      return false
    }
    e.checkAuth = async function (cfg) {
      return await checkAuth(e, cfg)
    }
    e.getMysApi = async function (cfg) {
      return await getMysApi(e, cfg)
    }
    msg = msg.replace(/#|＃/, '#').trim()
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
