import { Engine } from '@babylonjs/core/Engines/engine'
import { useEffect, useRef, useState } from 'react'
import {
  BallDebugOverlay,
  type BallDebugSnapshot,
} from '@/game/ball/BallDebugOverlay'
import type { BallGroundContactEvent } from '@/game/ball/ballGroundContact'
import type {
  ActionStepObservation,
  ExecutedPlayerAction,
  RejectedPlayerAction,
} from '@/game/ball/FixedStepVolleyballSimulator'
import type { PlayerBallContactEvent } from '@/game/contact/playerBallContact'
import type { PlayerBallContactResponseEvent } from '@/game/contact/playerBallContactResponse'
import type { PlayerForearmPassResponseEvent } from '@/game/contact/forearmPassContactResponse'
import type { PlayerSetResponseEvent } from '@/game/contact/setContactResponse'
import type { PlayerSpikeResponseEvent } from '@/game/contact/spikeContactResponse'
import type { PlayerTipResponseEvent } from '@/game/contact/tipContactResponse'
import { createGameScene } from '@/game/createGameScene'
import {
  InputDebugOverlay,
  type PlayerDebugSnapshot,
} from '@/game/input/InputDebugOverlay'
import { LOCAL_INPUT_CONFIG } from '@/game/input/inputConfig'
import { LocalInputManager } from '@/game/input/LocalInputManager'
import { createPreviewInputBindings } from '@/game/input/previewInputBindings'
import { INDOOR_PLAYER_SPAWNS } from '@/game/player/indoorPlayerSpawns'
import type { TechnicalPlayerView } from '@/game/player/technicalPresentation'
import { SceneFixedStepRunner } from '@/game/scene/SceneFixedStepRunner'

const PREVIEW_INPUT_BINDINGS = createPreviewInputBindings(
  INDOOR_PLAYER_SPAWNS,
)

function GameCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [debugSnapshots, setDebugSnapshots] = useState<readonly PlayerDebugSnapshot[]>(
    [],
  )
  const [ballDebugSnapshot, setBallDebugSnapshot] =
    useState<BallDebugSnapshot | null>(null)

  const [technicalView, setTechnicalView] = useState<TechnicalPlayerView>('capsule')
  const [showGuides, setShowGuides] = useState(false)
  const [technicalError, setTechnicalError] = useState(false)
  const diagnosticSpaceButton = useRef<HTMLButtonElement | null>(null)
  const requestTechnicalView = useRef<((view: TechnicalPlayerView, guides: boolean) => void) | null>(null)

  const selectTechnicalView = (view: TechnicalPlayerView, guides = showGuides) => {
    setTechnicalView(view)
    setShowGuides(guides)
    setTechnicalError(false)
    requestTechnicalView.current?.(view, guides)
  }

  useEffect(() => {
    const canvas = canvasRef.current

    if (!canvas) {
      return
    }

    const engine = new Engine(canvas, true)
    const { scene, playerRoots, ballRoot } = createGameScene(engine)
    let destroyTechnicalView: (() => void) | undefined
    if (import.meta.env.DEV) {
      let generation = 0
      let presentation: ReturnType<typeof import('@/game/player/technicalPresentation').createTechnicalPresentation> | undefined

      requestTechnicalView.current = (view, guides) => {
        const request = ++generation
        if (view === 'capsule') {
          presentation?.dispose()
          return
        }
        void import('@/game/player/technicalPresentation').then(({ createTechnicalPresentation }) => {
          if (request !== generation) return
          presentation ??= createTechnicalPresentation(INDOOR_PLAYER_SPAWNS.map(({ playerId, teamSide }) => {
            const root = playerRoots.get(playerId)
            if (!root) throw new Error(`Missing technical player root for ${playerId}`)
            return { root, team: teamSide }
          }))
          presentation.apply(view, guides)
        }).catch((error: unknown) => {
          if (request !== generation) return
          presentation?.dispose()
          setTechnicalView('capsule')
          setTechnicalError(true)
          console.error('Technical rig could not start. Restoring capsule view.', error)
        })
      }
      destroyTechnicalView = () => {
        ++generation
        requestTechnicalView.current = null
        presentation?.dispose()
      }
    }

    const inputManager = new LocalInputManager(PREVIEW_INPUT_BINDINGS)
    const runner = new SceneFixedStepRunner(INDOOR_PLAYER_SPAWNS)
    const gamepadPlayerIds = PREVIEW_INPUT_BINDINGS
      .filter(({ deviceKind }) => deviceKind === 'gamepad')
      .map(({ playerId }) => playerId)
    let acceptsInput = document.hasFocus()
    let resampleGamepads = false
    let lastActionStep: ActionStepObservation | null = null
    let lastDebugUpdate = -Infinity
    let lastLanding: BallGroundContactEvent | null = null
    let lastPlayerContact: PlayerBallContactEvent | null = null
    let lastContactResponse: PlayerBallContactResponseEvent | null = null
    let lastForearmPassResponse: PlayerForearmPassResponseEvent | null = null
    let lastSetResponse: PlayerSetResponseEvent | null = null
    let lastSpikeResponse: PlayerSpikeResponseEvent | null = null
    let lastSpikeRejection: Extract<RejectedPlayerAction, { actionType: 'SPIKE' }> | null = null
    let lastTipResponse: PlayerTipResponseEvent | null = null
    let lastTipRejection: Extract<RejectedPlayerAction, { actionType: 'TIP' }> | null = null
    const lastExecutedActions = new Map<string, ExecutedPlayerAction>()

    inputManager.start()
    const blurInput = () => {
      diagnosticSpaceButton.current = null
      acceptsInput = false
      runner.clearInput()
      lastActionStep = null
    }
    const focusInput = () => {
      // Sample held buttons before accepting edges again.
      inputManager.update()
      acceptsInput = true
    }
    const disconnectGamepad = () => {
      // Removing a device can change the logical slots of the remaining gamepads.
      runner.clearInput(gamepadPlayerIds)
      resampleGamepads = true
      lastActionStep = null
    }
    const renderScene = () => {
      const snapshots = inputManager.update()
      if (acceptsInput) {
        runner.queueInput(resampleGamepads ? snapshots.map((snapshot) => (
          snapshot.deviceKind === 'gamepad' ? {
            ...snapshot,
            jumpPressed: false,
            hitPressed: false,
            forearmPassPressed: false,
            setPressed: false,
            spikePressed: false,
            tipPressed: false,
          } : snapshot
        )) : snapshots)
      }
      resampleGamepads = false
      const frame = runner.advanceFrame(engine.getDeltaTime() / 1000)

      for (const tick of frame.ticks) {
        if (tick.rallyReset) {
          lastExecutedActions.clear()
          lastSetResponse = null
          lastSpikeResponse = null
          lastSpikeRejection = null
          lastTipResponse = null
          lastTipRejection = null
          lastDebugUpdate = -Infinity
        }

        lastActionStep = tick.actionStep
        for (const rejection of tick.actionStep.rejectedActions ?? []) {
          if (rejection.actionType === 'SPIKE') lastSpikeRejection = rejection
          else lastTipRejection = rejection
        }
        const { executedAction } = tick.actionStep
        if (import.meta.env.DEV && executedAction) {
          lastExecutedActions.set(executedAction.action.playerId, executedAction)
        }

        for (const event of tick.events) {
          if (event.type === 'GROUND_CONTACT') {
            lastLanding = event
          } else if (event.type === 'PLAYER_CONTACT') {
            lastPlayerContact = event
          } else if (event.type === 'PLAYER_CONTACT_RESPONSE') {
            lastContactResponse = event
          } else if (event.type === 'PLAYER_FOREARM_PASS_RESPONSE') {
            lastForearmPassResponse = event
          } else if (event.type === 'PLAYER_SET_RESPONSE') {
            lastSetResponse = event
          } else if (event.type === 'PLAYER_SPIKE_RESPONSE') {
            lastSpikeResponse = event
          } else if (event.type === 'PLAYER_TIP_RESPONSE') {
            lastTipResponse = event
          }
        }
      }

      for (const { playerId, position } of frame.playerPoses) {
        playerRoots.get(playerId)?.position.set(position.x, position.y, position.z)
      }

      const { ballState } = frame
      ballRoot.position.set(
        ballState.position.x,
        ballState.position.y,
        ballState.position.z,
      )
      scene.render()

      if (
        import.meta.env.DEV &&
        performance.now() - lastDebugUpdate >=
          LOCAL_INPUT_CONFIG.debugUpdateIntervalMs
      ) {
        setDebugSnapshots(
          snapshots.flatMap((snapshot) => {
            const pose = frame.playerPoses.find(({ playerId }) => playerId === snapshot.playerId)
            if (!pose) return []

            return [{
              ...snapshot,
              simulationStep: lastActionStep?.simulationStep ?? runner.rallyStep,
              selectedAction: lastActionStep?.selectedActions.find(({ playerId }) => playerId === snapshot.playerId) ?? null,
              lastExecutedAction: lastExecutedActions.get(snapshot.playerId) ?? null,
              position: { ...pose.position },
              grounded: pose.grounded,
              verticalVelocity: pose.verticalVelocity,
            }]
          }),
        )
        setBallDebugSnapshot({
          position: { ...ballState.position },
          velocity: { ...ballState.velocity },
          accumulatorSeconds: runner.accumulatorSeconds,
          totalSimulationSteps: runner.rallyStep,
          sceneTick: runner.sceneTick,
          executedSceneSteps: frame.ticks.length,
          lastLanding,
          lastPlayerContact,
          lastContactResponse,
          lastForearmPassResponse,
          lastSetResponse,
          lastSpikeResponse,
          lastSpikeRejection,
          lastTipResponse,
          lastTipRejection,
        })
        lastDebugUpdate = performance.now()
      }
    }
    const resizeEngine = () => {
      engine.resize()
    }

    engine.runRenderLoop(renderScene)
    window.addEventListener('resize', resizeEngine)
    window.addEventListener('blur', blurInput)
    window.addEventListener('focus', focusInput)
    window.addEventListener('gamepaddisconnected', disconnectGamepad)

    return () => {
      window.removeEventListener('resize', resizeEngine)
      window.removeEventListener('blur', blurInput)
      window.removeEventListener('focus', focusInput)
      window.removeEventListener('gamepaddisconnected', disconnectGamepad)
      engine.stopRenderLoop(renderScene)
      runner.clearInput()
      inputManager.dispose()
      destroyTechnicalView?.()
      scene.dispose()
      engine.dispose()
    }
  }, [])

  return (
    <>
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none outline-none"
        role="img"
        aria-label="SkyKyuu 3D scene"
      />
      <InputDebugOverlay snapshots={debugSnapshots} />
      <BallDebugOverlay snapshot={ballDebugSnapshot} />
      {import.meta.env.DEV && (
        <aside
          aria-label="Technical character preview"
          className="absolute bottom-3 right-3 z-10 rounded-lg border border-slate-600/70 bg-slate-950/90 p-3 font-mono text-xs text-slate-100"
          onClick={(event) => {
            if (event.detail > 0 && event.target instanceof HTMLButtonElement) {
              canvasRef.current?.focus({ preventScroll: true })
            }
          }}
          onKeyDown={(event) => {
            if (event.code !== 'Space' || !(event.target instanceof HTMLButtonElement)) return
            if (!event.repeat) diagnosticSpaceButton.current = event.target
            event.stopPropagation()
          }}
          onKeyUp={(event) => {
            // Keep native activation for a panel press. A gameplay press still needs its release.
            if (event.code !== 'Space' || diagnosticSpaceButton.current !== event.target) return
            diagnosticSpaceButton.current = null
            event.stopPropagation()
          }}
          onBlur={() => {
            diagnosticSpaceButton.current = null
          }}
        >
          <div className="flex gap-2">
            {(['capsule', 'neutral', 'ready'] as const).map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={technicalView === view}
                className="rounded px-2 py-1 hover:bg-slate-700 aria-pressed:bg-cyan-800"
                onClick={() => selectTechnicalView(view)}
              >
                {view === 'ready' ? 'Ready (diagnostic)' : view === 'neutral' ? 'Technical neutral' : 'Capsule'}
              </button>
            ))}
            {technicalView !== 'capsule' && (
              <button
                type="button"
                aria-pressed={showGuides}
                className="rounded px-2 py-1 hover:bg-slate-700 aria-pressed:bg-cyan-800"
                onClick={() => selectTechnicalView(technicalView, !showGuides)}
              >
                Palm guides
              </button>
            )}
          </div>
          {technicalView !== 'capsule' && <p className="mt-1 px-2 text-slate-300">Left: mint · Right: amber</p>}
          {technicalError && <p role="status" className="mt-1 px-2 text-amber-300">Technical preview unavailable.</p>}
        </aside>
      )}
    </>
  )
}

export default GameCanvas
