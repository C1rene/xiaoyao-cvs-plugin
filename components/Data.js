import fs from 'node:fs'

function createDir(rootPath = '', path = '', includeFile = false) {
  if (includeFile || !path) return
  const directory = path.split('/').map(name => name.trim()).join('/')
  fs.mkdirSync(rootPath + directory, { recursive: true })
}

function readJSON(root, path) {
  const file = root + '/' + (path.endsWith('.json') ? path : path + '.json')
  if (!fs.existsSync(file)) return {}
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export default { createDir, readJSON }
