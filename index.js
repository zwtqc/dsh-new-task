/**
 * Host half of the task library: task folders under one root, a document
 * listing/download/info API for the browser panel, and first-prompt
 * auto-archiving that moves a new Session into its own `<task>-YYMMDD` folder.
 *
 * @module dsh-new-task
 */

import { createReadStream } from 'node:fs'
import {
  access, copyFile, mkdir, open, readdir, readFile, rename, stat, writeFile,
} from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import { createZip, readZip } from './zip.js'

/** Default library root; the row config can point anywhere else. */
const DEFAULT_ROOT = join(homedir(), 'Documents', 'DSH工作区')

/** Default Session workspace whose conversation gets auto-archived. */
const DEFAULT_ARCHIVE_FROM = join(homedir(), 'Documents', 'deepseek-harness', 'default-workspace')

/** Exact route that creates one task folder. */
const CREATE_PATH = '/api/dsh-new-task/folder'

/** Exact route that reports the configured root and its categories. */
const CONFIG_PATH = '/api/dsh-new-task/config'

/** Library routes. */
const TREE_PATH = '/api/dsh-library/tree'
const RAW_PATH = '/api/dsh-library/raw'
const DOWNLOAD_PATH = '/api/dsh-library/download'
const TEXT_PATH = '/api/dsh-library/text'
const META_PATH = '/api/dsh-library/meta'
const FAVORITE_PATH = '/api/dsh-library/favorite'
const ORGANIZE_PATH = '/api/dsh-library/organize'
const SHEET_PATH = '/api/dsh-library/sheet'
const EXPORT_PATH = '/api/dsh-library/export'
const IMPORT_PATH = '/api/dsh-library/import'

/** Longest accepted task name, in characters. */
const MAX_NAME_LENGTH = 48

/** Longest accepted category name, in characters. */
const MAX_CATEGORY_LENGTH = 24

/** Characters Windows forbids in a directory name, plus C0 controls. */
const ILLEGAL_NAME_CHARACTERS = /[<>:"/\\|?*\u0000-\u001f]/

/** Windows device names that cannot be used as a directory name. */
const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

/** Task folders end in `-YYMMDD` with an optional `-N` collision suffix. */
const TASK_FOLDER = /-\d{6}(-\d+)?$/

/** Files that never belong in a task listing. */
const SKIPPED_FILES = /^(~\$|\.)/

/** Source-code extensions shown under 代码. */
const CODE_EXTENSIONS = new Set([
  'py', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'vue', 'sh', 'ps1', 'bat', 'cmd', 'java', 'c', 'h', 'cpp', 'hpp',
  'go', 'rs', 'rb', 'php', 'cs', 'kt', 'swift', 'lua', 'pl', 'r', 'sql', 'css', 'scss', 'less', 'html', 'htm',
])

/** Image extensions shown under 图片. */
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg', 'tif', 'tiff'])

/** Tabular and raw-data extensions shown under 数据. */
const DATA_EXTENSIONS = new Set([
  'xlsx', 'xls', 'csv', 'tsv', 'json', 'jsonl', 'ndjson', 'txt', 'log', 'xml', 'yml', 'yaml', 'dmp', 'bin',
  'npy', 'npz', 'pkl', 'parquet', 'db', 'sqlite', 'sqlite3', 'h5', 'hdf5',
])

/** Report and document extensions shown under 报告. */
const DOCUMENT_EXTENSIONS = new Set(['doc', 'docx', 'pdf', 'ppt', 'pptx', 'md', 'markdown', 'rtf', 'odt', 'wps'])

/** Display order of the inferred document groups. */
const GROUP_ORDER = ['报告', '数据', '代码', '技能', '图片', '其他']

/** Group folder names; an organized task keeps its documents under these. */
const GROUP_NAMES = new Set(GROUP_ORDER)

/** Marker written into a task folder once its documents are grouped. */
const ORGANIZED_MARKER = '.dsh-library.json'

/**
 * Whether one path exists.
 * @param {string} path - absolute path.
 * @returns {Promise<boolean>} existence.
 */
async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

/**
 * Infer which purpose folder a document belongs to from its path, name, and
 * extension. This only groups the panel listing; it never moves files.
 * @param {string} rel - task-relative path with `/` separators.
 * @param {string} name - file name.
 * @param {string} ext - lower-case extension without the dot.
 * @returns {string} one of {@link GROUP_ORDER}.
 */
function inferGroup(rel, name, ext) {
  const segments = rel.split('/')
  const directories = segments.slice(0, -1)
  if (segments.length > 1 && GROUP_NAMES.has(segments[0])) return segments[0]
  if (segments.some(part => /^skill/i.test(part)) || /^skill\b/i.test(name)) return '技能'
  if (CODE_EXTENSIONS.has(ext)) return '代码'
  if (/报告|汇报|审核|总结|方案|说明|手册|纪要|report|review|summary|proposal/i.test(name)) return '报告'
  if (IMAGE_EXTENSIONS.has(ext)) return '图片'
  if (ext === 'xlsx' || ext === 'xls') return '数据'
  if (DATA_EXTENSIONS.has(ext)) return '数据'
  if (DOCUMENT_EXTENSIONS.has(ext)) return '报告'
  if (directories.length > 0) return '其他'
  return '其他'
}

/**
 * Infer the group of a top-level directory from its name and first-level files.
 * @param {string} directory - absolute directory to inspect.
 * @param {string} name - directory name.
 * @returns {Promise<string>} one of {@link GROUP_ORDER}.
 */
async function classifyDirectory(directory, name) {
  if (/^skill/i.test(name)) return '技能'
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return '其他'
  }
  if (entries.some(entry => entry.isFile() && entry.name.toLowerCase() === 'skill.md')) return '技能'
  const extensions = entries
    .filter(entry => entry.isFile())
    .map(entry => (entry.name.includes('.') ? entry.name.slice(entry.name.lastIndexOf('.') + 1).toLowerCase() : ''))
  if (extensions.some(extension => CODE_EXTENSIONS.has(extension))) return '代码'
  if (extensions.some(extension => IMAGE_EXTENSIONS.has(extension))) return '图片'
  if (extensions.some(extension => DOCUMENT_EXTENSIONS.has(extension) || extension === 'xlsx' || extension === 'xls')) return '报告'
  if (extensions.length > 0) return '数据'
  return '其他'
}

