import fs from 'node:fs'

// 只缓存静态图鉴。每次使用时校验文件，替换资源后下次查询即更新。
export function createAtlasCache(limit = 48) {
  const files = new Map()
  return function read(file, loader) {
    const stat = fs.statSync(file, { throwIfNoEntry: false })
    if (!stat) {
      files.delete(file)
      return loader()
    }
    const version = [stat.mtimeMs, stat.ctimeMs, stat.size, stat.ino].join('/')
    const entry = files.get(file)
    const value = entry?.version === version ? entry.value : loader()
    files.delete(file)
    files.set(file, { version, value })
    if (files.size > limit) files.delete(files.keys().next().value)
    return value
  }
}
