import { parseTree, printParseErrorCode, type Node as JsonNode, type ParseError } from 'jsonc-parser'
import { parseTOML, type AST as TomlAst } from 'toml-eslint-parser'
import { isAlias, isMap, isNode, isScalar, isSeq, parseDocument, Scalar, stringify, visit, type Node } from 'yaml'

export interface ConfigNode {
  kind: 'object' | 'array' | 'text' | 'number' | 'boolean' | 'null' | 'date'
  start: number
  end: number
  keyStart?: number
  keyEnd?: number
  key?: string
  value?: string
  children?: ConfigNode[]
  editable?: boolean
  editorHint?: string
  scalarType?: string
  blockIndent?: number
}

export class ConfigDiagnostic extends Error {
  readonly offset: number
  readonly line: number
  readonly column: number

  constructor(source: string, offset: number, explanation: string) {
    const lines = source.slice(0, offset).split('\n')
    const column = (lines.at(-1)?.length ?? 0) + 1
    super(`Line ${lines.length}, column ${column}: ${explanation}`)
    this.offset = offset
    this.line = lines.length
    this.column = column
  }
}

type Range = readonly [number, number]

function container(kind: 'object' | 'array', [start, end]: Range): ConfigNode {
  return { kind, start, end, children: [] }
}

function scalar(kind: ConfigNode['kind'], [start, end]: Range, value: string, scalarType?: string): ConfigNode {
  return { kind, start, end, value, editable: kind !== 'null', scalarType }
}

function name(node: ConfigNode, key: string, [keyStart, keyEnd]: Range): ConfigNode {
  return { ...node, key, keyStart, keyEnd }
}

function jsonRange(node: JsonNode): Range {
  return [node.offset, node.offset + node.length]
}

function jsonNode(source: string, node: JsonNode): ConfigNode {
  const range = jsonRange(node)
  if (node.type === 'array') {
    const children = (node.children ?? []).map(child => jsonNode(source, child))
    return { ...container('array', range), children }
  }
  if (node.type === 'object') {
    const keys = new Set<string>()
    const children = (node.children ?? []).map(property => {
      const [keyNode, value] = property.children ?? []
      if (!keyNode || !value) throw new ConfigDiagnostic(source, property.offset, 'Invalid object field')
      const key = String(keyNode.value)
      if (keys.has(key)) throw new ConfigDiagnostic(source, keyNode.offset, 'Duplicate object key')
      keys.add(key)
      return name(jsonNode(source, value), key, jsonRange(keyNode))
    })
    return { ...container('object', range), children }
  }
  const literal = source.slice(...range)
  if (node.type === 'string') return scalar('text', range, String(node.value))
  if (node.type === 'null') return scalar('null', range, literal)
  if (node.type === 'boolean') return scalar('boolean', range, literal)
  return scalar('number', range, literal)
}

function yamlTree(source: string): ConfigNode {
  const doc = parseDocument(source, { intAsBigInt: true, keepSourceTokens: true })
  const problem = doc.errors[0] ?? doc.warnings[0]
  if (problem) throw new ConfigDiagnostic(source, problem.pos[0], problem.message.split('\n')[0])

  const shared = new Set<Node>()
  visit(doc, { Alias: (_, alias) => {
    const target = alias.resolve(doc)
    if (!target) throw new ConfigDiagnostic(source, alias.range?.[0] ?? 0, 'Unknown alias target')
    shared.add(target)
  } })
  const active = new Set<Node>()
  let remaining = 100000

  function visitNode(input: unknown, depth: number, locked = false): ConfigNode {
    const node = isNode(input) ? input : null
    const start = node?.range?.[0] ?? 0
    const end = node?.range?.[1] ?? start
    const range = [start, end] as const
    if (--remaining < 0 || depth > 256) throw new ConfigDiagnostic(source, start, 'Configuration is too complex for the data view')
    if (node === null) return scalar('null', range, 'null')
    locked ||= shared.has(node)
    if (isAlias(node)) {
      const target = node.resolve(doc)
      if (!target || active.has(target)) {
        return { ...scalar('text', range, node.source), editable: false, editorHint: 'Recursive reference' }
      }
      return { ...visitNode(target, depth + 1, true), start, end }
    }

    active.add(node)
    try {
      if (isSeq(node)) {
        const children = node.items.map(item => visitNode(item, depth + 1, locked))
        return { ...container('array', range), children }
      }
      if (isMap(node)) {
        const children = node.items.map(pair => {
          const keyRange = isNode(pair.key) ? pair.key.range : undefined
          const keyStart = keyRange?.[0] ?? start
          const keyEnd = keyRange?.[1] ?? keyStart
          const key = isScalar(pair.key) && typeof pair.key.value === 'string'
            ? pair.key.value
            : source.slice(keyStart, keyEnd)
          return name(visitNode(pair.value, depth + 1, locked), key, [keyStart, keyEnd])
        })
        return { ...container('object', range), children }
      }
      const literal = source.slice(start, end)
      let field: ConfigNode
      if (node.value === null) field = scalar('null', range, 'null')
      else if (typeof node.value === 'string') field = scalar('text', range, node.value)
      else if (typeof node.value === 'boolean') field = scalar('boolean', range, String(node.value))
      else if (typeof node.value === 'bigint' || typeof node.value === 'number') {
        field = scalar('number', range, literal, typeof node.value)
      } else if (node.value instanceof Date) {
        field = scalar('date', range, literal, 'yaml-timestamp')
      } else {
        return { ...scalar('text', range, literal), editable: false, editorHint: 'Edit this representation in source' }
      }
      if (node.srcToken?.type === 'block-scalar') field.blockIndent = node.srcToken.indent
      if (locked || node.tag) return { ...field, editable: false, editorHint: 'Edit shared or tagged values in source' }
      return field
    } finally {
      active.delete(node)
    }
  }

  return visitNode(doc.contents, 0)
}

