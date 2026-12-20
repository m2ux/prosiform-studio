import { computed, defineComponent, h, shallowRef, watchEffect, type VNode, type VNodeChild } from 'vue'
import prism, { loadLanguage } from '@muyajs/core/utils/prism/index'
import { renderSyntaxToken, type SyntaxToken } from '@/util/prismTokens'
import { configPreviewValues, type ConfigPreviewValue } from './configPreviewValues'

const languageForPath = (pathname: string): string | undefined => {
  const extension = /\.(json|ya?ml|toml)$/i.exec(pathname)?.[1].toLowerCase()
  return extension === 'yml' ? 'yaml' : extension
}

const renderCode = (
  source: string, tokens: SyntaxToken[], values: ConfigPreviewValue[],
  renderValue: (value: ConfigPreviewValue, children: VNodeChild[]) => VNode
): VNodeChild[] => {
  let index = 0
  let offset = 0
  let tokenStart = 0
  const renderTo = (end: number): VNodeChild[] => {
    const children: VNodeChild[] = []
    while (offset < end && index < tokens.length) {
      const token = tokens[index]
      const tokenEnd = tokenStart + token.length
      const next = Math.min(tokenEnd, end)
      const piece = offset === tokenStart && next === tokenEnd ? undefined : source.slice(offset, next)
      children.push(renderSyntaxToken(token, piece))
      offset = next
      if (offset === tokenEnd) {
        tokenStart = offset
        index += 1
      }
    }
    return children
  }
  const children: VNodeChild[] = []
  for (const value of values) {
    children.push(renderTo(value.start), renderValue(value, renderTo(value.end)))
  }
  children.push(renderTo(source.length))
  return children
}

export default defineComponent({
  props: {
    jsonValue: Boolean,
    pathname: { type: String, required: true },
    content: { type: String, required: true }
  },
  emits: ['value-hover', 'value-leave'],
  setup(props, { emit }) {
    const language = computed(() => props.jsonValue ? 'json' : languageForPath(props.pathname))
    const tokens = shallowRef<SyntaxToken[]>()
    const values = shallowRef<ConfigPreviewValue[]>([])

    watchEffect((onCleanup) => {
      const lang = language.value
      const content = props.content
      tokens.value = undefined
      values.value = []
      if (!lang) return

      let current = true
      onCleanup(() => { current = false })
      void loadLanguage(lang).then(() => {
        if (!current) return
        const grammar = prism.languages[lang]
        if (grammar) {
          tokens.value = prism.tokenize(content, grammar)
          values.value = configPreviewValues(lang, content, tokens.value)
        }
      }).catch(() => {
        // Plain text stays readable if a grammar fails to load.
      })
    })

    const renderValue = ({ value, kind }: ConfigPreviewValue, children: VNodeChild[]): VNode => h('span', {
      class: kind === 'link' ? 'link-preview-url' : 'link-preview-path',
      onMouseenter: (event: MouseEvent) => emit('value-hover', value, event.currentTarget, kind),
      onMouseleave: (event: MouseEvent) => emit('value-leave', event.currentTarget)
    }, children)

    return () => h('pre', [
      h(
        'code',
        { class: language.value ? `language-${language.value}` : undefined },
        renderCode(props.content, tokens.value ?? [props.content], values.value, renderValue)
      )
    ])
  }
})
