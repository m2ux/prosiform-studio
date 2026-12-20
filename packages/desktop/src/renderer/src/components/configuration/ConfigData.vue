<template>
  <div
    ref="container"
    class="config-data"
  >
    <div class="config-document">
      <div
        v-if="staleDraft"
        class="config-data-error"
        role="alert"
      >
        <p>{{ t('configModes.staleField') }}</p>
        <button
          ref="cancelStale"
          type="button"
          @click="cancel"
        >
          {{ t('dialog.cancel') }}
        </button>
      </div>
      <config-node
        v-if="parsed.root"
        :node="parsed.root"
        :path="[]"
        :view="view"
      />
      <div
        v-else
        class="config-data-error"
        role="alert"
      >
        <p>{{ parsed.error }}</p>
        <button
          type="button"
          @click="emit('open-source')"
        >
          {{ t('configModes.editSource') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { parseConfiguration, replaceConfigValue, type ConfigNode as DataNode } from '@shared/configuration'
import type { ConfigKey } from '@shared/types/files'
import ConfigNode from './ConfigNode.vue'
import { fieldId, type ConfigDraft, type ConfigPath, type ConfigPresentation } from './presentation'

const props = defineProps<{
  pathname: string
  content: string
  editable: boolean
  selection?: ConfigKey
  collapsed: Set<string>
  draft: ConfigDraft
  updateDraft: (active: ConfigDraft['active']) => void
}>()
const emit = defineEmits<{
  edit: [source: string]
  'open-source': []
}>()

const { t } = useI18n()
const container = shallowRef<HTMLDivElement>()
const cancelStale = shallowRef<HTMLButtonElement>()
const selectedId = ref<string>()
const staleDraft = computed(() => props.draft.active && props.draft.active.source !== props.content)
const parsed = computed<{ root: DataNode; error?: undefined } | { root?: undefined; error: string }>(() => {
  try {
    return { root: parseConfiguration(props.pathname, props.content) }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
})

// Positions distinguish keys with identical display text and stay fixed during value edits.
function visit(node: DataNode, path: ConfigPath, match: (node: DataNode, path: ConfigPath) => boolean): ConfigPath | undefined {
  if (match(node, path)) return path
  for (const [index, child] of (node.children ?? []).entries()) {
    const found = visit(child, [...path, index], match)
    if (found) return found
  }
}

function restoreFocus(id: string): void {
  void nextTick(() => {
    const buttons = container.value?.querySelectorAll<HTMLButtonElement>('button[data-field]')
    const button = Array.from(buttons ?? []).find(el => el.dataset.field === id)
    button?.focus({ preventScroll: true })
  })
}

function finishEdit(): boolean {
  const edit = props.draft.active
  if (!edit) return true
  if (!props.editable || props.content !== edit.source) {
    void nextTick(() => cancelStale.value?.focus())
    return false
  }
  try {
    const updated = edit.input === edit.node.value
      ? edit.source
      : replaceConfigValue(props.pathname, edit.source, edit.node, edit.input)
    props.updateDraft(null)
    if (updated !== props.content) emit('edit', updated)
    restoreFocus(edit.id)
    return true
  } catch (error) {
    return rejectEdit(edit, error instanceof Error ? error.message : String(error))
  }
}

function rejectEdit(edit: NonNullable<ConfigDraft['active']>, message: string): false {
  props.updateDraft({ ...edit, error: message })
  void nextTick(() => {
    container.value?.querySelector<HTMLElement>('.config-field-input')?.focus()
  })
  return false
}

function cancel(): void {
  const edit = props.draft.active
  props.updateDraft(null)
  if (edit) restoreFocus(edit.id)
}

async function begin(id: string, input?: string): Promise<void> {
  if (!props.editable || props.draft.active?.id === id || !finishEdit()) return
  // Applying another field may have changed the source ranges.
  await nextTick()
  const root = parsed.value.root
  if (!root || !props.editable || props.draft.active) return
  let selected: DataNode | undefined
  visit(root, [], (node, path) => {
    if (fieldId(path) !== id) return false
    selected = node
    return true
  })
  if (selected?.editable !== true) return
  props.updateDraft({ id, node: selected, input: input ?? selected.value ?? '', source: props.content, error: '' })
  if (input !== undefined) finishEdit()
}

function update(id: string, input: string): void {
  const edit = props.draft.active
  if (edit?.id !== id) return
  props.updateDraft({ ...edit, input, error: '' })
}

const view = computed<ConfigPresentation>(() => ({
  editable: props.editable,
  collapsed: props.collapsed,
  selectedId: selectedId.value,
  active: staleDraft.value ? null : props.draft.active,
  begin,
  update,
  apply: finishEdit,
  cancel
}))

watch([() => props.selection, parsed], async([selection, result], [previous]) => {
  const path = selection && result.root && visit(result.root, [], node =>
    node.keyStart === selection.start && node.keyEnd === selection.end)
  const id = path && fieldId(path)
  const reveal = previous !== selection || selectedId.value !== id
  selectedId.value = id
  if (!path || !reveal) return
  for (let index = 0; index <= path.length; index++) {
    props.collapsed.delete(fieldId(path.slice(0, index)))
  }
  await nextTick()
  container.value?.querySelector('[data-config-selected="true"]')
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}, { immediate: true })

defineExpose({ finishEdit })
</script>

<style scoped>
.config-data {
  --config-border: color-mix(in srgb, var(--editorColor) 14%, transparent);
  --config-divider: color-mix(in srgb, var(--editorColor) 8%, transparent);
  --config-surface: color-mix(in srgb, var(--editorColor) 3%, var(--editorBgColor));
  --config-inset: color-mix(in srgb, var(--editorColor) 5%, var(--editorBgColor));
  --config-hover: color-mix(in srgb, var(--editorColor) 8%, var(--editorBgColor));
  --config-muted: color-mix(in srgb, var(--editorColor) 78%, var(--editorBgColor));
  --config-selected: color-mix(in srgb, var(--themeColor) 13%, var(--editorBgColor));
  box-sizing: border-box;
  height: 100%;
  overflow: auto;
  container-type: inline-size;
  padding: clamp(12px, 3%, 32px);
  background: var(--editorBgColor);
  color: var(--editorColor);
  font-size: 14px;
  line-height: 1.5;
}

.config-document {
  max-width: 64rem;
  margin-inline: auto;
}

.config-data-error {
  margin-block-end: 12px;
  padding: 16px;
  border: 1px solid var(--editorColor30);
  border-inline-start: 3px solid var(--editorColor);
  border-radius: 6px;
  overflow-wrap: anywhere;
}

.config-data-error p {
  margin-block: 0 12px;
  white-space: pre-wrap;
}

.config-data-error button {
  padding: 6px 12px;
  font: inherit;
  color: inherit;
  background: var(--editorColor10);
  border: 1px solid var(--editorColor30);
  border-radius: 4px;
}
</style>