/**
 * Pick a destination that does not overwrite an existing entry.
 * @param {string} directory - destination directory.
 * @param {string} name - preferred entry name.
 * @returns {Promise<string>} absolute destination path.
 */
async function uniqueTarget(directory, name) {
  const candidate = join(directory, name)
  if (!(await exists(candidate))) return candidate
  const dot = name.lastIndexOf('.')
  const extension = dot > 0 ? name.slice(dot) : ''
  const base = dot > 0 ? name.slice(0, dot) : name
  for (let index = 2; index <= 99; index += 1) {
    const next = join(directory, `${base} (${index})${extension}`)
    if (!(await exists(next))) return next
  }
  throw new Error(`too many files named ${name}`)
}

/**
 * Move every top-level entry of one task folder into its purpose subfolder.
 * Runs once per task; the marker file makes later calls no-ops.
 * @param {string} root - absolute library root.
 * @param {string} taskPath - absolute task folder.
 * @returns {Promise<object>} the organize outcome.
 */
async function organizeTask(root, taskPath) {
  const absolute = resolve(taskPath)
  if (!isTaskFolderWithin(root, absolute)) {
    return { ok: false, error: { reason: 'invalid-task', message: '不是资料库根目录下的任务文件夹' } }
  }
  const marker = join(absolute, ORGANIZED_MARKER)
  if (await exists(marker)) return { ok: true, skipped: true, moved: 0, groups: {} }
  let entries
  try {
    entries = await readdir(absolute, { withFileTypes: true })
  } catch (error) {
    return { ok: false, error: { reason: 'read-failed', message: error?.message ?? String(error) } }
  }
  const groups = {}
  let moved = 0
  for (const entry of entries) {
    if (entry.name.startsWith('.') || GROUP_NAMES.has(entry.name)) continue
    const full = join(absolute, entry.name)
    const extension = entry.name.includes('.') ? entry.name.slice(entry.name.lastIndexOf('.') + 1).toLowerCase() : ''
    const group = entry.isDirectory()
      ? await classifyDirectory(full, entry.name)
      : inferGroup(entry.name, entry.name, extension)
    const targetDirectory = join(absolute, group)
    try {
      await mkdir(targetDirectory, { recursive: true })
      const target = await uniqueTarget(targetDirectory, entry.name)
      await rename(full, target)
      groups[group] = (groups[group] ?? 0) + 1
      moved += 1
    } catch (error) {
      groups.failed = (groups.failed ?? 0) + 1
      void error
    }
  }
  const skipped = (groups.failed ?? 0) > 0
  // A locked file keeps its place; leaving the marker away retries on the next visit.
  if (!skipped) {
    await writeFile(marker, `${JSON.stringify({ version: 1, at: new Date().toISOString(), moved, groups }, null, 2)}\n`, 'utf8')
  }
  return { ok: true, moved, groups, partial: skipped }
}

/** Directories that never contribute documents. */
const SKIPPED_DIRECTORIES = new Set(['__pycache__', 'node_modules', '.git', '.venv'])

/** Most files one task folder contributes to one tree response. */
const MAX_FILES_PER_TASK = 400

/** Deepest directory level the listing walks below one task folder. */
const MAX_FILE_DEPTH = 3

/** Largest text document offered to "copy markdown". */
const MAX_TEXT_BYTES = 8 * 1024 * 1024

/**
 * Read at most `limit` bytes from the start of a file as UTF-8.
 * @param {string} path - absolute file path.
 * @param {number} limit - byte cap.
 * @returns {Promise<string>} the decoded prefix.
 */
async function readTextPrefix(path, limit) {
  const handle = await open(path, 'r')
  try {
    const buffer = Buffer.allocUnsafe(Math.max(1, Math.min(limit, MAX_TEXT_BYTES)))
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    return buffer.subarray(0, bytesRead).toString('utf8')
  } finally {
    await handle.close()
  }
}

/** Media types the in-panel preview can show inline. */
const MIME_BY_EXTENSION = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

/**
 * Answer one JSON payload.
 * @param {unknown} payload - JSON-serializable body.
 * @param {number} [status] - HTTP status.
 * @returns {Response} the response.
 */
function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: JSON_HEADERS })
}

/**
 * Report one failure in the route answer shape.
 * @param {string} reason - stable reason code.
 * @param {string} message - user-facing explanation.
 * @param {number} [status] - HTTP status.
 * @returns {Response} the failure response.
 */
function failure(reason, message, status = 200) {
  return json({ ok: false, error: { reason, message } }, status)
}

/**
 * Compact local date as `YYMMDD`, the folder-name suffix.
 * @param {Date} now - current instant.
 * @returns {string} six digits.
 */
function dateCode(now) {
  const year = String(now.getFullYear() % 100).padStart(2, '0')
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return year + month + day
}

/**
 * Validate and normalize one directory-name segment.
 * @param {unknown} raw - request value.
 * @param {string} label - what the segment is called in messages.
 * @param {number} maxLength - longest accepted length in characters.
 * @returns {{ value: string } | { error: string }} the accepted segment, or why it is refused.
 */
function normalizeSegment(raw, label, maxLength) {
  if (raw === undefined || raw === null) return { value: '' }
  if (typeof raw !== 'string') return { error: `${label}必须是文本` }
  const collapsed = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
  const value = collapsed.replace(/[. ]+$/g, '')
  if (value === '') return { value: '' }
  if (ILLEGAL_NAME_CHARACTERS.test(value)) return { error: `${label}不能包含 \\ / : * ? " < > |` }
  if (RESERVED_NAMES.test(value)) return { error: `“${value}”是 Windows 保留名，请换一个` }
  if ([...value].length > maxLength) return { error: `${label}不能超过 ${maxLength} 个字符` }
  return { value }
}

/**
 * Turn a Session title or first prompt into a short folder name.
 * @param {string} text - raw title text.
 * @returns {string} the cleaned short name, or an empty string.
 */
