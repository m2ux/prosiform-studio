import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveStructuredTarget, selectStructuredValue, structuredPath } from 'main_renderer/filesystem/structured'

const writer = path.resolve('project', 'entry.md')
const root = path.dirname(writer)
const policy = path.join(root, 'rules', 'my policy.yaml')
const chosen = path.join(root, 'rules', 'strict.json')

describe('structured keys', () => {
  it.each([
    ['yaml', 'first: 🦉\r\nreview: {"a/b~c": "7", "A/b~c": 7}\n'],
    ['json', '{"first":"🦉","review":{"a/b~c":"7","A/b~c":7}}']
  ])('returns the exact key range and typed value for encoded %s links', async(ext, source) => {
    const link = 'rules/my%20policy.' + ext + '#%2Freview%2Fa~1b%7E0c'
    const parsed = structuredPath(link, root)
    if (!parsed) throw new Error('Expected a structured link')
    const target = await resolveStructuredTarget(parsed.pathname, parsed.anchor)
    expect(target.pathname).toBe(path.join(root, 'rules', 'my policy.' + ext))
    const result = selectStructuredValue(target.pathname, target.anchor, source)
    expect(result.content).toBe('"7"')
    expect(source.slice(result.start, result.end)).toBe('"a/b~c"')
    const other = selectStructuredValue(target.pathname, '/review/A~1b~0c', source)
    expect(other.content).toBe('7')
    expect(source.slice(other.start, other.end)).toBe('"A/b~c"')
  })

  it('decodes once and preserves empty keys and literal escape sequences', () => {
    expect(structuredPath('../notes%23draft%3F%2523%2Ejson#%2F', root)).toEqual({
      pathname: path.resolve(root, '../notes#draft?%23.json'), anchor: '%2F'
    })
    const source = '{"":{"%2F":{"~1":{"__proto__":null}}}}'
    expect(selectStructuredValue(chosen, '//%252F/~01/__proto__', source).content).toBe('null')
  })

  it.each([
    'policy.json', 'policy.json#', 'policy.json#named', 'policy.yaml#%252Fname', 'notes.md#/title',
    'policy.yml#/key', 'policy.toml#/key', 'https://example.org/policy.json#/name', '//host/policy.yaml#/key'
  ])('leaves %s to ordinary links', href => {
    expect(structuredPath(href, root)).toBeUndefined()
  })

  it.each([
    'policy.json?raw#/key', 'a%2Fpolicy.json#/key', 'bad%ZZ%2Ejson#/key', 'bad%FF%2Eyaml#/key',
    '/policy.yaml#/key', 'C:/policy.json#/key'
  ])('refuses an invalid structured path in %s', href => {
    expect(() => structuredPath(href, root)).toThrow()
  })

  it('renders a selected subtree as JSON without losing digits or scalar types', () => {
    const source = 'review: {caps: [true, null, "1", 0x10, 9007199254740993, +.031E+003, -00012., 0.12345678901234567890]}\nprivate: other'
    expect(selectStructuredValue(policy, '/review', source).content).toBe(
      '{"caps":[true,null,"1",16,9007199254740993,0.031e+003,-12.0,0.12345678901234567890]}'
    )
    expect(selectStructuredValue(chosen, '/review', '{"review":[1e500,"2"]}').content).toBe('[1e500,"2"]')
  })

  it('retains JSON numeric literals including negative zero and large exponents', () => {
    const source = '{"cap":[-0, -0.0, 1E+500, 9007199254740993]}'
    expect(selectStructuredValue(chosen, '/cap', source).content).toBe('[-0,-0.0,1E+500,9007199254740993]')
  })

  it('locates escaped JSON keys in tab-indented source', () => {
    const source = '{\n\t"\\uD834\\uDD1E": {\n\t\t"\\u0063ap": 7\n\t}\n}'
    const result = selectStructuredValue(chosen, '/𝄞/cap', source)
    expect(result.content).toBe('7')
    expect(source.slice(result.start, result.end)).toBe('"\\u0063ap"')
  })

  it.each(['', 'review', '/~', '/a~2', '/a%ZZ', '/%C2'])('refuses malformed pointer %s', async(anchor) => {
    await expect(resolveStructuredTarget(policy, anchor)).rejects.toThrow()
  })

  it.each([
    [policy, '/cap', 'Cap: 1'],
    [policy, '/cap', 'cap: 1\ncap: 2'],
    [policy, '/cap', 'cap: 1\n1: 2'],
    [policy, '/cap', 'cap: .nan'],
    [policy, '/cap', 'other: &a 7\ncap: *a'],
    [policy, '/cap/0', 'cap: [7]'],
    [chosen, '/cap', '{"cap": 1, "c\\u0061p":2}'],
    [chosen, '/cap', '{"cap": "\\uDC00"}'],
    [chosen, '/cap', '{"cap": 1,}']
  ])('refuses unresolved or ambiguous data in %s at %s for %s', (pathname, anchor, source) => {
    expect(() => selectStructuredValue(pathname, anchor, source)).toThrow()
  })
})

