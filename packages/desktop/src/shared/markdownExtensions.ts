/** File extensions opened as Markdown documents, lower case and without the dot. */
export const MARKDOWN_EXTENSIONS: readonly string[] = Object.freeze([
  'markdown',
  'mdown',
  'mkdn',
  'md',
  'mkd',
  'mdwn',
  'mdtxt',
  'mdtext',
  'mdx',
  'text',
  'txt'
])

export const hasMarkdownExtension = (filename: string): boolean =>
  MARKDOWN_EXTENSIONS.some((ext) => filename.toLowerCase().endsWith(`.${ext}`))

export const CONFIG_EXTENSIONS: readonly string[] = Object.freeze(['json', 'yaml', 'yml', 'toml'])

export const hasConfigExtension = (filename = ''): boolean =>
  CONFIG_EXTENSIONS.some((ext) => filename.toLowerCase().endsWith('.' + ext))

export const hasDocumentExtension = (filename: string): boolean =>
  hasMarkdownExtension(filename) || hasConfigExtension(filename)