type TomlKey = TomlAst.TOMLBare | TomlAst.TOMLQuoted
const tomlKey = (key: TomlKey): string => key.type === 'TOMLBare' ? key.name : key.value

/** Resolve dotted keys and array-of-table indexes in declaration order. */
function tomlInsert(root: ConfigNode, path: (string | number)[], keys: TomlKey[], leaf: ConfigNode): ConfigNode {
  let node = root
  let keyIndex = 0
  for (const [index, part] of path.entries()) {
    const key = typeof part === 'string' ? keys[keyIndex++] : undefined
    if (!node.children) throw new Error('Invalid TOML table path')
    const child = typeof part === 'number'
      ? node.children[part]
      : node.children.find(child => child.key === part)
    if (child) {
      // Implicit parents can first appear as part of a dotted key.
      child.end = Math.max(child.end, leaf.end)
      node = child
    } else {
      let child = index === path.length - 1 ? leaf
        : container(typeof path[index + 1] === 'number' ? 'array' : 'object', [key?.range[0] ?? leaf.start, leaf.end])
      if (key && typeof part === 'string') child = name(child, part, key.range)
      node.children.push(child)
      node = child
    }
  }
  return node
}

function tomlValue(source: string, node: TomlAst.TOMLContentNode): ConfigNode {
  const { range } = node
  if (node.type === 'TOMLArray') {
    return { ...container('array', range), children: node.elements.map(item => tomlValue(source, item)) }
  }
  if (node.type === 'TOMLInlineTable') {
    const object = container('object', range)
    for (const { key, value } of node.body) {
      tomlInsert(object, key.keys.map(tomlKey), key.keys, tomlValue(source, value))
    }
    return object
  }
  const literal = source.slice(...range)
  if (node.kind === 'string') return scalar('text', range, node.value)
  if (node.kind === 'boolean') return scalar('boolean', range, String(node.value))
  if (node.kind === 'integer' || node.kind === 'float') return scalar('number', range, literal, node.kind)
  return scalar('date', range, literal, node.kind)
}

function tomlTree(source: string): ConfigNode {
  const contents = parseTOML(source).body[0]
  const root = container('object', [0, source.length])
  for (const item of contents.body) {
    if (item.type === 'TOMLKeyValue') {
      tomlInsert(root, item.key.keys.map(tomlKey), item.key.keys, tomlValue(source, item.value))
      continue
    }
    const table = tomlInsert(root, item.resolvedKey, item.key.keys, container('object', item.range))
    for (const { key, value } of item.body) {
      tomlInsert(table, key.keys.map(tomlKey), key.keys, tomlValue(source, value))
    }
  }
  return root
}

export function tomlTableRanges(source: string): { start: number; end: number }[] {
  return parseTOML(source).body[0].body.flatMap(item =>
    item.type === 'TOMLTable' ? [{ start: item.range[0], end: item.range[1] }] : [])
}