function shortName(text) {
  if (typeof text !== 'string') return ''
  const flattened = text
    .replace(/[`*_#>\[\]()]/g, '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, '')
    .replace(/^[.。,，:：;；!！?？、-]+/, '')
    .replace(/[.。,，:：;；!！?？、-]+$/, '')
  const chars = [...flattened]
  if (chars.length === 0) return ''
  return chars.slice(0, 16).join('')
}

/**
 * Whether one absolute path sits inside a root directory.
 * @param {string} root - absolute root.
 * @param {string} path - candidate absolute path.
 * @returns {boolean} true when inside or equal.
 */
function within(root, path) {
  const rel = relative(resolve(root), resolve(path))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/**
 * Whether a path is a direct child folder of the root.
 * @param {string} root - absolute root.
 * @param {string} path - candidate.
 * @returns {boolean} true for exactly one level below the root.
 */
function isTaskFolderWithin(root, path) {
  const rel = relative(resolve(root), resolve(path))
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel) && !rel.includes(sep)
}

/**
 * List existing category directories: root children that are not task folders.
 * @param {string} root - absolute task root.
 * @returns {Promise<string[]>} category names in locale order.
 */
async function listCategories(root) {
  try {
    const entries = await readdir(root, { withFileTypes: true })
    return entries
      .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && !TASK_FOLDER.test(entry.name))
      .map(entry => entry.name)
      .sort((left, right) => left.localeCompare(right, 'zh'))
  } catch (error) {
    if (error != null && error.code === 'ENOENT') return []
    throw error
  }
}

/**
 * Find the first free folder name for this task and create it.
 * @param {string} parent - absolute directory receiving the task folder.
 * @param {string} name - normalized task name.
 * @param {string} code - `YYMMDD` suffix.
 * @returns {Promise<{ path: string, folderName: string } | { reason: string, message: string }>} the created folder or a failure.
 */
async function createTaskFolder(parent, name, code) {
  await mkdir(parent, { recursive: true })
  const base = `${name}-${code}`
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const folderName = attempt === 1 ? base : `${base}-${attempt}`
    const path = join(parent, folderName)
    try {
      await mkdir(path)
      return { path, folderName }
    } catch (error) {
      if (error != null && error.code === 'EEXIST') continue
      throw error
    }
  }
  return { reason: 'too-many', message: `同名的 ${base} 文件夹已有 50 个` }
}

/**
 * DSH home directory.
 * @returns {string} absolute home.
 */
function dshHome() {
  const override = process.env.DSH_HOME
  return override !== undefined && override !== '' ? override : join(homedir(), '.dsh')
}

/**
 * Directory holding the library metadata document. It lives inside the library
 * root so copying or zipping that folder carries favorites and mappings too.
 * @param {string} root - absolute library root.
 * @returns {string} absolute metadata directory.
 */
function metaDir(root) {
  return join(root, '.dsh-library')
}

/**
 * Convert one stored path to root-relative form.
 * @param {string} root - absolute library root.
 * @param {string} value - absolute or already-relative path.
 * @returns {string} `/`-separated relative path, or the original value when outside the root.
 */
function toRelative(root, value) {
  if (typeof value !== 'string' || value === '') return ''
  if (!isAbsolute(value)) return value.split(sep).join('/')
  if (!within(root, value)) return value
  return relative(root, value).split(sep).join('/')
}

/**
 * Convert one root-relative path to an absolute path.
 * @param {string} root - absolute library root.
 * @param {string} value - relative or absolute path.
 * @returns {string} absolute path.
 */
function toAbsolute(root, value) {
  if (typeof value !== 'string' || value === '') return ''
  return isAbsolute(value) ? value : join(root, value)
}

/**
 * Load the library metadata document, migrating the legacy DSH-home copy once.
 * Stored favorites and session mappings are root-relative.
 * @param {string} root - absolute library root.
 * @returns {Promise<{ favorites: string[], tasks: Record<string, unknown>, sessions: Record<string, string> }>} metadata.
 */
async function readMeta(root) {
  const candidates = [join(metaDir(root), 'index.json'), join(dshHome(), 'dsh-library', 'index.json')]
  let parsed = null
  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(await readFile(candidate, 'utf8'))
      break
    } catch {
      parsed = null
    }
  }
  if (parsed === null) return { favorites: [], tasks: {}, sessions: {} }
  const favorites = Array.isArray(parsed?.favorites)
    ? [...new Set(parsed.favorites.filter(item => typeof item === 'string').map(item => toRelative(root, item)))]
    : []
  const sessions = {}
  if (parsed?.sessions !== null && typeof parsed?.sessions === 'object') {
    for (const [id, value] of Object.entries(parsed.sessions)) {
      if (typeof value === 'string') sessions[id] = toRelative(root, value)
    }
  }
  return {
    favorites,
    tasks: parsed?.tasks !== null && typeof parsed?.tasks === 'object' ? parsed.tasks : {},
    sessions,
  }
}

/**
 * Persist the library metadata document through one process-wide queue.
 * @param {string} root - absolute library root.
 * @param {object} meta - metadata to store.
 * @returns {Promise<void>} resolution after the write.
 */
let metaQueue = Promise.resolve()
function saveMeta(root, meta) {
  const write = async () => {
    const dir = metaDir(root)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'index.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8')
  }
  metaQueue = metaQueue.then(write, write)
  return metaQueue
}

/**
 * Walk one task folder and collect its documents.
 * @param {string} directory - directory being scanned.
 * @param {string} taskPath - absolute task folder, the base of every `rel`.
 * @param {number} depth - remaining directory levels.
 * @param {object[]} out - accumulator.
 * @returns {Promise<void>} resolution after the walk.
 */
async function collectFiles(directory, taskPath, depth, out) {
  if (depth < 0 || out.length >= MAX_FILES_PER_TASK) return
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (out.length >= MAX_FILES_PER_TASK) return
    const full = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (SKIPPED_DIRECTORIES.has(entry.name) || entry.name.startsWith('.')) continue
      await collectFiles(full, taskPath, depth - 1, out)
      continue
    }
    if (!entry.isFile() || SKIPPED_FILES.test(entry.name)) continue
    let info
    try {
      info = await stat(full)
    } catch {
      continue
    }
    out.push({
      name: entry.name,
      path: full,
      rel: relative(taskPath, full).split(sep).join('/'),
      size: info.size,
      mtime: info.mtimeMs,
      ext: entry.name.includes('.') ? entry.name.slice(entry.name.lastIndexOf('.') + 1).toLowerCase() : '',
    })
  }
}

/**
 * Build the library tree answer.
 * @param {string} root - absolute library root.
 * @returns {Promise<object>} the tree payload.
 */
async function libraryTree(root) {
  const meta = await readMeta(root)
  const favorites = new Set(meta.favorites)
  const folders = await readdir(root, { withFileTypes: true }).catch(() => [])
  const tasks = []
  for (const entry of folders) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name.startsWith('_')) continue
    const taskPath = join(root, entry.name)
    const taskRel = relative(root, taskPath).split(sep).join('/')
    const files = []
    await collectFiles(taskPath, taskPath, MAX_FILE_DEPTH - 1, files)
    files.sort((left, right) => left.rel.localeCompare(right.rel, 'zh'))
    let updatedAt = 0
    try {
      updatedAt = (await stat(taskPath)).mtimeMs
    } catch {
      continue
    }
    for (const file of files) updatedAt = Math.max(updatedAt, file.mtime)
    tasks.push({
      name: entry.name,
      path: taskPath,
      updatedAt,
      fileCount: files.length,
      organized: await exists(join(taskPath, ORGANIZED_MARKER)),
      favorite: favorites.has(taskRel),
      files: files.map(file => ({
        ...file,
        favorite: favorites.has(`${taskRel}/${file.rel}`),
        group: inferGroup(file.rel, file.name, file.ext),
      })),
    })
  }
  tasks.sort((left, right) => right.updatedAt - left.updatedAt)
  return { ok: true, root, tasks, favorites: [...favorites] }
}

/**
 * Read one string query parameter.
 * @param {Request} request - request.
 * @param {string} name - parameter name.
 * @returns {string} the value, or an empty string.
 */
function queryValue(request, name) {
  return new URL(request.url).searchParams.get(name) ?? ''
}

/**
 * Resolve one requested path under the library root.
 * @param {string} root - absolute library root.
 * @param {Request} request - request carrying `path`.
 * @returns {{ path: string } | { response: Response }} the verified path or a refusal.
 */
function requestedPath(root, request) {
  const requested = queryValue(request, 'path')
  if (requested === '') return { response: failure('bad-request', '缺少 path 参数', 400) }
  const absolute = resolve(requested)
  if (!within(root, absolute)) return { response: failure('outside-root', '路径不在资料库根目录内', 403) }
  return { path: absolute }
}

/**
 * Content-Disposition header value for one file name.
 * @param {string} name - file name.
 * @returns {string} header value.
 */
function disposition(name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

/**
 * Serve the task-folder route.
 * @param {string} root - absolute task root.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @returns {(request: Request) => Promise<Response>} Fetch handler.
 */
function createRoute(root, ctx) {
  return async (request) => {
    let payload
    try {
      payload = await request.json()
    } catch {
      return failure('bad-request', '请求体不是合法 JSON', 400)
    }
    const name = normalizeSegment(payload?.name, '任务简称', MAX_NAME_LENGTH)
    if ('error' in name) return failure('invalid-name', name.error, 400)
    if (name.value === '') return failure('invalid-name', '任务简称不能为空', 400)
    const category = normalizeSegment(payload?.category, '分类名', MAX_CATEGORY_LENGTH)
    if ('error' in category) return failure('invalid-category', category.error, 400)
    const parent = category.value === '' ? root : join(root, category.value)
    const code = dateCode(new Date())
    try {
      const created = await createTaskFolder(parent, name.value, code)
      if ('path' in created) {
        ctx.logger?.info?.(`dsh-new-task: created ${created.path}`)
        return json({ ok: true, ...created, category: category.value, dateCode: code, rootDirectory: root })
      }
      return failure(created.reason, created.message)
    } catch (error) {
      ctx.logger?.warn?.('dsh-new-task: folder creation failed', error)
      return failure('create-failed', `无法创建任务文件夹：${error?.message ?? String(error)}`, 500)
    }
  }
}

/** Export archive identity. */
const EXPORT_FORMAT = 'dsh-library'
const EXPORT_VERSION = 1

/** Largest import archive accepted, in bytes. */
const MAX_IMPORT_BYTES = 1024 * 1024 * 1024

/**
 * Append every readable file under one directory to the archive entry list.
 * @param {string} directory - source directory.
 * @param {string} rel - path relative to that directory, `/` separated.
 * @param {string} prefix - archive prefix such as `library/`.
 * @param {object[]} out - accumulator.
 * @returns {Promise<void>} resolution after the walk.
 */
async function collectArchiveEntries(directory, rel, prefix, out) {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (out.length >= 50000) return
    if (entry.name.startsWith('.') || entry.name.startsWith('~$')) continue
    const full = join(directory, entry.name)
    const next = rel === '' ? entry.name : `${rel}/${entry.name}`
    if (entry.isDirectory()) {
      await collectArchiveEntries(full, next, prefix, out)
      continue
    }
    if (!entry.isFile()) continue
    try {
      out.push({ name: `${prefix}${next}`, data: await readFile(full) })
    } catch {
      // A locked or unreadable file is skipped; the manifest still describes the archive.
    }
  }
}

/**
 * Build one portable archive: library files, relative metadata, and optionally
 * the Session store that DSH itself owns.
 * @param {string} root - absolute library root.
 * @param {boolean} includeSessions - whether to include Session history.
 * @returns {Promise<{ manifest: object, buffer: Buffer }>} the archive.
 */
async function buildExport(root, includeSessions) {
  const entries = []
  await collectArchiveEntries(root, '', 'library/', entries)
  const meta = await readMeta(root)
  entries.push({
    name: 'library-meta.json',
    data: Buffer.from(JSON.stringify({ version: 1, favorites: meta.favorites, sessions: meta.sessions }, null, 2), 'utf8'),
  })
  if (includeSessions) {
    await collectArchiveEntries(join(dshHome(), 'sessions'), '', 'dsh/sessions/', entries)
    try {
      entries.push({ name: 'dsh/storages/workspace.json', data: await readFile(join(dshHome(), 'storages', 'workspace.json')) })
    } catch {
      // No workspace registry yet.
    }
    await collectArchiveEntries(join(dshHome(), 'storages', 'session_projcache'), '', 'dsh/storages/session_projcache/', entries)
  }
  const taskCount = (await readdir(root, { withFileTypes: true }).catch(() => []))
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && !entry.name.startsWith('_')).length
  const manifest = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    createdAt: new Date().toISOString(),
    includeSessions,
    tasks: taskCount,
    entries: entries.length,
  }
  entries.unshift({ name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') })
  return { manifest, buffer: createZip(entries) }
}

/**
 * Read a complete request body with one aggregate bound.
 * @param {Request} request - incoming request.
 * @param {number} limit - byte cap.
 * @returns {Promise<Buffer>} the body bytes.
 */
async function readArchiveBody(request, limit) {
  if (request.body === null) return Buffer.alloc(0)
  const reader = request.body.getReader()
  const chunks = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      if (total > limit) throw new Error('压缩包超过允许的大小')
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock?.()
  }
  return Buffer.concat(chunks)
}

/**
 * Extract one export archive into the library root, merging metadata.
 * Existing files are kept unless `overwrite` is set. Session files are only
 * written when the archive carries them and the caller allows it.
 * @param {string} root - absolute library root.
 * @param {Buffer} buffer - archive bytes.
 * @param {{ overwrite?: boolean, sessions?: boolean }} options - import policy.
 * @returns {Promise<object>} the import summary.
 */
async function importArchive(root, buffer, options) {
  const entries = readZip(buffer)
  const files = new Map(entries.map(entry => [entry.name, entry.data]))
  const manifestData = files.get('manifest.json')
  if (manifestData === undefined) throw new Error('压缩包缺少 manifest.json')
  const manifest = JSON.parse(manifestData.toString('utf8'))
  if (manifest?.format !== EXPORT_FORMAT) throw new Error('这不是资料库导出包')
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  let imported = 0
  let skipped = 0
  let sessionsImported = 0
  for (const entry of entries) {
    if (entry.name === 'manifest.json' || entry.name === 'library-meta.json') continue
    if (entry.name.startsWith('library/')) {
      const target = resolve(join(root, entry.name.slice('library/'.length)))
      if (!within(root, target) || resolve(target) === resolve(root)) continue
      if (await exists(target)) {
        if (options.overwrite !== true) {
          skipped += 1
          continue
        }
      }
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, entry.data)
      imported += 1
      continue
    }
    if (entry.name.startsWith('dsh/') && options.sessions === true) {
      const rel = entry.name.slice('dsh/'.length).replace(/\\/g, '/')
      const target = resolve(join(dshHome(), rel))
      if (!within(dshHome(), target)) continue
      if (await exists(target)) {
        if (rel !== 'storages/workspace.json') {
          skipped += 1
          continue
        }
        await copyFile(target, `${target}.bak-${stamp}`).catch(() => {})
      }
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, entry.data)
      sessionsImported += 1
    }
  }
  const metaData = files.get('library-meta.json')
  if (metaData !== undefined) {
    const incoming = JSON.parse(metaData.toString('utf8'))
    const current = await readMeta(root)
    const favorites = new Set([
      ...current.favorites,
      ...(Array.isArray(incoming?.favorites) ? incoming.favorites.filter(item => typeof item === 'string') : []),
    ])
    const sessions = { ...current.sessions }
    if (incoming?.sessions !== null && typeof incoming?.sessions === 'object') {
      for (const [id, value] of Object.entries(incoming.sessions)) {
        if (typeof value === 'string') sessions[id] = value
      }
    }
    await saveMeta(root, { favorites: [...favorites], tasks: current.tasks, sessions })
  }
  return { ok: true, imported, skipped, sessionsImported, restartRequired: sessionsImported > 0 }
}

/** Largest sheet grid the in-panel table renderer accepts. */
const MAX_SHEET_ROWS = 600
const MAX_SHEET_COLUMNS = 40

/**
 * Decode the XML entities an xlsx cell may contain.
 * @param {string} text - raw XML text.
 * @returns {string} decoded text.
 */
function decodeXml(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&')
}

/**
 * Read the first worksheet of an .xlsx file as a cell grid, without any Excel
 * library: the format is a ZIP of XML parts.
 * @param {string} path - absolute .xlsx path.
 * @returns {Promise<{ sheetName: string, rows: string[][], truncated: boolean }>} the grid.
 */
async function readSheet(path) {
  const entries = readZip(await readFile(path))
  const parts = new Map(entries.map(entry => [entry.name, entry.data]))
  const sharedXml = parts.get('xl/sharedStrings.xml')?.toString('utf8') ?? ''
  const shared = [...sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) => {
    const texts = [...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(item => decodeXml(item[1]))
    return texts.join('')
  })
  const sheets = [...parts.keys()]
    .filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((left, right) => Number(left.match(/sheet(\d+)/)[1]) - Number(right.match(/sheet(\d+)/)[1]))
  const sheetName = sheets[0]
  if (sheetName === undefined) throw new Error('工作簿里没有工作表')
  const sheetXml = parts.get(sheetName).toString('utf8')
  const rows = []
  let truncated = false
  for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    if (rows.length >= MAX_SHEET_ROWS) { truncated = true; break }
    const cells = []
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cellMatch[1]
      const reference = /\br="([A-Z]+)\d+"/.exec(attrs)
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1]
      let index = reference === undefined ? cells.length : 0
      if (reference !== undefined) {
        for (const character of reference[1]) index = index * 26 + (character.charCodeAt(0) - 64)
        index -= 1
      }
      if (index >= MAX_SHEET_COLUMNS) { truncated = true; continue }
      const inner = cellMatch[2]
      const value = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1]
      let text = ''
      if (type === 's' && value !== undefined) text = shared[Number(value)] ?? ''
      else if (type === 'inlineStr') {
        text = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(item => decodeXml(item[1])).join('')
      } else if (value !== undefined) text = decodeXml(value)
      cells[index] = text
    }
    rows.push(Array.from({ length: Math.max(cells.length, 1) }, (_, index) => cells[index] ?? ''))
  }
  return { sheetName: sheetName.slice(sheetName.lastIndexOf('/') + 1), rows, truncated }
}

/**
 * Read one attribute out of a tag's attribute string.
 * @param {string} tag - attribute text.
 * @param {string} name - attribute name.
 * @returns {string|undefined} decoded value.
 */
function attributeOf(tag, name) {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag)
  return match === null ? undefined : decodeXml(match[1])
}

/**
 * Normalize an ARGB/RGB color literal.
 * @param {string|undefined} rgb - raw color.
 * @returns {string|undefined} CSS hex color.
 */
function colorOf(rgb) {
  if (rgb === undefined) return undefined
  return `#${(rgb.length === 8 ? rgb.slice(2) : rgb).toUpperCase()}`
}

/**
 * Read every worksheet of an .xlsx workbook with merges, bold/fill styles and
 * column widths, without an Excel library.
 * @param {string} path - absolute .xlsx path.
 * @returns {Promise<{ sheets: object[], truncated: boolean }>} workbook grids.
 */
async function readWorkbook(path) {
  const entries = readZip(await readFile(path))
  const parts = new Map(entries.map(entry => [entry.name, entry.data]))
  const part = name => parts.get(name)?.toString('utf8') ?? ''
  const shared = [...part('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) => {
    const texts = [...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(item => decodeXml(item[1]))
    return texts.join('')
  })
  const stylesXml = part('xl/styles.xml')
  const fonts = [...stylesXml.matchAll(/<font\b[^>]*>([\s\S]*?)<\/font>/g)].map(match => /<b\b/.test(match[1]))
  const fills = [...stylesXml.matchAll(/<fill\b[^>]*>([\s\S]*?)<\/fill>/g)]
    .map(match => colorOf(/<fgColor[^>]*rgb="([0-9A-Fa-f]{6,8})"/.exec(match[1])?.[1]))
  const cellXfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)?.[1] ?? ''
  const styles = [...cellXfs.matchAll(/<xf\b([^>]*?)(?:\/>|>([\s\S]*?)<\/xf>)/g)].map((match) => ({
    font: Number(attributeOf(match[1], 'fontId') ?? 0),
    fill: Number(attributeOf(match[1], 'fillId') ?? 0),
    horizontal: /<alignment[^>]*horizontal="([^"]+)"/.exec(match[2] ?? '')?.[1],
  }))
  const rels = new Map([...part('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*)\/?>/g)]
    .map(match => [attributeOf(match[1], 'Id'), attributeOf(match[1], 'Target')]))
  const definitions = [...part('xl/workbook.xml').matchAll(/<sheet\b([^>]*)\/?>/g)]
    .map(match => ({ name: attributeOf(match[1], 'name') ?? 'Sheet', target: rels.get(attributeOf(match[1], 'r:id')) }))
  const sheets = []
  let truncated = false
  for (const definition of definitions) {
    if (sheets.length >= 8) { truncated = true; break }
    if (definition.target === undefined) continue
    const target = definition.target
    const sheetXml = part(target.startsWith('/') ? target.slice(1) : `xl/${target}`)
    if (sheetXml === '') continue
    const rows = []
    for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= MAX_SHEET_ROWS) { truncated = true; break }
      const cells = []
      for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cellMatch[1]
        const inner = cellMatch[2] ?? ''
        const reference = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1]
        let index = cells.length
        if (reference !== undefined) {
          index = 0
          for (const character of reference) index = index * 26 + (character.charCodeAt(0) - 64)
          index -= 1
        }
        if (index >= MAX_SHEET_COLUMNS) { truncated = true; continue }
        const type = attributeOf(attrs, 't')
        const style = styles[Number(attributeOf(attrs, 's') ?? 0)] ?? {}
        const value = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1]
        let text = ''
        if (type === 's' && value !== undefined) text = shared[Number(value)] ?? ''
        else if (type === 'inlineStr') {
          text = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(item => decodeXml(item[1])).join('')
        } else if (value !== undefined) text = decodeXml(value)
        while (cells.length < index) cells.push({ v: '' })
        cells[index] = {
          v: text,
          ...(fonts[style.font] === true ? { b: 1 } : {}),
          ...(fills[style.fill] === undefined ? {} : { f: fills[style.fill] }),
          ...(style.horizontal === undefined ? {} : { a: style.horizontal }),
        }
      }
      rows.push(cells)
    }
    const columnOf = (ref) => {
      let index = 0
      for (const character of ref) index = index * 26 + (character.charCodeAt(0) - 64)
      return index - 1
    }
    for (const merge of sheetXml.matchAll(/<mergeCell\b[^>]*ref="([^"]+)"/g)) {
      const [start, end] = merge[1].split(':')
      const startRef = /([A-Z]+)(\d+)/.exec(start ?? '')
      const endRef = /([A-Z]+)(\d+)/.exec(end ?? '')
      if (startRef === null || endRef === null) continue
      const c1 = columnOf(startRef[1]); const r1 = Number(startRef[2]) - 1
      const c2 = columnOf(endRef[1]); const r2 = Number(endRef[2]) - 1
      if (rows[r1]?.[c1] === undefined) continue
      rows[r1][c1].cs = c2 - c1 + 1
      rows[r1][c1].rs = r2 - r1 + 1
      for (let row = r1; row <= r2; row += 1) {
        for (let column = c1; column <= c2; column += 1) {
          if (row === r1 && column === c1) continue
          if (rows[row]?.[column] !== undefined) rows[row][column].skip = 1
        }
      }
    }
    const widths = []
    for (const col of sheetXml.matchAll(/<col\b([^>]*)\/?>/g)) {
      const min = Number(attributeOf(col[1], 'min') ?? 1)
      const max = Number(attributeOf(col[1], 'max') ?? min)
      const width = Number(attributeOf(col[1], 'width') ?? 8.43)
      for (let index = min; index <= Math.min(max, MAX_SHEET_COLUMNS); index += 1) widths[index - 1] = Math.round(width * 7 + 5)
    }
    sheets.push({ name: definition.name, rows, widths })
  }
  if (sheets.length === 0) throw new Error('工作簿里没有工作表')
  return { sheets, truncated }
}

