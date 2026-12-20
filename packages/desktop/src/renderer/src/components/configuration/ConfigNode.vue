<template>
  <template v-if="isCollection">
    <component
      :is="path.length ? 'details' : 'div'"
      v-if="children.length"
      :class="{
        'config-section': path.length,
        'config-group': groupsOnly,
        'config-list': node.kind === 'array' && !columns.length
      }"
      :open="path.length ? !view.collapsed.has(id) : undefined"
      @toggle="toggleSection"
    >
      <summary
        v-if="path.length"
        class="config-section-heading"
        :class="{ selected }"
        :data-config-selected="selected"
      >
        <span class="config-key">{{ label }}</span>
        <span class="config-count">{{ count }}</span>
      </summary>
      <div class="config-entries">
        <table
          v-if="columns.length"
          class="config-records"
          role="table"
        >
          <thead role="rowgroup">
            <tr role="row">
              <th
                scope="col"
                role="columnheader"
                class="config-record-number"
              >
                #
              </th>
              <th
                v-for="(column, index) in columns"
                :key="index"
                scope="col"
                role="columnheader"
                class="config-key"
              >
                {{ column || t('configModes.emptyKey') }}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            <tr
              v-for="(record, index) in records"
              :key="index"
              role="row"
            >
              <th
                scope="row"
                role="rowheader"
                class="config-record-number"
              >
                {{ index + 1 }}
              </th>
              <td
                v-for="cell in record"
                :key="cell.id"
                class="config-field"
                :class="{ selected: cell.id === view.selectedId }"
                :data-config-selected="cell.id === view.selectedId"
                role="cell"
              >
                <span
                  class="config-column-label config-key"
                  aria-hidden="true"
                >
                  {{ cell.label }}
                </span>
                <config-field
                  :id="cell.id"
                  :node="cell.node"
                  :label="cell.label"
                  :view="view"
                />
              </td>
            </tr>
          </tbody>
        </table>
        <template v-else>
          <config-node
            v-for="(child, index) in children"
            :key="index"
            :node="child"
            :path="[...path, index]"
            :view="view"
          />
        </template>
      </div>
    </component>
    <div
      v-else
      class="config-field config-row"
      :class="{ selected, 'config-list-item': indexed }"
      :data-config-selected="selected"
    >
      <span
        v-if="path.length"
        class="config-key"
      >{{ label }}</span>
      <span class="config-empty">{{ t(node.kind === 'object' ? 'configModes.emptyObject' : 'configModes.emptyList') }}</span>
    </div>
  </template>
  <div
    v-else
    class="config-field config-row"
    :class="{ selected, 'config-list-item': indexed }"
    :data-config-selected="selected"
  >
    <span class="config-key">{{ label }}</span>
    <config-field
      :id="id"
      :node="node"
      :label="label"
      :view="view"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ConfigNode as DataNode } from '@shared/configuration'
import ConfigField from './ConfigField.vue'
import { fieldId, type ConfigPath, type ConfigPresentation } from './presentation'

const props = defineProps<{
  node: DataNode
  path: ConfigPath
  view: ConfigPresentation
}>()

const { t } = useI18n()
const id = computed(() => fieldId(props.path))
const selected = computed(() => id.value === props.view.selectedId)
const children = computed(() => props.node.children ?? [])
const isCollection = computed(() => props.node.kind === 'object' || props.node.kind === 'array')
const groupsOnly = computed(() => props.node.kind === 'object' &&
  children.value.every(child => child.kind === 'object' || child.kind === 'array'))
const indexed = computed(() => props.path.length > 0 && props.node.key === undefined)
const label = computed(() => {
  const part = props.path.at(-1)
  if (part === undefined) return t('configModes.value')
  if (props.node.key === undefined) return String(part + 1)
  return props.node.key || t('configModes.emptyKey')
})
const count = computed(() => props.node.kind === 'array'
  ? t('configModes.itemCount', children.value.length)
  : t('configModes.fieldCount', children.value.length))

const columns = computed(() => {
  if (props.node.kind !== 'array' || children.value.length < 2) return []
  const keys = children.value[0].children?.map(field => field.key ?? '') ?? []
  const aligned = children.value.every(record =>
    record.kind === 'object' && record.children?.length === keys.length &&
    record.children.every((cell, index) =>
      cell.kind !== 'object' && cell.kind !== 'array' && cell.key === keys[index]))
  return aligned ? keys : []
})

