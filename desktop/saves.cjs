'use strict'

const fs = require('node:fs')
const path = require('node:path')

// Map localStorage keys to standalone JSON files inside <userData>/saves/
// so Steam Auto-Cloud can sync plain files without touching Chromium's LevelDB.
const KEY_FILES = {
  wuguang_cave_slots_v3: 'slots.json',
  wuguang_cave_active_slot_v3: 'active_slot.json',
  wuguang_cave_profile_v1: 'profile.json',
  wuguang_cave_settings_v1: 'settings.json',
  wuguang_cave_ocean_v1: 'ocean.json',
  wuguang_cave_region_v1: 'prefs.json',
  wuguang_coop_name_v1: 'prefs.json',
  wuguang_coop_public_v1: 'prefs.json',
  'cave.chart.players': 'prefs.json',
  wuguang_cave_lang_v1: 'prefs.json',
}

const PREF_KEYS = new Set([
  'wuguang_cave_region_v1',
  'wuguang_coop_name_v1',
  'wuguang_coop_public_v1',
  'cave.chart.players',
  'wuguang_cave_lang_v1',
])

const TRACKED_KEYS = new Set(Object.keys(KEY_FILES))

function atomicWrite(file, content) {
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = file + '.' + process.pid + '.' + Date.now() + '.tmp'
  fs.writeFileSync(tmp, content, 'utf8')
  try {
    fs.renameSync(tmp, file)
  } catch (err) {
    // On Windows an AV scanner can briefly lock the target; fall back cleanly.
    try {
      fs.copyFileSync(tmp, file)
      fs.unlinkSync(tmp)
    } catch {
      try { fs.unlinkSync(tmp) } catch {}
      throw err
    }
  }
}

function readJsonFile(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8')
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

class CloudSaveStore {
  constructor(dir) {
    this.dir = dir
    this.prefsCache = null
  }

  fileFor(name) {
    return path.join(this.dir, name)
  }

  ensureDir() {
    fs.mkdirSync(this.dir, { recursive: true })
  }

  // Returns { key: stringValue } for every cloud-backed key currently on disk.
  loadAll() {
    const out = {}
    if (!fs.existsSync(this.dir)) return out
    const singleFiles = [
      ['wuguang_cave_slots_v3', 'slots.json'],
      ['wuguang_cave_active_slot_v3', 'active_slot.json'],
      ['wuguang_cave_profile_v1', 'profile.json'],
      ['wuguang_cave_settings_v1', 'settings.json'],
      ['wuguang_cave_ocean_v1', 'ocean.json'],
    ]
    for (const [key, filename] of singleFiles) {
      const file = this.fileFor(filename)
      if (!fs.existsSync(file)) continue
      try {
        const raw = fs.readFileSync(file, 'utf8')
        // active_slot is stored as a JSON object { slot: "0" } or raw JSON string/number
        if (key === 'wuguang_cave_active_slot_v3') {
          const parsed = JSON.parse(raw)
          const val = typeof parsed === 'object' && parsed !== null ? parsed.slot : parsed
          if (val !== undefined && val !== null) out[key] = String(val)
        } else {
          // Validate JSON before injecting into localStorage
          JSON.parse(raw)
          out[key] = raw
        }
      } catch {
        // Ignore corrupted individual files rather than crashing startup
      }
    }
    const prefs = readJsonFile(this.fileFor('prefs.json'))
    if (prefs && typeof prefs === 'object' && !Array.isArray(prefs)) {
      this.prefsCache = { ...prefs }
      for (const k of PREF_KEYS) {
        if (typeof prefs[k] === 'string') out[k] = prefs[k]
      }
    }
    return out
  }

  setKey(key, value) {
    if (!TRACKED_KEYS.has(key) || typeof value !== 'string') return false
    if (Buffer.byteLength(value, 'utf8') > 8 * 1024 * 1024) return false
    this.ensureDir()
    if (PREF_KEYS.has(key)) {
      const cur = this.prefsCache || readJsonFile(this.fileFor('prefs.json')) || {}
      const next = { ...(typeof cur === 'object' && cur ? cur : {}), [key]: value }
      this.prefsCache = next
      atomicWrite(this.fileFor('prefs.json'), JSON.stringify(next, null, 2))
      return true
    }
    const filename = KEY_FILES[key]
    if (key === 'wuguang_cave_active_slot_v3') {
      atomicWrite(this.fileFor(filename), JSON.stringify({ slot: value }))
      return true
    }
    // Verify valid JSON payload for structured keys
    try {
      JSON.parse(value)
    } catch {
      return false
    }
    atomicWrite(this.fileFor(filename), value)
    return true
  }

  removeKey(key) {
    if (!TRACKED_KEYS.has(key)) return false
    if (PREF_KEYS.has(key)) {
      const cur = this.prefsCache || readJsonFile(this.fileFor('prefs.json')) || {}
      if (cur && typeof cur === 'object' && key in cur) {
        delete cur[key]
        this.prefsCache = cur
        atomicWrite(this.fileFor('prefs.json'), JSON.stringify(cur, null, 2))
      }
      return true
    }
    const file = this.fileFor(KEY_FILES[key])
    try { fs.unlinkSync(file) } catch {}
    return true
  }

  // Called once on startup when localStorage already has data but saves/ is missing keys
  migrate(entries) {
    if (!entries || typeof entries !== 'object') return 0
    let count = 0
    const existing = this.loadAll()
    for (const [key, value] of Object.entries(entries)) {
      if (!TRACKED_KEYS.has(key) || typeof value !== 'string') continue
      if (key in existing) continue
      if (this.setKey(key, value)) count++
    }
    return count
  }
}

module.exports = { CloudSaveStore, TRACKED_KEYS, KEY_FILES }
