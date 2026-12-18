import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import {
  closeOnBackdropClick,
  openDialog,
  polyfillInvokerCommands,
  supportsInvokerCommands
} from './dialog'

// jsdom has no showModal()/close(); stub the bits these helpers rely on.
const showModal = vi.fn(function (this: HTMLDialogElement) {
  this.setAttribute('open', '')
})

beforeEach(() => {
  showModal.mockClear()
  HTMLDialogElement.prototype.showModal = showModal
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  })
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function setup() {
  document.body.innerHTML = `
    <button id="open" commandfor="d" command="show-modal">Open</button>
    <button id="other" commandfor="elsewhere" command="show-modal">Other</button>
    <dialog id="d"><button id="close" commandfor="d" command="close">x</button></dialog>
  `
  const dialog = document.getElementById('d') as HTMLDialogElement
  // A 100×100 panel at the top-left of the viewport.
  dialog.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 100, bottom: 100 }) as DOMRect
  return { dialog, controller: new AbortController() }
}

function mouse(type: string, target: Element, x: number, y: number) {
  // jsdom has no PointerEvent; the helpers only read target and coords.
  target.dispatchEvent(
    new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
  )
}

describe('openDialog', () => {
  it('opens a closed dialog modally', () => {
    const { dialog } = setup()
    openDialog(dialog)
    expect(showModal).toHaveBeenCalledOnce()
    expect(dialog.open).toBe(true)
  })

  it('is a no-op on an open dialog', () => {
    const { dialog } = setup()
    dialog.setAttribute('open', '')
    openDialog(dialog)
    expect(showModal).not.toHaveBeenCalled()
  })
})

describe('polyfillInvokerCommands', () => {
  it('jsdom lacks Invoker Commands, so the fallback is exercised', () => {
    expect(supportsInvokerCommands()).toBe(false)
  })

  it('opens and closes via commandfor buttons', () => {
    const { dialog, controller } = setup()
    polyfillInvokerCommands(dialog, controller.signal)

    document.getElementById('open')!.click()
    expect(dialog.open).toBe(true)

    document.getElementById('close')!.click()
    expect(dialog.open).toBe(false)
  })

  it('ignores buttons that target another element', () => {
    const { dialog, controller } = setup()
    polyfillInvokerCommands(dialog, controller.signal)
    document.getElementById('other')!.click()
    expect(dialog.open).toBe(false)
  })

  it('stops listening once aborted', () => {
    const { dialog, controller } = setup()
    polyfillInvokerCommands(dialog, controller.signal)
    controller.abort()
    document.getElementById('open')!.click()
    expect(dialog.open).toBe(false)
  })

  it('does nothing where the browser supports the commands', () => {
    const { dialog, controller } = setup()
    Object.defineProperty(HTMLButtonElement.prototype, 'command', {
      configurable: true,
      value: ''
    })
    try {
      polyfillInvokerCommands(dialog, controller.signal)
      document.getElementById('open')!.click()
      expect(dialog.open).toBe(false)
    } finally {
      delete (HTMLButtonElement.prototype as { command?: string }).command
    }
  })
})

describe('closeOnBackdropClick', () => {
  it('closes on a press that starts and ends on the backdrop', () => {
    const { dialog, controller } = setup()
    dialog.setAttribute('open', '')
    closeOnBackdropClick(dialog, controller.signal)

    mouse('pointerdown', dialog, 200, 50)
    mouse('click', dialog, 200, 50)
    expect(dialog.open).toBe(false)
  })

  it('stays open on a click inside the panel', () => {
    const { dialog, controller } = setup()
    dialog.setAttribute('open', '')
    closeOnBackdropClick(dialog, controller.signal)

    mouse('pointerdown', dialog, 50, 50)
    mouse('click', dialog, 50, 50)
    expect(dialog.open).toBe(true)
  })

  it('stays open when a drag starts inside the panel and ends outside', () => {
    const { dialog, controller } = setup()
    dialog.setAttribute('open', '')
    closeOnBackdropClick(dialog, controller.signal)

    mouse('pointerdown', dialog, 50, 50)
    mouse('click', dialog, 200, 50)
    expect(dialog.open).toBe(true)
  })

  it('ignores clicks on content inside the dialog', () => {
    const { dialog, controller } = setup()
    dialog.setAttribute('open', '')
    closeOnBackdropClick(dialog, controller.signal)

    const inner = document.getElementById('close')!
    mouse('pointerdown', inner, 200, 50)
    mouse('click', inner, 200, 50)
    expect(dialog.open).toBe(true)
  })
})