const records = computed(() => children.value.map((record, row) => (record.children ?? []).map((node, col) => ({
  id: fieldId([...props.path, row, col]),
  node,
  label: node.key || t('configModes.emptyKey')
}))))

function toggleSection(event: Event): void {
  if ((event.currentTarget as HTMLDetailsElement).open) props.view.collapsed.delete(id.value)
  else props.view.collapsed.add(id.value)
}
</script>

<style scoped>
.config-section {
  margin-block: 12px;
  min-width: 0;
  border: 1px solid var(--config-border);
  border-radius: 10px;
  background: var(--config-surface);
}

.config-section.config-group {
  border-color: transparent;
  background: transparent;
}

.config-section-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 38px;
  padding: 8px 14px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 9px;
  list-style: none;
}

.config-section-heading:hover {
  background-color: var(--config-hover);
}

.config-section.config-group > .config-section-heading {
  padding-inline-start: 4px;
  font-size: 1.12em;
}

.config-section[open]:not(.config-group, .config-list) > .config-section-heading .config-count {
  display: none;
}

.config-section-heading::-webkit-details-marker {
  display: none;
}

.config-section-heading::before {
  content: '';
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  margin-inline-end: 2px;
  color: var(--config-muted);
  border-bottom: 1.5px solid currentColor;
  border-inline-end: 1.5px solid currentColor;
  transform: rotate(-45deg);
}

.config-section[open] > .config-section-heading::before {
  transform: rotate(45deg);
}

.config-section-heading:focus-visible {
  outline: 2px solid var(--themeColor);
  outline-offset: -2px;
}

.config-key {
  font-family: var(--codeFontFamily, monospace);
  overflow-wrap: anywhere;
  min-width: 0;
}

.config-count {
  margin-inline-start: auto;
  color: var(--config-muted);
  font-weight: 400;
  font-size: 0.78em;
  white-space: nowrap;
}

.config-section > .config-entries {
  padding: 0 12px 8px;
}

.config-section.config-group > .config-entries {
  padding: 0 0 0 12px;
}

.config-list {
  border-color: transparent;
  background: var(--config-inset);
  margin-block: 8px;
}

.config-entries > .config-section:first-child {
  margin-block-start: 4px;
}

.config-entries > .config-section:last-child {
  margin-block-end: 4px;
}

.config-row {
  display: grid;
  grid-template-columns: clamp(7rem, 24%, 14rem) minmax(0, 1fr);
  gap: 12px;
  padding: 8px 10px;
  align-items: baseline;
  border-radius: 6px;
}

.config-row > .config-key {
  color: var(--config-muted);
  font-size: 0.88em;
}

.config-row + .config-row {
  border-top: 1px solid var(--config-divider);
}

.config-row.config-list-item {
  grid-template-columns: 2rem minmax(0, 1fr);
  padding-block: 5px;
}

.config-list-item > .config-key {
  font-variant-numeric: tabular-nums;
  font-size: 0.78em;
}

.selected {
  background: var(--config-selected);
  box-shadow: inset 0 0 0 1px var(--themeColor);
}

.config-empty,
.config-record-number {
  color: var(--editorColor80);
}

.config-records {
  width: 100%;
  margin-block: 4px;
  border-spacing: 0;
  text-align: start;
  border: 1px solid var(--config-border);
  border-radius: 7px;
  overflow: hidden;
}

.config-records th,
.config-records td {
  text-align: start;
  vertical-align: top;
  padding: 8px;
  border-bottom: 1px solid var(--config-divider);
}

.config-records thead {
  background: var(--config-inset);
}

.config-records tbody tr:last-child > * {
  border-bottom: none;
}

.config-records .config-record-number {
  width: 2rem;
  padding-inline: 10px 4px;
  font-variant-numeric: tabular-nums;
}

.config-column-label {
  display: none;
}

@container (max-width: 42rem) {
  .config-records,
  .config-records tbody,
  .config-records tr,
  .config-records tbody th {
    display: block;
  }

  .config-records thead {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }

  .config-records tr {
    margin-block: 8px;
    border: 1px solid var(--config-border);
    border-radius: 7px;
  }

  .config-records tbody th {
    background: var(--config-inset);
  }

  .config-records td {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 8px;
    align-items: baseline;
  }

  .config-column-label {
    display: block;
  }
}

@container (max-width: 23rem) {
  .config-row:not(.config-list-item),
  .config-records td {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
}
</style>
