import { useEffect, useRef, useState } from 'react'

import type { TemplateBase } from '@/types'
import { clearField, getInitialState, loadPersistedState, rebaseState, resetVariant, selectVariant, storageKey, updateField, withoutDataUrls } from './editor-state'

export function useEditorState (slug: string, definition: TemplateBase) {
  const hydratedRef = useRef(false)
  const definitionRef = useRef(definition)
  const [state, setState] = useState(() => {
    if (typeof window === 'undefined') return getInitialState(definition)

    try {
      return loadPersistedState(slug, definition, window.localStorage) ?? getInitialState(definition)
    } catch {
      return getInitialState(definition)
    }
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [resetVersion, setResetVersion] = useState(0)
  const renderedState = definitionRef.current === definition ? state : rebaseState(state, definition)

  useEffect(() => {
    hydratedRef.current = true
  }, [])

  useEffect(() => {
    if (definitionRef.current === definition) return
    definitionRef.current = definition
    setState((current) => rebaseState(current, definition))
    setErrors({})
    setResetVersion((current) => current + 1)
  }, [definition])

  useEffect(() => {
    if (hydratedRef.current) {
      try {
        window.localStorage.setItem(storageKey(slug), JSON.stringify(renderedState))
      } catch {
        // Uploaded images can fill the storage; keep the other edits and the images stay in memory.
        try {
          window.localStorage.setItem(storageKey(slug), JSON.stringify(withoutDataUrls(renderedState)))
        } catch {
          // Storage can be unavailable; editing should continue in memory.
        }
      }
    }
  }, [slug, renderedState])

  function changeVariant (variant: string) {
    setState((current) => selectVariant(current, variant))
    setErrors({})
  }

  function clearVariant () {
    setState(resetVariant)
    setResetVersion((current) => current + 1)
    setErrors({})
  }

  function changeField (key: string, value: string | number | boolean) {
    setState((current) => updateField(current, key, value))
    setErrors((current) => {
      if (!current[key]) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  function resetField (key: string) {
    setState((current) => clearField(current, key))
    setErrors((current) => {
      if (!current[key]) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  return { selectedVariant: renderedState.selectedVariant, userEdits: renderedState.dataByVariant[renderedState.selectedVariant] ?? {}, errors, setErrors, changeVariant, clearVariant, changeField, resetField, resetVersion }
}