/**
 * Register the library routes.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @param {string} root - absolute library root.
 * @returns {void}
 */
function registerLibrary(ctx, root) {
  ctx.effect(() => ctx.connection.fetch.register({
    path: TREE_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => {
      try {
        return json(await libraryTree(root))
      } catch (error) {
        ctx.logger?.warn?.('dsh-library: tree failed', error)
        return failure('tree-failed', `读取资料库失败：${error?.message ?? String(error)}`, 500)
      }
    },
  }), 'dsh-library: tree route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: RAW_PATH,
    methods: ['GET', 'HEAD'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const target = requestedPath(root, request)
      if ('response' in target) return target.response
      try {
        const info = await stat(target.path)
        if (!info.isFile()) return failure('not-a-file', '目标不是普通文件', 400)
        const name = target.path.slice(target.path.lastIndexOf(sep) + 1)
        const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
        const headers = {
          'content-type': MIME_BY_EXTENSION[extension] ?? 'application/octet-stream',
          'content-length': String(info.size),
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        }
        if (request.method === 'HEAD') return new Response(null, { headers })
        return new Response(Readable.toWeb(createReadStream(target.path)), { headers })
      } catch (error) {
        ctx.logger?.warn?.('dsh-library: raw read failed', error)
        return failure('read-failed', `无法读取文件：${error?.message ?? String(error)}`, 404)
      }
    },
  }), 'dsh-library: raw route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: DOWNLOAD_PATH,
    methods: ['GET', 'HEAD'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const target = requestedPath(root, request)
      if ('response' in target) return target.response
      try {
        const info = await stat(target.path)
        if (!info.isFile()) return failure('not-a-file', '目标不是普通文件', 400)
        const name = target.path.slice(target.path.lastIndexOf(sep) + 1)
        const headers = {
          'content-type': 'application/octet-stream',
          'content-length': String(info.size),
          'content-disposition': disposition(name),
          'cache-control': 'no-store',
        }
        if (request.method === 'HEAD') return new Response(null, { headers })
        return new Response(Readable.toWeb(createReadStream(target.path)), { headers })
      } catch (error) {
        ctx.logger?.warn?.('dsh-library: download failed', error)
        return failure('download-failed', `无法读取文件：${error?.message ?? String(error)}`, 404)
      }
    },
  }), 'dsh-library: download route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: TEXT_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const target = requestedPath(root, request)
      if ('response' in target) return target.response
      try {
        const info = await stat(target.path)
        if (!info.isFile()) return failure('not-a-file', '目标不是普通文件', 400)
        const truncated = info.size > MAX_TEXT_BYTES
        return json({
          ok: true,
          text: await readTextPrefix(target.path, info.size),
          truncated,
          size: info.size,
        })
      } catch (error) {
        return failure('read-failed', `无法读取文件：${error?.message ?? String(error)}`, 404)
      }
    },
  }), 'dsh-library: text route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: META_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const target = requestedPath(root, request)
      if ('response' in target) return target.response
      try {
        const info = await stat(target.path)
        return json({
          ok: true,
          path: target.path,
          name: target.path.slice(target.path.lastIndexOf(sep) + 1),
          size: info.size,
          mtime: info.mtimeMs,
          isFile: info.isFile(),
        })
      } catch (error) {
        return failure('not-found', `文件不存在：${error?.message ?? String(error)}`, 404)
      }
    },
  }), 'dsh-library: meta route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: SHEET_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const target = requestedPath(root, request)
      if ('response' in target) return target.response
      if (!/\.xlsx$/i.test(target.path)) return failure('not-a-sheet', '只支持 .xlsx 表格', 400)
      try {
        return json({ ok: true, ...(await readWorkbook(target.path)) })
      } catch (error) {
        return failure('sheet-failed', `无法读取表格：${error?.message ?? String(error)}`, 400)
      }
    },
  }), 'dsh-library: sheet route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: FAVORITE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      let payload
      try {
        payload = await request.json()
      } catch {
        return failure('bad-request', '请求体不是合法 JSON', 400)
      }
      const target = resolve(String(payload?.path ?? ''))
      if (!within(root, target)) return failure('outside-root', '路径不在资料库根目录内', 403)
      const favorite = payload?.favorite === true
      const key = toRelative(root, target)
      const meta = await readMeta(root)
      const set = new Set(meta.favorites)
      if (favorite) set.add(key)
      else set.delete(key)
      meta.favorites = [...set]
      await saveMeta(root, meta)
      return json({ ok: true, favorite })
    },
  }), 'dsh-library: favorite route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: ORGANIZE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      let payload
      try {
        payload = await request.json()
      } catch {
        return failure('bad-request', '请求体不是合法 JSON', 400)
      }
      const taskPath = typeof payload?.taskPath === 'string' ? payload.taskPath : ''
      if (taskPath === '') return failure('bad-request', '缺少 taskPath', 400)
      try {
        return json(await organizeTask(root, taskPath))
      } catch (error) {
        ctx.logger?.warn?.('dsh-library: organize failed', error)
        return failure('organize-failed', `整理失败：${error?.message ?? String(error)}`, 500)
      }
    },
  }), 'dsh-library: organize route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: EXPORT_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const includeSessions = queryValue(request, 'sessions') === '1'
      try {
        const { buffer } = await buildExport(root, includeSessions)
        const now = new Date()
        const clock = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
        return new Response(buffer, {
          headers: {
            'content-type': 'application/zip',
            'content-disposition': disposition(`dsh-library-${dateCode(now)}-${clock}.zip`),
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
          },
        })
      } catch (error) {
        ctx.logger?.warn?.('dsh-library: export failed', error)
        return failure('export-failed', `导出失败：${error?.message ?? String(error)}`, 500)
      }
    },
  }), 'dsh-library: export route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: IMPORT_PATH,
    methods: ['POST'],
    requestBody: 'streaming',
    fetch: async (request) => {
      const overwrite = queryValue(request, 'overwrite') === '1'
      const sessions = queryValue(request, 'sessions') !== '0'
      try {
        const buffer = await readArchiveBody(request, MAX_IMPORT_BYTES)
        return json(await importArchive(root, buffer, { overwrite, sessions }))
      } catch (error) {
        ctx.logger?.warn?.('dsh-library: import failed', error)
        return failure('import-failed', `导入失败：${error?.message ?? String(error)}`, 400)
      }
    },
  }), 'dsh-library: import route')
}

