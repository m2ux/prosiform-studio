import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { unescape } from 'node:querystring'
import { isMap, isScalar, isSeq, parseDocument, visit } from 'yaml'

type Destination = { path: string; pointer: string[] }
export type StructuredSelection = { requested: Destination; effective: Destination }
type Context = { writer: string; markdown?: string; selections?: StructuredSelection[] }
type Target = { pathname: string; anchor: string }

const dataExtension = /\.(?:yaml|json)$/i
const pointerPrefix = /^(?:\/|%2f)/i

function dataPath(file: string, dirname: string): string {
  const decoded = decodeURIComponent(file)
  if (file.includes('?') || /%2f/i.test(file) || /[\\\p{Cc}]/u.test(decoded) || path.win32.isAbsolute(decoded) || /^[a-z]:/i.test(decoded)) {
    throw new Error('Invalid structured file path')
  }
  return path.resolve(dirname, decoded)
}

/** Classify the suffix even on malformed paths so a bad escape cannot turn a pointer into a whole-file link. */
export function isStructuredLink(href: string): boolean {
  const hash = href.indexOf('#')
  if (hash <= 0 || !pointerPrefix.test(href.slice(hash + 1)) || /^(?:\/\/|[a-z][a-z0-9+.-]+:)/i.test(href)) return false
  const name = unescape(href.slice(0, hash).split('?', 1)[0])
  return dataExtension.test(path.posix.resolve('/', name))
}

export function structuredPath(href: string, dirname: string): Target | undefined {
  if (!isStructuredLink(href)) return
  const hash = href.indexOf('#')
  return { pathname: dataPath(href.slice(0, hash), dirname), anchor: href.slice(hash + 1) }
}

function pointer(anchor: string): string[] {
  const decoded = decodeURIComponent(anchor)
  if (!decoded.startsWith('/') || /~(?![01])/.test(decoded)) throw new Error('Invalid structured pointer')
  return decoded.slice(1).split('/').map(key => key.replaceAll('~1', '/').replaceAll('~0', '~'))
}

function sameKeys(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((key, index) => key === right[index])
}

function effectiveTarget({ path: pathname, pointer: keys }: Destination): Target {
  if (!dataExtension.test(pathname) || !keys.length) throw new Error('Invalid structured target')
  const anchor = keys.map(key => '/' + encodeURIComponent(key.replaceAll('~', '~0').replaceAll('/', '~1'))).join('')
  return { pathname, anchor }
}

async function readWriter(pathname: string): Promise<string> {
  const file = await open(pathname, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = await file.stat()
    if (!info.isFile()) throw new Error('Invalid writer')
    return await file.readFile('utf8')
  } finally {
    await file.close()
  }
}

function reference(text: string, owner: string): Target {
  const hash = text.indexOf('#')
  const file = hash < 0 ? text : text.slice(0, hash)
  return {
    pathname: file ? dataPath(file, path.dirname(owner)) : owner,
    anchor: hash < 0 ? '' : text.slice(hash + 1)
  }
}

/** Exact routes precede file swaps. The substitute is relative to the key file and resolves once. */
function defaultTarget(markdown: string, writer: string, requested: Destination): Target | undefined {
  const head = /^\uFEFF?---\r?\n([\s\S]*?)^(?:---|\.\.\.)(?:\r?\n|$)/m.exec(markdown)
  if (!head || head.index !== 0) return
  const doc = parseDocument(head[1])
  const presets = doc.get('prosiform')
  if (!isMap(presets)) return
  const defaults = presets.items.filter(({ key }) => isScalar(key) &&
    typeof key.value === 'string' && key.value.trim().toLowerCase() === 'default')
  if (!defaults.length) return
  const preset = defaults[0].value
  if (doc.errors.length || defaults.length !== 1 || !isMap(preset)) throw new Error('Invalid default preset')
  const { data, subst } = preset.toJS(doc, { maxAliasCount: 0 })
  const pairs = subst?.pairs ?? []
  if (!Array.isArray(pairs)) throw new Error('Invalid substitution pairs')
  let exact: Target | undefined
  let swap: Target | undefined
  for (const pair of pairs) {
    for (const [key, value] of Object.entries(pair)) {
      const from = reference(key, writer)
      if (from.pathname !== requested.path) continue
      if (from.anchor && (!pointerPrefix.test(from.anchor) || !sameKeys(pointer(from.anchor), requested.pointer))) continue
      if (typeof value !== 'string' || !value) throw new Error('Invalid structured substitute')
      const to = reference(value, from.pathname)
      if (from.anchor) {
        if (exact) throw new Error('Duplicate structured key')
        exact = to
      } else {
        if (swap || to.anchor) throw new Error('Invalid file swap')
        swap = to
      }
    }
  }
  const target = exact ?? swap
  if (data !== undefined) {
    if (!Array.isArray(data?.files)) throw new Error('Invalid data declaration')
    const declared = new Set(data.files.map((file: string) => dataPath(file, path.dirname(writer))))
    if (!declared.has(requested.path) || (target && !declared.has(target.pathname))) {
      throw new Error('Structured file is not declared')
    }
  }
  if (target) return effectiveTarget({ path: target.pathname, pointer: target.anchor ? pointer(target.anchor) : requested.pointer })
}

