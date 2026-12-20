import { execFile } from 'node:child_process'
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { move } from 'fs-extra'
import { parse } from 'yaml'
import writeFileAtomic from 'write-file-atomic'
import { contentSha256 } from 'common/filesystem'
import { APP_NAME } from '@shared/product'
import type { BundleProcessEvent, BundleRequest, BundleResult } from '@shared/types/bundles'
import { BUNDLE_FOLDER_SUFFIX, expandBundlePath } from '@shared/types/bundles'
import { resolveLocalLinkTarget } from '../filesystem'
import { findOnPath, resolveCommand } from '../utils/resolveCommand'
import { entryRoutesMissingTarget, readBundleChoices, readRequiredChoices, requestedChoiceLabels } from './choices'
import type { LedgerSelection } from './selections'

type GeneratedBundle = { status: 'published'; folder: string; files: string[]; root: string; selections: LedgerSelection[] }
type UnpublishedBundle = Exclude<BundleResult, { status: 'published' }> & {
  probeEntryChoices?: true | { reference: string; source: string }
}
type GenerationResult = UnpublishedBundle | GeneratedBundle
type LedgerBundle = { file?: unknown; role?: unknown; document?: unknown; selected?: unknown; data?: LedgerSelection[] }

const exec = promisify(execFile)
const pfOptions = { timeout: 120_000, maxBuffer: 1024 * 1024, windowsHide: true }
const publishing = new Map<string, Promise<GenerationResult>>()

const privateMode = (mode: number): boolean => (mode & 0o077) === 0

async function ensurePrivateBundleDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const folder = await lstat(directory)
  const owner = process.getuid?.()
  if (!folder.isDirectory() || (owner !== undefined && (folder.uid !== owner || !privateMode(folder.mode)))) {
    throw new Error('The temporary bundle directory is unavailable.')
  }
}

const segment = (value: string): string => {
  const name = Array.from(value.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, '-'))
    .slice(0, 80).join('').replace(/^-+|-+$/g, '')
  return !name || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) ? 'bundle-' + (name || 'source') : name
}

export function bundleOutputPath(template: string, source: string, filename: string, link: string, root: string | null, time: Date): string {
  if (!template.trim()) return path.join(tmpdir(), 'prosiform-bundles')
  const folderName = path.basename(path.dirname(source))
  const date = [time.getFullYear(), time.getMonth() + 1, time.getDate()]
    .map(part => String(part).padStart(2, '0')).join('-')
  const clock = [time.getHours(), time.getMinutes(), time.getSeconds()]
    .map(part => String(part).padStart(2, '0')).join('-')
  const destination = expandBundlePath(template.trim(), {
    project: segment((root && path.basename(root)) || folderName),
    sourceFolder: segment(folderName),
    filename: segment(filename),
    link: segment(link.trim() || filename),
    date,
    dateTime: date + '_' + clock
  })
  if (!path.isAbsolute(destination)) throw new Error('Enter an absolute bundle output path in Settings.')
  return path.normalize(destination)
}

function entryFor(source: string, href: string, title: string, label: string): { cwd: string; ref: string; pathname: string; filename: string } {
  if (!path.isAbsolute(source)) throw new Error('Save the source document before generating a bundle.')
  const cwd = path.dirname(source)
  const target = href.trim()
  const fileUrl = /^file:/i.test(target) ? new URL(target) : null
  if (!target || (!fileUrl && (/^(?![a-z]:[/\\])[a-z][a-z0-9+.-]*:/i.test(target) || /^[/\\]{2}/.test(target))))
    throw new Error('Choose a link to a local Prosiform Markdown document.')
  const { pathname, anchor } = fileUrl
    ? { pathname: fileURLToPath(fileUrl), anchor: fileUrl.hash.slice(1) }
    : target.startsWith('#')
      ? { pathname: source, anchor: target.slice(1) }
      : resolveLocalLinkTarget(target, cwd)
  const extension = path.extname(pathname)
  if (!['.md', '.markdown'].includes(extension.toLowerCase())) {
    throw new Error('Choose a link to a local Prosiform Markdown document.')
  }
  const encoded = encodePfPath(path.relative(cwd, pathname))
  const fragment = anchor ? '#' + anchor.replace(/[\s<>\\]/g, encodeURIComponent) : ''
  const destination = encoded + fragment
  const linkTarget = /[()]/.test(destination) ? '<' + destination + '>' : destination
  const linkLabel = label.replace(/[\r\n]+/g, ' ').replace(/[\\[\]&<>\x60*_~!]/g, '\\$&')
  const escaped = title.replaceAll('&', '&amp;').replaceAll('\\', '\\\\').replaceAll('"', '\\"')
  return {
    cwd,
    pathname,
    ref: '[' + linkLabel + '](' + linkTarget + (title ? ' "' + escaped + '"' : '') + ')',
    filename: path.basename(pathname, extension)
  }
}