/**
 * Read the first human text out of the claimed messages.
 * @param {readonly object[]} messages - pre-step messages.
 * @returns {string} joined text.
 */
function firstPromptText(messages) {
  if (!Array.isArray(messages)) return ''
  const parts = []
  for (const message of messages) {
    // Synthetic injections (working-directory notices, reminders, goal rounds)
    // are not the user's task wording and must never name a folder.
    const source = message?.source
    if (source !== undefined && source !== null && source.kind !== 'user') continue
    const content = message?.content
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (block?.type === 'text' && typeof block.text === 'string') parts.push(block.text)
    }
    if (parts.length > 0) break
  }
  return parts.join(' ').slice(0, 400)
}

/**
 * Find an existing task folder that already represents this task name, so an
 * older Session is archived into its existing folder instead of a new one.
 * @param {string} root - absolute library root.
 * @param {string} name - short task name derived from the title.
 * @returns {Promise<string>} absolute folder path, or an empty string.
 */
async function matchTaskFolder(root, name) {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  let best = null
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name.startsWith('_')) continue
    const base = entry.name.replace(/-\d{6}(-\d+)?$/, '')
    if (base === '') continue
    if (base === name) return join(root, entry.name)
    if (name.length < 3 || base.length < 3) continue
    let prefix = 0
    while (prefix < base.length && prefix < name.length && base[prefix] === name[prefix]) prefix += 1
    if (prefix >= 3 && (name.startsWith(base) || base.startsWith(name))) {
      if (best === null || prefix > best.prefix) best = { path: join(root, entry.name), prefix }
    }
  }
  return best?.path ?? ''
}

