import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import lodash from 'lodash'

const defaults = fileURLToPath(new URL('../defSet/config.json', import.meta.url))
const directory = fileURLToPath(new URL('../config/', import.meta.url))
const file = fileURLToPath(new URL('../config/config.json', import.meta.url))
fs.mkdirSync(directory, { recursive: true })
if (!fs.existsSync(file)) {
  try {
    fs.copyFileSync(defaults, file, fs.constants.COPYFILE_EXCL)
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }
}

function readConfig(path) {
  const values = JSON.parse(fs.readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
  if (!lodash.isPlainObject(values)) throw new Error('配置文件应为 JSON 对象')
  return values
}

const base = readConfig(defaults)
const keys = Object.keys(base).flatMap(group => Object.keys(base[group]).map(key => group + '.' + key))
function normalize(key, value) {
  if (key === 'mhy.qrcode') {
    if (/^[0-3]$/.test(String(value)) && ['number', 'string'].includes(typeof value)) return Number(value)
    throw new Error('扫码绑定必须是 0、1、2 或 3')
  }
  if (value === true || value === 'true' || value === 1) return true
  if (value === false || value === 'false' || value === 0) return false
  throw new Error(key + ' 必须是开关值')
}

function load() {
  const data = lodash.defaultsDeep(readConfig(file), base)
  for (const key of keys) lodash.set(data, key, normalize(key, lodash.get(data, key)))
  return data
}

let cfg
try {
  cfg = load()
} catch (err) {
  console.error('[xiaoyao] 无法读取 config/config.json，已保留原文件，本次使用默认设置。' + err.message)
  cfg = lodash.cloneDeep(base)
}

let Cfg = {
  get(rote, def = '') {
    return lodash.get(cfg, rote, def)
  },
  set(rote, val) {
    Cfg.setMany({ [rote]: val })
  },
  // 接受锅巴的点分路径和嵌套对象。整批校验通过后再一次性写入。
  setMany(values) {
    const next = load()
    for (const key of keys) {
      const value = lodash.get(values, key)
      if (value !== undefined) lodash.set(next, key, normalize(key, value))
    }
    const temp = file + '.' + process.pid + '.tmp'
    try {
      fs.writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', 'utf8')
      fs.renameSync(temp, file)
    } finally {
      if (fs.existsSync(temp)) fs.unlinkSync(temp)
    }
    cfg = next
  },
  scale(pct = 1) {
    let scale = Cfg.get("sys.scale", 100);
    scale = Math.min(2, Math.max(0.5, scale / 100));
    pct = pct * scale;
    return `style=transform:scale(${pct})`;
  },
  isDisable(e, rote) {
    if (Cfg.get(rote, true)) {
      return false;
    }
    if (/^#*图鉴/.test(e.msg || "")) {
      return false;
    }
    return true;
  },
  /** 合并默认配置和用户配置 */
  merged() {
    return lodash.merge({}, cfg)
  }
};

export default Cfg;