/** Ledger pointers already contain decoded keys. Distinct effective copies have no unique source destination. */
export async function resolveStructuredTarget(pathname: string, anchor: string, context?: Context): Promise<Target> {
  const requested = { path: pathname, pointer: pointer(anchor) }
  if (!context) return { pathname, anchor }
  let selected: Target | undefined
  for (const row of context.selections ?? []) {
    if (row.requested.path !== pathname || !sameKeys(row.requested.pointer, requested.pointer)) continue
    const target = effectiveTarget(row.effective)
    if (selected && (selected.pathname !== target.pathname || selected.anchor !== target.anchor)) {
      throw new Error('Ambiguous structured selection')
    }
    selected = target
  }
  if (selected) return selected
  const markdown = context.markdown ?? await readWriter(context.writer)
  return defaultTarget(markdown, context.writer, requested) ?? { pathname, anchor }
}

/** Use each decimal token directly so a preview retains digits outside JavaScript's number precision. */
function encode(node: unknown, json: boolean): string {
  if (node === null) return 'null'
  if (isSeq(node)) return '[' + node.items.map(item => encode(item, json)).join(',') + ']'
  if (isMap(node)) return '{' + node.items.map(pair => encode(pair.key, json) + ':' + encode(pair.value, json)).join(',') + '}'
  if (!isScalar(node)) throw new Error('Invalid data value')
  if (json && node.source && (typeof node.value === 'bigint' || typeof node.value === 'number')) return node.source
  if (typeof node.value === 'bigint') return String(node.value)
  if (typeof node.value !== 'number') return JSON.stringify(node.value)
  if (!node.source) throw new Error('Missing numeric token')
  return node.source.toLowerCase()
    .replace(/^\+/, '')
    .replace(/^(-?)0+(?=\d)/, '$1')
    .replace(/^(-?)\./, (_, sign) => sign + '0.')
    .replace(/\.(?=e|$)/, '.0')
}

/** Return a typed JSON preview and the half-open UTF-16 range of the key in the supplied source. */
export function selectStructuredValue(pathname: string, anchor: string, source: string): { content: string; start: number; end: number } {
  const keys = pointer(anchor)
  // JSON syntax is stricter than the shared source-range parser's YAML grammar.
  const json = /\.json$/i.test(pathname)
  if (json) JSON.parse(source)
  // The parser's pairwise duplicate check is quadratic on wide maps. Check each map once below.
  const doc = parseDocument(source, { schema: 'core', intAsBigInt: true, resolveKnownTags: false, uniqueKeys: false })
  if (doc.errors.length || doc.warnings.length) throw new Error('Invalid structured data')
  visit(doc, {
    Alias() { throw new Error('Invalid structured alias') },
    Map(_, node) {
      const names = new Set<string>()
      for (const { key } of node.items) {
        if (!isScalar(key) || typeof key.value !== 'string' ||
          (key.type === 'PLAIN' && key.value === '<<' && !key.tag)) throw new Error('Invalid mapping key')
        if (names.has(key.value)) throw new Error('Duplicate mapping key')
        names.add(key.value)
      }
    },
    Scalar(_, node) {
      if (typeof node.value === 'string' && /\p{Surrogate}/u.test(node.value)) {
        throw new Error('Invalid Unicode scalar')
      }
      if (typeof node.value === 'number' && /inf|nan/i.test(node.source ?? '')) {
        throw new Error('Non-finite number')
      }
    }
  })
  let node: unknown = doc.contents
  let range
  for (const key of keys) {
    if (!isMap(node)) throw new Error('Expected a mapping')
    const pair = node.items.find(pair => isScalar(pair.key) && pair.key.value === key)
    if (!pair || !isScalar(pair.key)) throw new Error('Missing mapping key')
    range = pair.key.range
    node = pair.value
  }
  if (!range) throw new Error('Missing key range')
  return { content: encode(node, json), start: range[0], end: range[1] }
}
