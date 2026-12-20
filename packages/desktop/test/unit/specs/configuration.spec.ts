import { describe, expect, it } from 'vitest'
import { parseConfiguration, replaceConfigValue, tomlTableRanges, type ConfigNode } from '@shared/configuration'

function get(root: ConfigNode, ...path: (string | number)[]): ConfigNode {
  let current = root
  for (const key of path) {
    const node = typeof key === 'number' ? current.children?.[key] : current.children?.find(node => node.key === key)
    if (!node) throw new Error('Missing field ' + key)
    current = node
  }
  return current
}

describe('configuration data views', () => {
  it('keeps exact key order, quoted keys and numeric literals in JSON', () => {
    const source = '{"20": 9007199254740993, "2": -0, "a\\u002fb~c": { "code": "007", "list": [ true, null ] }}'
    const root = parseConfiguration('policy.json', source)
    expect(root.children?.map(child => child.key)).toEqual(['20', '2', 'a/b~c'])
    expect(get(root, '20').value).toBe('9007199254740993')
    expect(get(root, '2').value).toBe('-0')
    const field = get(root, 'a/b~c')
    expect(source.slice(field.keyStart, field.keyEnd)).toBe('"a\\u002fb~c"')
    expect(get(field, 'code')).toMatchObject({ kind: 'text', value: '007' })
    expect(get(field, 'list', 1)).toMatchObject({ kind: 'null', editable: false })
    expect(replaceConfigValue('policy.json', source, get(root, '20'), '9007199254740994'))
      .toBe(source.replace('9007199254740993', '9007199254740994'))
  })

  it.each(['{"a":1,"\\u0061":2}', '{\n  "v": [1,]\n}', '{\n // comment\n "v": 2\n}'])(
    'rejects invalid JSON with a location %s', (source) => {
      expect(() => parseConfiguration('policy.json', source)).toThrow(/Line \d+, column \d+/)
    })

  it('edits one YAML literal and preserves comments, nested arrays and line endings', () => {
    const source = '# policy\r\nreview:\r\n  cap: 7  # per run\r\n  code: \'007\'\r\n  reviewers:\r\n    - name: Ada\r\n      lead: true\r\n'
    const root = parseConfiguration('policy.yml', source)
    expect(get(root, 'review', 'reviewers', 0, 'lead')).toMatchObject({ kind: 'boolean', value: 'true' })
    expect(replaceConfigValue('policy.yml', source, get(root, 'review', 'cap'), '12'))
      .toBe(source.replace('cap: 7', 'cap: 12'))
    expect(replaceConfigValue('policy.yml', source, get(root, 'review', 'code'), '008'))
      .toBe(source.replace("'007'", "'008'"))
  })

  it('quotes a YAML string when needed to preserve its type', () => {
    const source = 'code: initial  # text\n'
    const value = get(parseConfiguration('policy.yaml', source), 'code')
    expect(replaceConfigValue('policy.yaml', source, value, 'true')).toBe('code: "true"  # text\n')
    expect(replaceConfigValue('policy.yaml', source, value, 'a\nb')).toBe('code: "a\\nb"  # text\n')
  })

  it('edits a block scalar while preserving the adjacent mapping', () => {
    const source = 'code: | # example\n  first\n  second\nkeep: true\n'
    const value = get(parseConfiguration('policy.yaml', source), 'code')
    expect(value.value).toBe('first\nsecond\n')
    const updated = replaceConfigValue('policy.yaml', source, value, 'third\nfourth\n')
    expect(updated).toContain('# example')
    expect(updated).toContain('keep: true\n')
    expect(get(parseConfiguration('policy.yaml', updated), 'code').value).toBe('third\nfourth\n')
    expect(updated.slice(0, value.start)).toBe(source.slice(0, value.start))
    expect(updated.endsWith(source.slice(value.end))).toBe(true)
  })

  it('does not let an alias edit change its target or another field', () => {
    const source = 'template: &policy { cap: 7 }\nshared: *policy\nindependent: 7\n'
    const root = parseConfiguration('policy.yml', source)
    expect(get(root, 'template', 'cap').editable).toBe(false)
    const aliasField = get(root, 'shared', 'cap')
    expect(aliasField).toMatchObject({ kind: 'number', value: '7', editable: false })
    expect(() => replaceConfigValue('policy.yml', source, aliasField, '8')).toThrow(/editable/)
    expect(replaceConfigValue('policy.yml', source, get(root, 'independent'), '8'))
      .toBe(source.replace('independent: 7', 'independent: 8'))
    expect(get(parseConfiguration('policy.yaml', 'nested: &nested [*nested]'), 'nested', 0).editable).toBe(false)
  })

  it('decodes TOML dotted and quoted keys, nested tables and repeated records', () => {
    const source = [
      'capture."a.b" = { data = [1, "007"], active = true }',
      '[[reviewers]]', 'name = "Ada"', '[reviewers.role]', 'leader = true',
      '[[reviewers]]', 'name = "Kai"', '[reviewers.role]', 'leader = false'
    ].join('\n') + '\n'
    const root = parseConfiguration('policy.toml', source)
    expect(get(root, 'capture', 'a.b', 'data', 1)).toMatchObject({ kind: 'text', value: '007' })
    expect(get(root, 'reviewers').kind).toBe('array')
    expect(get(root, 'reviewers', 0, 'role', 'leader').value).toBe('true')
    expect(get(root, 'reviewers', 1, 'role', 'leader').value).toBe('false')
    expect(replaceConfigValue('policy.toml', source, get(root, 'reviewers', 1, 'name'), 'Li'))
      .toBe(source.replace('"Kai"', '"Li"'))
    expect(tomlTableRanges(source).map(({ start, end }) => source.slice(start, end))).toEqual([
      '[[reviewers]]\nname = "Ada"', '[reviewers.role]\nleader = true',
      '[[reviewers]]\nname = "Kai"', '[reviewers.role]\nleader = false'
    ])
  })

  it('preserves TOML date, time, number kinds and exact large integer digits', () => {
    const source = 'date = 2001-03-04\ntime = 07:08:09\ncount = 9223372036854775807\nratio = 1.25\n'
    const root = parseConfiguration('policy.toml', source)
    expect(get(root, 'count').value).toBe('9223372036854775807')
    expect(replaceConfigValue('policy.toml', source, get(root, 'count'), '9223372036854775806'))
      .toBe(source.replace('9223372036854775807', '9223372036854775806'))
    const date = get(root, 'date')
    expect(date).toMatchObject({ kind: 'date', value: '2001-03-04' })
    expect(replaceConfigValue('policy.toml', source, date, '2002-01-02')).toBe(source.replace('2001-03-04', '2002-01-02'))
    expect(() => replaceConfigValue('policy.toml', source, date, '23:04:05')).toThrow(/same type/)
    expect(() => replaceConfigValue('policy.toml', source, get(root, 'ratio'), '2')).toThrow(/same type/)
  })

  it('retains multiline TOML text, the comment and the rest of the inline table', () => {
    const source = 'note = {\n  text = """old\nline""",  # retained\n  cap = 2,\n}\n'
    const value = get(parseConfiguration('policy.toml', source), 'note', 'text')
    const updated = replaceConfigValue('policy.toml', source, value, 'new\nline')
    expect(updated).toBe('note = {\n  text = "new\\nline",  # retained\n  cap = 2,\n}\n')
    expect(get(parseConfiguration('policy.toml', updated), 'note', 'text').value).toBe('new\nline')
  })

  it.each([
    ['policy.yaml', 'cap: 7\n', '8\nextra: 9'],
    ['policy.yaml', 'cap: 7\n', 'true'],
    ['policy.yaml', 'cap: 7\n', '8 # text'],
    ['policy.json', '{"cap": 7}', '8, "extra": 9'],
    ['policy.toml', 'cap = 7\n', '8\nextra = 9'],
    ['policy.toml', 'cap = 7\n', '8.0']
  ])('rejects edits that would add tokens or change types in %s', (pathname, source, input) => {
    const field = get(parseConfiguration(pathname, source), 'cap')
    expect(() => replaceConfigValue(pathname, source, field, input)).toThrow(/same type/)
  })
})