const encodePfPath = (pathname: string): string => pathname.split(path.sep).map(encodeURIComponent).join('/')

const inside = (root: string, file: string): boolean => {
  const relative = path.relative(root, file)
  return !!relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)
}

const lstatIfExists = (pathname: string) =>
  lstat(pathname).catch(error => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })

async function bundleStage(parent: string): Promise<{ root: string; output: string }> {
  let ancestor = parent
  const levels: string[] = []
  let denied: NodeJS.ErrnoException | undefined
  for (;;) {
    const folder = await stat(ancestor).catch(error => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    if (folder) {
      if (!folder.isDirectory()) throw new Error('The bundle output path is not a directory.')
      const root = await mkdtemp(path.join(ancestor, '.bundle-stage-')).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EACCES' && error.code !== 'EPERM' && error.code !== 'EROFS') throw error
        denied ??= error
      })
      // Deferred links leave this staging tree at the same depth as the final bundle.
      if (root) return { root, output: path.join(root, ...levels) }
    }
    const above = path.dirname(ancestor)
    if (above === ancestor) throw denied ?? new Error('The bundle output path is unavailable.')
    levels.unshift(path.basename(ancestor))
    ancestor = above
  }
}

async function bundleFolders(directory: string): Promise<string[]> {
  const folder = await lstatIfExists(directory)
  if (!folder) return []
  if (!folder.isDirectory()) throw new Error('The bundle run path is not a directory.')
  const entries = await readdir(directory, { withFileTypes: true })
  return entries
    .filter(entry => entry.isDirectory() && entry.name.endsWith(BUNDLE_FOLDER_SUFFIX))
    .map(entry => path.join(directory, entry.name))
}

function bundleLedger(text: string) {
  const ledger = parse(text, { maxAliasCount: 0 }) as {
    bundles?: LedgerBundle[]
    sources?: unknown
  } | null
  const records = ledger?.bundles
  const entries = Array.isArray(records) ? records.filter(record => record?.role === 'entry') : []
  const [entry] = entries
  if (!records || entries.length !== 1 || typeof entry?.file !== 'string')
    throw new Error('The pf ledger does not identify the entry bundle.')
  return { records, entry, sources: ledger?.sources }
}

function bundleVariant({ document, selected }: LedgerBundle): string {
  if (typeof document !== 'string' || !document || !Array.isArray(selected) || selected.some(name => typeof name !== 'string')) {
    throw new Error('The pf ledger does not identify the bundle selection.')
  }
  return JSON.stringify([document, [...selected].sort()])
}

async function readBundleLedger(folder: string) {
  return bundleLedger(await readFile(path.join(folder, 'ledger.yaml'), 'utf8'))
}

async function findBundle(folders: string[], variant: string): Promise<string | undefined> {
  for (const folder of folders) {
    try {
      const { entry } = await readBundleLedger(folder)
      if (bundleVariant(entry) === variant) return folder
    } catch {
      // An unreadable publication has no verified variant identity.
    }
  }
}

async function newBundlePath(directory: string, basename: string, variant: string): Promise<string> {
  const preferred = path.join(directory, basename)
  const occupied = await lstatIfExists(preferred)
  if (!occupied) return preferred
  const stem = path.basename(basename, BUNDLE_FOLDER_SUFFIX).slice(0, 40)
  const suffix = contentSha256(variant).slice(0, 32)
  return path.join(directory, stem + '-' + suffix + BUNDLE_FOLDER_SUFFIX)
}

