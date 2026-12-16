'use strict'

// Electron consumes --debug as an obsolete Node switch before loading main.
const args = process.argv.slice(2).map(arg => arg === '--debug' ? '--cave-debug' : arg)
const child = require('node:child_process').spawn(require('electron'), ['.', ...args], { stdio: 'inherit' })
child.on('exit', code => { process.exitCode = code ?? 1 })
