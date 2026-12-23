import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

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
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('配置文件应为 JSON 对象')
  return values
}

const base = readConfig(defaults)
const keys = Object.keys(base).flatMap(group => Object.keys(base[group]).map(key => group + '.' + key))
function normalize(key, value) {
  if (key === 'mhy.qrcode') {
    if (Number.isInteger(value) && value >= 0 && value <= 3) return value
    throw new Error('扫码绑定必须是 0、1、2 或 3')
  }
  if (typeof value !== 'boolean') throw new Error(key + ' 必须是开关值')
  return value
}

// 只保留当前配置项，已有配置不从默认文件补字段。
function load() {
  const values = readConfig(file)
  const data = {}
  for (const key of keys) {
    const [group, field] = key.split('.')
    const value = values[group]?.[field]
    if (value !== undefined) (data[group] ??= {})[field] = normalize(key, value)
  }
  return data
}

let cfg
try {
  cfg = load()
} catch (err) {
  console.error('[xiaoyao] 无法读取 config/config.json，已保留原文件，本次使用默认设置。' + err.message)
  cfg = structuredClone(base)
}

let Cfg = {
  get(key, def = '') {
    const [group, field] = key.split('.')
    return cfg[group]?.[field] ?? def
  },
  set(rote, val) {
    Cfg.setMany({ [rote]: val })
  },
  // 接受锅巴的点分路径和嵌套对象。整批校验通过后再一次性写入。
  setMany(values) {
    const next = load()
    for (const key of keys) {
      const [group, field] = key.split('.')
      let value = Object.hasOwn(values, key) ? values[key] : values[group]?.[field]
      if (value === undefined) value = next[group]?.[field]
      if (key === 'mhy.qrcode' && typeof value === 'string' && /^[0-3]$/.test(value)) value = Number(value)
      next[group] ??= {}
      next[group][field] = normalize(key, value)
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
  merged() {
    return structuredClone(cfg)
  }
};

export default Cfg;
