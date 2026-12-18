/**
 * @file Accessibility helpers for disclosure widgets.
 *
 * Modal focus management lives in the platform now: drawers and modals are
 * native `<dialog>` elements (see `lib/dialog.ts`).
 */

/**
 * Keyup handler that closes the nearest open `<details>` on Escape.
 * Updates `aria-expanded` and returns focus to the `<summary>`.
 * @param event
 */
export function onKeyUpEscape(event: KeyboardEvent) {
  if (event.code.toUpperCase() !== 'ESCAPE') return

  const target = event.target as HTMLElement
  const openDetailsElement = target.closest('details[open]')
  if (!openDetailsElement) return

  const summaryElement = openDetailsElement.querySelector('summary')
  openDetailsElement.removeAttribute('open')
  summaryElement?.setAttribute('aria-expanded', 'false')
  summaryElement?.focus()
}

/**
 * Enhance `<summary>` elements with ARIA disclosure semantics.
 * Sets `role="button"`, syncs `aria-expanded`, adds `aria-controls` when
 * the sibling content has an `id`, and registers Escape-to-close.
 * @param summaries - `<summary>` elements to enhance
 */
export function initDisclosureWidgets(summaries: NodeListOf<HTMLElement>) {
  summaries.forEach((summary) => {
    summary.setAttribute('role', 'button')
    summary.setAttribute(
      'aria-expanded',
      String(
        summary.parentNode instanceof Element &&
          summary.parentNode.hasAttribute('open')
      )
    )

    const nextSibling = summary.nextElementSibling
    if (nextSibling?.getAttribute('id')) {
      summary.setAttribute('aria-controls', nextSibling.id)
    }

    summary.addEventListener('click', (event) => {
      const currentTarget = event.currentTarget as HTMLElement
      currentTarget.setAttribute(
        'aria-expanded',
        String(!currentTarget.closest('details')?.hasAttribute('open'))
      )
    })

    summary.parentElement?.addEventListener('keyup', (event) =>
      onKeyUpEscape(event as KeyboardEvent)
    )
  })
}