async function protectBundleInputs(target: string, cwd: string, sources: unknown): Promise<void> {
  if (!Array.isArray(sources) || !sources.length) throw new Error('The pf ledger does not identify the input files.')
  const folder = await realpath(target)
  for (const source of sources) {
    if (typeof source?.path !== 'string' || !source.path) throw new Error('Invalid input path in the pf ledger.')
    const pathname = path.resolve(cwd, source.path)
    const resolved = await realpath(pathname).catch(error => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return pathname
      throw error
    })
    if ([pathname, resolved].some(file => !path.relative(folder, file) || inside(folder, file))) {
      throw new Error('The bundle destination contains an input file.\n' + resolved)
    }
  }
}

async function replaceBundle(staged: string, target: string, cwd: string, sources: unknown, variant?: string): Promise<void> {
  const transaction = await mkdtemp(path.join(path.dirname(target), '.bundle-publish-'))
  const incoming = path.join(transaction, 'incoming')
  const backup = path.join(transaction, 'previous')
  let keepBackup = false
  try {
    // Complete any cross-volume copy before moving the published folder.
    await move(staged, incoming)
    const current = await lstatIfExists(target)
    if (current) {
      if (!current.isDirectory()) throw new Error('The published bundle path is not a directory.')
      // pf protects its staging destination. The final folder needs the same check before replacement.
      await protectBundleInputs(target, cwd, sources)
      if (variant !== undefined) {
        const { entry } = await readBundleLedger(target)
        if (bundleVariant(entry) !== variant) throw new Error('The destination belongs to a different bundle selection.')
      }
      await rename(target, backup)
    }
    try {
      await rename(incoming, target)
    } catch (error) {
      if (current) {
        try {
          await rename(backup, target)
        } catch {
          keepBackup = true
          throw new Error('Could not restore the previous bundle. It is saved at ' + backup, { cause: error })
        }
      }
      throw error
    }
  } finally {
    if (!keepBackup) await rm(transaction, { recursive: true, force: true }).catch(() => {})
  }
}

async function readBundle(pathname: string) {
  const folder = await realpath(pathname)
  const { records, entry, sources } = await readBundleLedger(folder)
  const variant = bundleVariant(entry)
  const files = await Promise.all([entry, ...records.filter(record => record !== entry)].map(async record => {
    if (typeof record?.file !== 'string' || !record.file.endsWith('.bundle.md') || path.isAbsolute(record.file))
      throw new Error('Invalid bundle path in the pf ledger.')
    const pathname = path.resolve(folder, record.file)
    if (!inside(folder, pathname) || await realpath(pathname) !== pathname || !(await stat(pathname)).isFile())
      throw new Error('A file in the pf ledger is outside the published bundle folder.')
    return pathname
  }))
  const bundle = { status: 'published' as const, folder, files, selections: records.flatMap(record => record.data ?? []) }
  return { bundle, variant, sources }
}

async function rememberBundleParent(userData: string, id: string, parent: string): Promise<string> {
  const file = path.join(userData, 'bundle-destinations', id)
  try {
    const stored = await readFile(file, 'utf8')
    if (!path.isAbsolute(stored)) throw new Error('Invalid saved bundle destination.')
    return stored
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    await mkdir(path.dirname(file), { recursive: true })
    await writeFileAtomic(file, parent, { encoding: 'utf8', mode: 0o600 })
    return parent
  }
}

type Diagnostic = Parameters<typeof readRequiredChoices>[0] & {
  severity?: string; code?: string; message?: string; remedy?: string; resolved?: string
  chain?: string[]; location?: unknown; reference?: unknown; source?: unknown
}

function readDiagnostics(stderr: string): Array<{ line: string; diagnostic: Diagnostic }> {
  const diagnostics: Array<{ line: string; diagnostic: Diagnostic }> = []
  for (const line of stderr.split(/\r?\n/)) {
    try {
      const diagnostic = JSON.parse(line) as Diagnostic
      if (diagnostic?.severity) diagnostics.push({ line: line.trim(), diagnostic })
    } catch { /* An unrecognized CLI still reports its original error below. */ }
  }
  return diagnostics
}

