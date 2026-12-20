const { copyFileSync } = require('node:fs')
const { resolve } = require('node:path')

const root = resolve(__dirname, '..')
const source = resolve(root, 'README.md')
const destination = resolve(root, 'dist', 'angular-mocks-service-worker', 'README.md')

copyFileSync(source, destination)
