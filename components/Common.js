import { Cfg } from './index.js'
import { currentVersion, yunzaiVersion } from './Changelog.js'

const resources = process.cwd() + '/plugins/xiaoyao-cvs-plugin/resources/'
const copyright = `Created By Yunzai-Bot<span class="version">${yunzaiVersion}</span> & xiaoyao-cvs-Plugin<span class="version">${currentVersion}</span>`

async function renderPage(app, tpl, params, cfg, root, layout, format) {
  const image = await cfg.render(app, tpl, {
    ...params,
    _layout_path: root,
    _tpl_path: resources + 'common/tpl/',
    defaultLayout: layout + 'default.html',
    elemLayout: layout + 'elem.html',
    sys: { scale: Cfg.scale(cfg.scale || 1), copyright }
  }, format)
  const reply = image ? await cfg.e.reply(image) : true
  return cfg.retMsgId ? reply : true
}

export function render(path, params, cfg) {
  const parts = path.split('/')
  const tpl = parts.pop()
  return renderPage(parts.join('/'), tpl, params, cfg, resources, resources + 'common/layout/', 'png')
}

export function render_path(path, params, cfg, layoutPath) {
  const [app, tpl] = path.split('/')
  const layout = process.cwd() + layoutPath
  return renderPage(app, tpl, params, cfg, layout, layout, 'jpeg')
}

export default { render, render_path, cfg: Cfg.get, isDisable: Cfg.isDisable }
