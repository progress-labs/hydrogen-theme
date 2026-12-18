/**
 * @file Helpers for native `<dialog>` drawers and modals.
 *
 * The browser does the heavy lifting: `showModal()` puts the dialog in the
 * top layer, makes the rest of the page inert (focus containment without a
 * JS trap), closes on Escape and restores focus to the opener on close.
 * Triggers use Invoker Commands (`commandfor` + `command="show-modal"` /
 * `"close"`), which work before any island hydrates. These helpers cover
 * the gaps: a click fallback for browsers without Invoker Commands, and
 * backdrop light-dismiss (`closedby="any"` is not yet in every engine).
 */

/** Whether the browser handles `commandfor`/`command` natively. */
export function supportsInvokerCommands(): boolean {
  return 'command' in window.HTMLButtonElement.prototype
}

/** Open a dialog modally; a no-op if it is already open. */
export function openDialog(dialog: HTMLDialogElement) {
  if (!dialog.open) dialog.showModal()
}

/**
 * Click fallback for Invoker Commands. Wires every
 * `button[commandfor="<dialog id>"]` in the document to the dialog. Does
 * nothing where the browser supports the commands itself.
 * @param dialog - Dialog the buttons target (must have an `id`)
 * @param signal - Removes the listener when aborted
 */
export function polyfillInvokerCommands(
  dialog: HTMLDialogElement,
  signal: AbortSignal
) {
  if (supportsInvokerCommands() || !dialog.id) return

  document.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest?.(
        'button[commandfor]'
      )
      if (!button || button.getAttribute('commandfor') !== dialog.id) return

      const command = button.getAttribute('command')
      if (command === 'show-modal') {
        event.preventDefault()
        openDialog(dialog)
      } else if (command === 'close' || command === 'request-close') {
        event.preventDefault()
        dialog.close()
      }
    },
    { signal }
  )
}

/**
 * Close the dialog when the shopper clicks its `::backdrop`. A click on the
 * backdrop is dispatched to the dialog itself, so the press must start and
 * end on the dialog element and land outside its box (a drag that begins
 * inside the panel and ends outside does not dismiss).
 * @param dialog - The modal dialog
 * @param signal - Removes the listeners when aborted
 */
export function closeOnBackdropClick(
  dialog: HTMLDialogElement,
  signal: AbortSignal
) {
  let pressStartedOnBackdrop = false

  const isBackdropHit = (event: MouseEvent) => {
    if (event.target !== dialog) return false
    const rect = dialog.getBoundingClientRect()
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
  }

  dialog.addEventListener(
    'pointerdown',
    (event) => {
      pressStartedOnBackdrop = isBackdropHit(event)
    },
    { signal }
  )
  dialog.addEventListener(
    'click',
    (event) => {
      if (pressStartedOnBackdrop && isBackdropHit(event)) dialog.close()
      pressStartedOnBackdrop = false
    },
    { signal }
  )
}
