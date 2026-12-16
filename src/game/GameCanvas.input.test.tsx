import { StrictMode } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GameCanvas from '@/game/GameCanvas'
import { KeyboardInputSource } from '@/game/input/KeyboardInputSource'

vi.mock('@babylonjs/core/Engines/engine', () => ({
  Engine: class {
    runRenderLoop() {}
    stopRenderLoop() {}
    dispose() {}
  },
}))

vi.mock('@/game/createGameScene', () => ({
  createGameScene: () => ({
    scene: { dispose() {} },
    playerRoots: new Map([['player-1', {}], ['player-2', {}]]),
    ballRoot: {},
  }),
}))

const technicalPresentation = vi.hoisted(() => ({ create: vi.fn(() => ({ apply() {}, dispose() {} })) }))
vi.mock('@/game/player/technicalPresentation', () => ({ createTechnicalPresentation: technicalPresentation.create }))

const space = { key: ' ', code: 'Space' }

describe('technical preview input ownership', () => {
  let keyboard: KeyboardInputSource
  let canvas: HTMLElement

  beforeEach(async () => {
    keyboard = new KeyboardInputSource()
    keyboard.start()
    render(<GameCanvas />)
    canvas = await screen.findByRole('img', { name: 'SkyKyuu 3D scene' })
    // The Babylon input system makes the canvas focusable in the running scene.
    canvas.tabIndex = 1
  })

  afterEach(() => {
    cleanup()
    keyboard.dispose()
  })

  it('returns focus to gameplay after a pointer click and captures the next Space', () => {
    const control = screen.getByRole('button', { name: 'Capsule' })
    control.focus()
    fireEvent.click(control, { detail: 1 })
    expect(canvas).toHaveFocus()
    expect(fireEvent.keyDown(canvas, space)).toBe(false)
    expect(keyboard.read().jumpHeld).toBe(true)
    fireEvent.keyUp(canvas, space)
    expect(keyboard.read().jumpHeld).toBe(false)
  })

  it('keeps the native Space pair uncancelled on the control without a gameplay press', () => {
    const control = screen.getByRole('button', { name: 'Technical neutral' })
    control.focus()
    expect(fireEvent.keyDown(control, space)).toBe(true)
    expect(keyboard.read().jumpHeld).toBe(false)
    expect(fireEvent.keyUp(control, space)).toBe(true)
    // JSDOM does not synthesize the native click from Space.
    fireEvent.click(control, { detail: 0 })
    expect(control).toHaveFocus()
    expect(control).toHaveAttribute('aria-pressed', 'true')
    expect(keyboard.read().jumpHeld).toBe(false)
  })

  it('lets a gameplay Space held through a focus change reach the window on release', () => {
    canvas.focus()
    fireEvent.keyDown(canvas, space)
    expect(keyboard.read().jumpHeld).toBe(true)
    const control = screen.getByRole('button', { name: 'Ready (diagnostic)' })
    control.focus()
    fireEvent.keyDown(control, { ...space, repeat: true })
    expect(fireEvent.keyUp(control, space)).toBe(false)
    expect(keyboard.read().jumpHeld).toBe(false)
    expect(control).toHaveFocus()
    expect(control).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('technical preview lifecycle in StrictMode', () => {
  it('invalidates pending requests and unregisters every technical blur listener', async () => {
    const activeBlurListeners = new Set<EventListenerOrEventListenerObject>()
    const realAdd = window.addEventListener.bind(window)
    const realRemove = window.removeEventListener.bind(window)
    const onAdd = vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'blur') activeBlurListeners.add(listener)
      realAdd(type, listener, options)
    })
    const onRemove = vi.spyOn(window, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'blur') activeBlurListeners.delete(listener)
      realRemove(type, listener, options)
    })
    try {
      const view = render(<StrictMode><GameCanvas /></StrictMode>)
      await screen.findByRole('button', { name: 'Capsule' })
      expect(onAdd.mock.calls.filter(([type]) => type === 'blur')).toHaveLength(activeBlurListeners.size * 2)
      // Shared input listeners are installed independently of the character preview.
      expect([...activeBlurListeners].filter((listener) =>
        typeof listener === 'function' && listener.name === 'releaseDiagnosticSpace',
      )).toHaveLength(1)
      fireEvent.click(screen.getByRole('button', { name: 'Ready (diagnostic)' }))
      view.unmount()
      await vi.dynamicImportSettled()
      expect(activeBlurListeners.size).toBe(0)
      expect(technicalPresentation.create).not.toHaveBeenCalled()
    } finally {
      cleanup()
      onAdd.mockRestore()
      onRemove.mockRestore()
    }
  })
})
