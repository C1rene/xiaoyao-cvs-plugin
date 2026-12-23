import fs from 'node:fs'

function createDir(rootPath, path) {
  const directory = path.split('/').map(name => name.trim()).join('/')
  fs.mkdirSync(rootPath + directory, { recursive: true })
}

function readJSON(root, path) {
  const file = root + '/' + (path.endsWith('.json') ? path : path + '.json')
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) ?? {}
  } catch (error) {
    if (error.code !== 'ENOENT') globalThis.logger?.warn?.(`[图鉴] 无法读取资源 ${path}`)
    return {}
  }
}

export default { createDir, readJSON }
