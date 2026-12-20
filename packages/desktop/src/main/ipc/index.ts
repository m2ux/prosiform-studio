import { registerBootInfo } from './bootInfo'
import { registerFsHandlers, type FileOperations } from './fs'
import { registerPathHandlers } from './paths'
import { registerRipgrepHandlers } from './ripgrep'
import { registerUploaderHandlers } from './uploader'
import { registerFontsHandlers } from './fonts'
import { registerShellHandlers } from './shell'
import { registerWindowHandlers } from './window'
import { registerCmdHandlers } from './cmd'
import { registerI18nHandlers } from './i18n'
import { registerDialogHandlers } from './dialog'
import { registerDiagramHandlers } from './diagram'
import { registerLinkHtmlHandler } from './linkHtml'
import { registerLinkPreviewHandlers, type ConfigurationDraft } from './linkPreview'
import { registerImageClipboardHandlers } from './clipboardImage'

export const registerSandboxIpcHandlers = (
  fileOperations: FileOperations, readPreviewWhitelist: () => readonly string[], useGitHubCli: () => boolean,
  configurationDraft: ConfigurationDraft
): void => {
  registerBootInfo()
  registerFsHandlers(fileOperations)
  registerPathHandlers()
  registerRipgrepHandlers()
  registerUploaderHandlers()
  registerFontsHandlers()
  registerShellHandlers()
  registerWindowHandlers()
  registerCmdHandlers()
  registerI18nHandlers()
  registerDialogHandlers()
  registerDiagramHandlers()
  registerLinkHtmlHandler(readPreviewWhitelist, useGitHubCli)
  registerLinkPreviewHandlers(configurationDraft)
  registerImageClipboardHandlers()
}