describe('Prosiform preset selection', () => {
  const markdown = [
    '---', 'prosiform:', '  default:', '    subst:', '      pairs:',
    '        - "rules/my%20policy.yaml": "strict.json"',
    '        - "rules/my%20policy.yaml#%2Fcap": "#/ordinary"',
    '        - "rules/my%20policy.yaml#/ordinary": "other.json"',
    '---'
  ].join('\n')

  it('prefers an exact route, applies it once and resolves file swaps beside the key document', async() => {
    const context = { writer, markdown }
    expect(await resolveStructuredTarget(policy, '/cap', context)).toEqual({ pathname: policy, anchor: '/ordinary' })
    expect(await resolveStructuredTarget(policy, '/other', context)).toEqual({ pathname: chosen, anchor: '/other' })
  })

  it('ignores unrelated aliases in ordinary Markdown front matter', async() => {
    const markdown = '---\ntitle: &title Review\ndescription: *title\n---'
    expect(await resolveStructuredTarget(policy, '/cap', { writer, markdown })).toEqual({ pathname: policy, anchor: '/cap' })
  })

  it('matches default preset names case-insensitively and checks declared file paths', async() => {
    const markdown = [
      '---', 'prosiform:', '  Default:', '    data: {files: [rules/my%20policy.yaml, rules/strict.json]}',
      '    subst: {pairs: [{rules/my%20policy.yaml: strict.json}]}', '---'
    ].join('\n')
    expect(await resolveStructuredTarget(policy, '/cap', { writer, markdown })).toEqual({ pathname: chosen, anchor: '/cap' })
  })

  it.each(['policy.json', 'trial.json'])('rejects a swap with only %s declared', async(file) => {
    const markdown = [
      '---', 'prosiform:', '  default:', '    data: {files: [' + file + ']}',
      '    subst: {pairs: [{policy.json: trial.json}]}', '---'
    ].join('\n')
    await expect(resolveStructuredTarget(path.join(root, 'policy.json'), '/cap', { writer, markdown })).rejects.toThrow(/declared/)
  })

  it('uses the active ledger route with decoded keys even when the requested file is absent', async() => {
    const requested = { path: policy, pointer: ['cap'] }
    const effective = { path: chosen, pointer: ['limit/~', '%2F'] }
    const context = { writer, markdown, selections: [{ requested, effective }] }
    const target = await resolveStructuredTarget(policy, '%2Fcap', context)
    expect(target).toEqual({ pathname: chosen, anchor: '/limit~1~0/%252F' })
    const source = '{"limit/~":{"%2F":5}}'
    const result = selectStructuredValue(target.pathname, target.anchor, source)
    expect(result.content).toBe('5')
    expect(source.slice(result.start, result.end)).toBe('"%2F"')
    context.selections.push({ requested, effective: requested })
    await expect(resolveStructuredTarget(policy, '/cap', context)).rejects.toThrow(/Ambiguous/)
  })
})