/**
 * Move one fresh Session into its task folder. Reuses the recorded folder or an
 * existing task folder with the same short name; creates one otherwise.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @param {string} root - absolute library root.
 * @param {string[]} archiveFrom - workspace roots eligible for auto-archiving.
 * @param {object} agent - running agent.
 * @param {readonly object[]} messages - claimed pre-step messages.
 * @returns {Promise<void>} resolution after the move attempt.
 */
async function archiveSession(ctx, root, archiveFrom, agent, messages) {
  const header = agent?.session?.header
  // A delegated child Session belongs to its parent's task, not to a new folder.
  if (header !== undefined && header !== null && (header.parentSession !== undefined || header.origin === 'subagent')) return
  const workingDirectory = ctx.get('workingDirectory')
  if (workingDirectory === undefined) return
  let cwd = ''
  try {
    cwd = workingDirectory.get(agent.session)
  } catch {
    return
  }
  if (isTaskFolderWithin(root, cwd)) return
  const eligible = resolve(cwd) === resolve(root) || archiveFrom.some(prefix => resolve(cwd) === resolve(prefix))
  if (!eligible) return
  const sessionKey = String(agent?.session?.id ?? agent?.id ?? '')
  const meta = await readMeta(root)
  let target = meta.sessions[sessionKey] === undefined ? '' : toAbsolute(root, meta.sessions[sessionKey])
  if (target !== '' && !(await exists(target))) target = ''
  if (target === '') {
    const titleService = ctx.get('sessionTitle')
    let title = ''
    try {
      const snapshot = titleService?.get?.(agent.session)
      if (typeof snapshot === 'string') title = snapshot
      else if (typeof snapshot?.title === 'string') title = snapshot.title
    } catch {
      title = ''
    }
    const name = shortName(title) || shortName(firstPromptText(messages))
    // Without a usable name the folder would be meaningless; retry on a later step.
    if (name === '') return
    target = await matchTaskFolder(root, name)
    if (target === '') {
      const created = await createTaskFolder(root, name, dateCode(new Date()))
      if (!('path' in created)) {
        ctx.logger?.warn?.(`dsh-library: could not archive session ${agent.id}: ${created.message}`)
        return
      }
      target = created.path
    }
    meta.sessions[sessionKey] = toRelative(root, target)
    await saveMeta(root, meta).catch(() => {})
  }
  try {
    await workingDirectory.set(agent, target)
    ctx.logger?.info?.(`dsh-library: session ${agent.id} archived to ${target}`)
  } catch (error) {
    ctx.logger?.warn?.(`dsh-library: could not move session ${agent.id} to ${target}`, error)
  }
}

