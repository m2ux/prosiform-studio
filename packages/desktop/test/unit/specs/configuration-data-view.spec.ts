import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, ref, type App } from 'vue'
import { createI18n } from 'vue-i18n'
import type { ConfigKey } from '@shared/types/files'
import ConfigData from '@/components/configuration/ConfigData.vue'
import type { ConfigDraft } from '@/components/configuration/presentation'
import en from '../../../static/locales/en.json'

const source = '# policy\nreview:\n  cap: 7 # per run\n  code: "007"\nreviewers:\n  - {name: Ada, role: Owner}\n  - {name: Kai, role: Observer}\n'
let app: App | undefined

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.innerHTML = ''
})

function mount(editable: boolean) {
  const state = reactive({
    pathname: 'policy.yaml', content: source, editable, collapsed: new Set<string>(),
    selection: undefined as ConfigKey | undefined, draft: { active: null } as ConfigDraft
  })
  const root = document.createElement('div')
  document.body.append(root)
  const edit = vi.fn((text: string) => { state.content = text })
  const instance = ref(0)
  const updateDraft = (active: ConfigDraft['active']) => { state.draft.active = active }
  app = createApp({ render: () => h(ConfigData, { ...state, key: instance.value, updateDraft, onEdit: edit }) })
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.mount(root)
  return { root, state, edit, remount: () => { instance.value++ } }
}

it('renders ordered fields and repeated records without mutation controls in Preview', () => {
  const { root } = mount(false)
  expect(root.querySelector('button, input, textarea')).toBeNull()
  expect(root.querySelector('.config-section')?.textContent).toContain('007')
  expect(Array.from(root.querySelectorAll('thead th'), el => el.textContent?.trim())).toEqual(['#', 'name', 'role'])
  expect(Array.from(root.querySelectorAll('tbody tr'), el => el.textContent)).toEqual([
    expect.stringContaining('Ada'), expect.stringContaining('Kai')
  ])
})

it('expands a key’s section and scrolls to it on each activation', async() => {
  const scrolled = vi.fn()
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = scrolled
  try {
    const { root, state } = mount(false)
    const anchor = source.indexOf('cap')
    state.collapsed.add('[0]')
    await nextTick()
    expect(root.querySelector('details')?.open).toBe(false)
    state.selection = { start: anchor, end: anchor + 3 }
    await nextTick()
    await nextTick()
    expect(root.querySelector('details')?.open).toBe(true)
    expect(root.querySelector('[data-config-selected="true"]')?.textContent).toContain('cap')
    state.selection = { start: anchor, end: anchor + 3 }
    await nextTick()
    await nextTick()
    expect(scrolled).toHaveBeenCalledTimes(2)
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})

it('keeps invalid input in place and emits exactly one source edit for valid input', async() => {
  const { root, edit } = mount(true)
  root.querySelector<HTMLButtonElement>('button[aria-label="Edit cap"]')?.click()
  await nextTick()
  await nextTick()
  const input = root.querySelector<HTMLInputElement>('.config-field-input')
  if (!input) throw new Error('Expected an inline field')
  const submit = async(value: string) => {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }))
    await nextTick()
  }
  await submit('false')
  expect(edit).not.toHaveBeenCalled()
  expect(input.getAttribute('aria-invalid')).toBe('true')
  await submit('12')
  expect(edit).toHaveBeenCalledExactlyOnceWith(source.replace('cap: 7', 'cap: 12'))
  expect(root.querySelector('.config-field-input')).toBeNull()
})

it('retains a pending field when the pane remounts and lets the user cancel after a source change', async() => {
  const { root, state, remount, edit } = mount(true)
  root.querySelector<HTMLButtonElement>('button[aria-label="Edit cap"]')?.click()
  await nextTick()
  await nextTick()
  const input = root.querySelector<HTMLInputElement>('.config-field-input')
  if (!input) throw new Error('Expected an inline field')
  input.value = '12'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  remount()
  await nextTick()
  expect(root.querySelector<HTMLInputElement>('.config-field-input')?.value).toBe('12')

  state.content = 'review: ['
  await nextTick()
  expect(root.querySelector('.config-field-input')).toBeNull()
  expect(root.querySelector('[role="alert"]')?.textContent).toContain('source changed')
  const cancel = Array.from(root.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Cancel')
  cancel?.click()
  expect(state.draft.active).toBeNull()
  expect(edit).not.toHaveBeenCalled()
})
