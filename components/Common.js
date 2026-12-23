import { currentVersion, yunzaiVersion } from './Version.js'

const resources = process.cwd() + '/plugins/xiaoyao-cvs-plugin/resources/'
const copyright = `Created By Yunzai-Bot<span class="version">${yunzaiVersion}</span> & xiaoyao-cvs-Plugin<span class="version">${currentVersion}</span>`

export async function render(path, params, cfg) {
  const parts = path.split('/')
  const tpl = parts.pop()
  const app = parts.join('/')
  const image = await cfg.render(app, tpl, {
    ...params,
    _layout_path: resources,
    defaultLayout: resources + 'common/layout/default.html',
    sys: { scale: `style=transform:scale(${cfg.scale || 1})`, copyright }
  }, 'png')
  if (image) await cfg.e.reply(image)
  return true
}

export default { render }
