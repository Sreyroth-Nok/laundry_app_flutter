/** Join class names, skipping false/null/undefined: cx('a', active && 'b'). */
export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ')
}
