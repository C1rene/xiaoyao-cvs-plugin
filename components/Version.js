import fs from 'node:fs'

export const currentVersion = '1.3.0'
export const yunzaiVersion = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