async function readFailure(runPf: (args: string[]) => Promise<{ stdout: string }>, error: unknown): Promise<UnpublishedBundle> {
  const { code, stderr: output } = error as { code?: number | string; stderr?: string } ?? {}
  const stderr = output?.trim()
  const fallback = error instanceof Error ? error.message : String(error)
  if (!stderr) return { status: 'failed', message: fallback }
  const diagnostics = readDiagnostics(stderr)
  const errors = diagnostics.filter(({ diagnostic }) => diagnostic.severity === 'error')
  if (code === 5 && !errors.length) {
    const disclosures = diagnostics.filter(({ diagnostic }) => diagnostic.severity === 'info' && diagnostic.code === 'I_CHOICE_REQUIRED')
    if (disclosures.length === 1) return { status: 'choices', groups: readRequiredChoices(disclosures[0].diagnostic) }
  }
  const first = errors[0]?.diagnostic
  if (!first) return { status: 'failed', message: stderr }
  const labels = first.code === 'E_ALTERNATIVE_UNRESOLVED' ? requestedChoiceLabels(first.remedy ?? '') : []
  if (errors.length === 1 && labels.length && first.resolved) {
    const { stdout } = await runPf(['--presets=' + encodePfPath(first.resolved)])
    return { status: 'choices', groups: readBundleChoices(stdout, labels) }
  }
  const missingEntryChoices = errors.length === 1 && first.code === 'E_ALTERNATIVE_UNRESOLVED'
    && first.location === undefined && Array.isArray(first.chain) && first.chain.length === 1
    && typeof first.remedy === 'string'
    && first.remedy.split('\n').every(line => /^Select one alternative for .+ in the title\.$/.test(line))
  const missingTarget = errors.length === 1 && first.code === 'E_TARGET_NOT_FOUND'
    && typeof first.reference === 'string' && typeof first.source === 'string'
    ? { reference: first.reference, source: first.source }
    : undefined
  return {
    status: 'failed',
    message: errors.map(({ diagnostic }) => [diagnostic.message, diagnostic.remedy].filter(Boolean).join('\n')).join('\n\n'),
    reported: errors.map(({ line }) => line),
    probeEntryChoices: missingEntryChoices ? true : missingTarget
  }
}

