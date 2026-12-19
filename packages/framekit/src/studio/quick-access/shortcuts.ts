type ShortcutEvent = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>

/** Ctrl/Cmd+K opens the template switcher. */
export function isSwitcherShortcut (event: ShortcutEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k'
}

/**
 * Ctrl/Cmd+Alt+P pins or unpins a template. Ctrl+Shift+P is reserved by Firefox for private windows,
 * and macOS turns Option+P into "π", so the physical key is accepted as a fallback.
 */
export function isPinShortcut (event: ShortcutEvent): boolean {
  return (event.ctrlKey || event.metaKey) && event.altKey && !event.shiftKey && (event.key.toLowerCase() === 'p' || event.code === 'KeyP')
}
