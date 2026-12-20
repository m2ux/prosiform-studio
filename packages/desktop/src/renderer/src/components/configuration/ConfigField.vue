<template>
  <div
    class="config-field-value"
    :class="{ 'config-literal': literal }"
  >
    <template v-if="view.editable && view.active?.id === id && node.kind !== 'boolean'">
      <form
        class="config-inline-form"
        @submit.prevent="view.apply"
        @keydown="onEditKey"
      >
        <textarea
          v-if="node.kind === 'text'"
          ref="input"
          class="config-field-input"
          :aria-label="label"
          :aria-invalid="!!view.active.error"
          :rows="multiline ? 3 : 1"
          :value="view.active.input"
          @input="update"
        />
        <input
          v-else
          ref="input"
          class="config-field-input"
          type="text"
          :aria-label="label"
          :aria-invalid="!!view.active.error"
          :value="view.active.input"
          @input="update"
        >
        <button
          type="submit"
          :aria-label="t('configModes.applyValue')"
          :title="t('configModes.applyValue')"
        >
          ✓
        </button>
        <button
          type="button"
          :aria-label="t('dialog.cancel')"
          :title="t('dialog.cancel')"
          @click="view.cancel"
        >
          ×
        </button>
      </form>
    </template>
    <button
      v-else-if="canEdit && node.kind === 'boolean'"
      type="button"
      class="config-field-edit config-switch"
      role="switch"
      :aria-label="label"
      :aria-checked="value === 'true'"
      :data-field="id"
      @click="view.begin(id, value === 'true' ? 'false' : 'true')"
    >
      <span class="config-switch-track" />
      {{ displayValue }}
    </button>
    <button
      v-else-if="canEdit"
      type="button"
      class="config-field-edit"
      :aria-label="t('configModes.editValue', { key: label })"
      :data-field="id"
      @click="view.begin(id)"
    >
      {{ displayValue }}
    </button>
    <span
      v-else
      class="config-value"
      :class="{ 'boolean-value': node.kind === 'boolean' }"
    >
      {{ displayValue }}
    </span>
    <span
      v-if="node.kind !== 'null'"
      class="config-value-type"
      :class="{ 'config-type-hidden': !showType }"
    >{{ t(typeLabels[node.kind]) }}</span>
    <div
      v-if="view.active?.id === id && view.active.error"
      class="config-field-error"
      role="alert"
    >
      {{ view.active.error }}
    </div>
    <div
      v-else-if="view.editable && node.editorHint"
      class="config-field-hint"
    >
      {{ t('configModes.sourceOnly') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ConfigNode } from '@shared/configuration'
import type { ConfigPresentation } from './presentation'

const props = defineProps<{
  node: ConfigNode
  id: string
  label: string
  view: ConfigPresentation
}>()
const { t } = useI18n()
const input = shallowRef<HTMLInputElement | HTMLTextAreaElement>()
const value = computed(() => props.node.value ?? '')
const canEdit = computed(() => props.view.editable && props.node.editable === true)
const multiline = computed(() => (props.view.active?.input ?? value.value).includes('\n'))
const resemblesLiteral = computed(() => /^(?:[+-]?(?:\d|\.\d)|true$|false$|null$)/i.test(value.value.trim()))
const showType = computed(() => props.node.kind === 'number' || props.node.kind === 'date' ||
  (props.node.kind === 'text' && resemblesLiteral.value))
const literal = computed(() => props.node.kind === 'number' || props.node.kind === 'date' ||
  (props.node.kind === 'text' && (resemblesLiteral.value || /^(?:[\w-]+:\/\/|[.~]?\/|[a-z]:[\\/])/i.test(value.value))))
const typeLabels: Record<ConfigNode['kind'], string> = {
  text: 'configModes.textType',
  number: 'configModes.numberType',
  boolean: 'configModes.booleanType',
  date: 'configModes.dateType',
  null: 'configModes.nullValue',
  object: 'configModes.emptyObject',
  array: 'configModes.emptyList'
}
const displayValue = computed(() => {
  switch (props.node.kind) {
    case 'null': return t('configModes.nullValue')
    case 'text': return value.value || t('configModes.emptyText')
    case 'boolean': return value.value === 'true' ? t('configModes.trueValue') : t('configModes.falseValue')
    default: return value.value
  }
})

watch(input, el => el?.focus({ preventScroll: true }))

function update(event: Event): void {
  props.view.update(props.id, (event.target as HTMLInputElement | HTMLTextAreaElement).value)
}

function onEditKey(event: KeyboardEvent): void {
  if (event.isComposing) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    props.view.cancel()
  } else if (event.key === 'Enter' && event.target === input.value &&
    (event.ctrlKey || event.metaKey || (!multiline.value && !event.shiftKey))) {
    event.preventDefault()
    event.stopPropagation()
    props.view.apply()
  }
}
</script>

<style scoped>
.config-field-value {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: baseline;
  gap: 4px 8px;
  min-width: 0;
}

.config-value,
.config-field-edit {
  text-align: start;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  min-width: 0;
}

.config-value-type {
  align-self: start;
  padding: 1px 6px;
  background: var(--config-inset);
  color: var(--config-muted);
  border-radius: 4px;
  font-size: 0.75em;
}

.config-type-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

.config-literal :is(.config-value, .config-field-edit, .config-field-input) {
  font-family: var(--codeFontFamily, monospace);
  font-size: 0.93em;
  font-variant-numeric: tabular-nums;
}

.config-field-edit,
.config-inline-form button,
.config-field-input {
  font: inherit;
  color: inherit;
  padding: 3px 6px;
  border-radius: 4px;
  border: 1px solid var(--editorColor10);
  background: var(--editorBgColor);
}

.config-field-edit {
  justify-self: start;
  max-width: 100%;
  margin: -3px -6px;
  border-color: transparent;
  background: transparent;
  cursor: pointer;
}

.config-field-edit:focus-visible,
.config-field-edit:hover {
  border-color: var(--config-border);
}

.config-field-edit:hover,
.config-inline-form button:hover {
  background: var(--editorColor10);
}

.config-switch,
.boolean-value {
  display: inline-flex;
  gap: 8px;
  justify-self: start;
  align-items: center;
}

.boolean-value {
  border-radius: 12px;
  padding-inline: 8px;
  background: var(--config-inset);
  font-size: 0.9em;
}

.config-switch-track {
  display: inline-flex;
  align-items: center;
  width: 26px;
  height: 15px;
  border-radius: 12px;
  background: var(--editorColor30);
  box-sizing: border-box;
  padding-inline: 2px;
}

.config-switch-track::before {
  content: '';
  border-radius: 50%;
  background: var(--editorBgColor);
  width: 11px;
  height: 11px;
}

.config-switch[aria-checked='true'] .config-switch-track {
  justify-content: end;
  background: var(--themeColor);
}

.config-inline-form {
  margin: 0;
  min-width: 0;
  display: flex;
  align-items: start;
  gap: 3px;
}

.config-field-input {
  min-width: 0;
  width: 100%;
  flex: 1;
  box-sizing: border-box;
}

.config-field-input:focus,
button:focus-visible {
  outline: 2px solid var(--themeColor);
  outline-offset: 1px;
}

.config-field-error,
.config-field-hint {
  grid-column: 1 / -1;
  overflow-wrap: anywhere;
  font-size: 0.85em;
  color: var(--editorColor80);
}

.config-field-error {
  font-weight: 600;
}

@container (max-width: 23rem) {
  .config-field-value {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