export function parseConfiguration(pathname: string, source: string): ConfigNode {
  try {
    if (/\.json$/i.test(pathname)) {
      const errors: ParseError[] = []
      const ast = parseTree(source, errors, { disallowComments: true, allowTrailingComma: false })
      const first = errors[0]
      if (first) throw new ConfigDiagnostic(source, first.offset, printParseErrorCode(first.error))
      if (!ast) throw new ConfigDiagnostic(source, 0, 'Expected a JSON value')
      // The tree supplies ranges. JSON.parse also checks strict JSON whitespace and token syntax.
      JSON.parse(source)
      return jsonNode(source, ast)
    }
    if (/\.toml$/i.test(pathname)) return tomlTree(source)
    return yamlTree(source)
  } catch (error) {
    if (!(error instanceof Error) || error instanceof ConfigDiagnostic) throw error
    const offset = 'index' in error && typeof error.index === 'number' ? error.index : 0
    throw new ConfigDiagnostic(source, offset, error.message)
  }
}

function nodeAt(root: ConfigNode, field: ConfigNode): ConfigNode | undefined {
  if (root.start === field.start && root.end === field.end && root.kind === field.kind && root.value === field.value) return root
  for (const child of root.children ?? []) {
    const match = nodeAt(child, field)
    if (match) return match
  }
}

function sameData(before: ConfigNode, after: ConfigNode, edited: ConfigNode, newEnd: number, input: string): boolean {
  if (before.kind !== after.kind || before.key !== after.key || before.scalarType !== after.scalarType ||
    before.children?.length !== after.children?.length) return false
  if (before === edited) {
    return after.editable === true && before.start === after.start && after.end === newEnd &&
      (before.kind !== 'text' || after.value === input)
  }
  if (before.value !== after.value) return false
  if (!before.children || !after.children) return true
  const children = after.children
  return before.children.every((child, i) => sameData(child, children[i], edited, newEnd, input))
}

function yamlBlockEdits(current: string, input: string, indent: number, quoted: string): { text: string; length: number }[] {
  const header = /^[|>][\d+-]*([ \t]*(?:#[^\r\n]*)?)(\r?\n)/.exec(current)
  if (!header) return [{ text: quoted, length: quoted.length }]
  const [, comment, eol] = header
  const plain = { text: quoted + comment + eol, length: quoted.length }
  const field = new Scalar(input)
  field.type = current[0] === '|' ? Scalar.BLOCK_LITERAL : Scalar.BLOCK_FOLDED
  const rendered = stringify({ value: field }, { lineWidth: 0 }).slice('value: '.length)
  const generatedHeader = /^[|>][\d+-]*\n/.exec(rendered)
  if (!generatedHeader) return [plain]
  const signature = generatedHeader[0].slice(0, -1)
  const body = rendered.slice(generatedHeader[0].length)
    .split('\n').map(line => line ? ' '.repeat(indent) + line : line).join(eol)
  const text = signature + comment + eol + body
  return [{ text, length: text.length }, plain]
}

export function replaceConfigValue(pathname: string, source: string, node: ConfigNode, input: string): string {
  const before = parseConfiguration(pathname, source)
  const field = nodeAt(before, node)
  if (!field?.editable) throw new Error('Choose an editable value in the current document')
  if (input === field.value) return source

  let literals = [{ text: input, length: input.length }]
  if (field.kind === 'text') {
    const current = source.slice(field.start, field.end)
    const quoted = JSON.stringify(input).replaceAll('\u007f', '\\u007F')
    const add = (text: string) => literals.unshift({ text, length: text.length })
    literals = [{ text: quoted, length: quoted.length }]
    if (field.blockIndent !== undefined) {
      literals = yamlBlockEdits(current, input, field.blockIndent, quoted)
    } else if (/\.ya?ml$/i.test(pathname) && !input.includes('\n')) {
      if (current.startsWith("'")) add("'" + input.replaceAll("'", "''") + "'")
      else if (!current.startsWith('"')) add(input)
    } else if (/\.toml$/i.test(pathname) && current.startsWith("'") && !/['\p{Cc}]/u.test(input)) {
      add("'" + input + "'")
    }
  }
  for (const literal of literals) {
    const updated = source.slice(0, field.start) + literal.text + source.slice(field.end)
    try {
      const after = parseConfiguration(pathname, updated)
      if (sameData(before, after, field, field.start + literal.length, input)) return updated
    } catch {
      // A different string quoting style may preserve the field's type and meaning.
    }
  }
  throw new ConfigDiagnostic(source, field.start, 'Enter a value of the same type')
}