/**
 * Apply the Host half.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @param {{ rootDirectory?: string, archiveFrom?: string, autoArchive?: boolean } | undefined} config - row config.
 * @returns {void}
 */
export function apply(ctx, config) {
  const configured = typeof config?.rootDirectory === 'string' ? config.rootDirectory.trim() : ''
  const root = configured !== '' && isAbsolute(configured) ? configured : DEFAULT_ROOT
  const archiveFromRaw = typeof config?.archiveFrom === 'string' ? config.archiveFrom.trim() : DEFAULT_ARCHIVE_FROM
  const archiveFrom = (archiveFromRaw === '' ? DEFAULT_ARCHIVE_FROM : archiveFromRaw)
    .split(';')
    .map(item => item.trim())
    .filter(item => item !== '' && isAbsolute(item))
  const autoArchive = config?.autoArchive !== false
  ctx.effect(() => ctx.connection.fetch.register({
    path: CONFIG_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => {
      try {
        return json({ ok: true, rootDirectory: root, categories: await listCategories(root), autoArchive })
      } catch (error) {
        ctx.logger?.warn?.('dsh-new-task: category listing failed', error)
        return json({ ok: true, rootDirectory: root, categories: [], autoArchive })
      }
    },
  }), 'dsh-new-task: config route')
  ctx.effect(() => ctx.connection.fetch.register({
    path: CREATE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: createRoute(root, ctx),
  }), 'dsh-new-task: folder route')
  registerLibrary(ctx, root)
  if (autoArchive) {
    // Every step, not only the first: a conversation started before this plugin
    // (or before its folder existed) is archived on its next message instead of
    // keeping its files in the old workspace forever.
    ctx.on('agent/pre-step', async (payload, next) => {
      try {
        await archiveSession(ctx, root, archiveFrom, payload.agent, payload.messages)
      } catch (error) {
        ctx.logger?.warn?.('dsh-library: auto-archive failed', error)
      }
      return next()
    })
  }
  ctx.logger?.info?.(`dsh-new-task: task root ${root}, auto archive ${autoArchive ? 'on' : 'off'}`)
}

/** Services the Host half needs. */
export const inject = ['connection']