export async function generateBundle(
  request: BundleRequest,
  { template, pfExecutablePath }: { template: string; pfExecutablePath: string },
  userData: string,
  report: (output: BundleProcessEvent) => void
): Promise<GenerationResult> {
  try {
    if (!request || !request.source) throw new Error('Save the source document before generating a bundle.')
    const { href, source, title, label, projectRoot, startedAt, picks } = request
    if (!Array.isArray(picks) || picks.length > 256 || picks.some(pick => typeof pick !== 'string' || pick.length > 1024)
      || !Number.isFinite(new Date(startedAt).getTime())) throw new Error('Invalid bundle request.')
    const untitled = !title.trim()
    const entry = entryFor(source, href, untitled && picks.length ? '?' : title, label)
    const choiceRef = untitled && !picks.length ? entryFor(source, href, '?', label).ref : undefined
    if (pfExecutablePath && !path.isAbsolute(pfExecutablePath))
      throw new Error('Enter an absolute path for the pf executable in Settings.')
    const executable = await resolveCommand('pf', { override: pfExecutablePath })
    if (!executable) {
      throw new Error(pfExecutablePath
        ? 'The pf executable selected in Settings is unavailable or cannot be executed.\n' + pfExecutablePath
        : `Prosiform pf was not found. Set the pf executable in ${APP_NAME} Settings or install pf on your PATH.`)
    }
    // A relative PATH entry is relative to the app, even when pf reads in a document's directory.
    const env = { ...process.env, PATH: process.env.PATH?.split(path.delimiter).map(dir => path.resolve(dir)).join(path.delimiter) }
    const executablePath = path.isAbsolute(executable) ? executable : findOnPath(executable, process.platform, env) ?? executable
    const { cwd } = entry
    const sourceRoot = await realpath(cwd)
    const runPf = (args: string[], emit = report) => {
      const launchDate = new Date()
      const launchTime = launchDate.toTimeString().slice(0, 8) + '.' + String(launchDate.getMilliseconds()).padStart(3, '0')
      emit({ kind: 'command', executable: executablePath, args, launchedAt: launchDate.getTime(), launchTime })
      const completion = exec(executable, args, { cwd: sourceRoot, env, ...pfOptions })
      const { child } = completion
      child.stdout?.on('data', (text: string) => emit({ kind: 'stdout', text }))
      child.stderr?.on('data', (text: string) => emit({ kind: 'stderr', text }))
      return completion.finally(() => {
        emit({ kind: 'exit', code: child.exitCode, signal: child.signalCode })
      })
    }
    const canReadReplacement = async(pathname: string, anchor: string): Promise<boolean> => {
      const reference = './' + encodePfPath(path.relative(sourceRoot, pathname)) + (anchor ? '#' + encodeURIComponent(anchor) : '')
      try {
        await runPf(['-d', 'json', '-c', reference], () => {})
        return true
      } catch (error) {
        const { stderr } = error as { stderr?: string } ?? {}
        const diagnostics = readDiagnostics(stderr ?? '')
        // A deeper failure may need the entry's own routing pairs.
        return diagnostics.length > 0 && !diagnostics.some(({ diagnostic }) =>
          diagnostic.severity === 'error' && diagnostic.code !== 'E_ALTERNATIVE_UNRESOLVED'
          && Array.isArray(diagnostic.chain) && diagnostic.chain.length === 1)
      }
    }
    const outputTemplate = template.trim()
    const parentAt = (time: Date) => bundleOutputPath(outputTemplate, source, entry.filename, label, projectRoot, time)
    const base = parentAt(new Date(2000, 0, 1))
    const temporaryDirectory = outputTemplate ? undefined : path.join(base, path.basename(path.dirname(entry.pathname)) || 'root')
    const id = temporaryDirectory ?? contentSha256(JSON.stringify([outputTemplate, base, sourceRoot, path.relative(cwd, entry.pathname)]))
    const previous = publishing.get(id)
    const operation = (previous ?? Promise.resolve()).catch(() => {}).then(async() => {
      const destination = parentAt(new Date(startedAt))
      const parent = /\{date(?:Time)?\}/.test(outputTemplate)
        ? await rememberBundleParent(userData, id, destination)
        : destination
      const directory = temporaryDirectory ?? path.join(parent, 'run-' + id.slice(0, 32))
      const pickArgs = picks.map(pick => '--pick=' + pick)
      if (temporaryDirectory) await ensurePrivateBundleDirectory(parent)
      const stage = await bundleStage(parent)
      try {
        try {
          await runPf(['-d', 'json', '--ledger', '-o', stage.output, ...pickArgs, entry.ref])
        } catch (error) {
          const failure = await readFailure(runPf, error)
          const probe = failure.probeEntryChoices
          if (!choiceRef || !probe) return failure
          if (probe !== true && !await entryRoutesMissingTarget(entry.pathname, sourceRoot, probe, canReadReplacement).catch(() => false)) return failure
          const events: BundleProcessEvent[] = []
          const capture = (output: BundleProcessEvent): void => { events.push(output) }
          try {
            await runPf(['-d', 'json', '-c', choiceRef], capture)
          } catch (probeError) {
            const choices = await readFailure(args => runPf(args, capture), probeError).catch(() => null)
            if (choices?.status === 'choices') {
              events.forEach(report)
              return choices
            }
          }
          return failure
        }
        const generated = await bundleFolders(stage.output)
        if (generated.length !== 1) throw new Error('pf did not publish a single bundle folder.')
        const { bundle, variant, sources } = await readBundle(generated[0])
        const basename = path.basename(bundle.folder)
        const target = temporaryDirectory
          ? path.join(directory, basename)
          : await findBundle(await bundleFolders(directory), variant) ?? await newBundlePath(directory, basename, variant)
        if (temporaryDirectory) await ensurePrivateBundleDirectory(directory)
        else await mkdir(directory, { recursive: true })
        await replaceBundle(bundle.folder, target, sourceRoot, sources, temporaryDirectory ? undefined : variant)
        return { ...(await readBundle(target)).bundle, root: sourceRoot }
      } finally {
        await rm(stage.root, { recursive: true, force: true }).catch(() => {})
      }
    })
    publishing.set(id, operation)
    try {
      return await operation
    } finally {
      if (publishing.get(id) === operation) publishing.delete(id)
    }
  } catch (error) {
    return { status: 'failed', message: error instanceof Error ? error.message : String(error) }
  }
}
