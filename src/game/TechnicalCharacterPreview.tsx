import { useImperativeHandle, useRef, useState, type ComponentType, type Ref } from 'react'
import type { GameCanvasProps } from '@/game/GameCanvas'
import type { createGameScene } from '@/game/createGameScene'
import { INDOOR_PLAYER_SPAWNS } from '@/game/player/indoorPlayerSpawns'
import type { TechnicalPlayerView } from '@/game/player/technicalPresentation'

import './TechnicalCharacterPreview.css'

export interface TechnicalPreviewAttachment {
  attach: (
    canvas: HTMLCanvasElement,
    playerRoots: ReturnType<typeof createGameScene>['playerRoots'],
  ) => () => void
}

function TechnicalCharacterPreview({ ref }: { ref: Ref<TechnicalPreviewAttachment> }) {
  const [technicalView, setTechnicalView] = useState<TechnicalPlayerView>('capsule')
  const [showGuides, setShowGuides] = useState(false)
  const [technicalError, setTechnicalError] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const diagnosticSpaceButton = useRef<HTMLButtonElement | null>(null)
  const requestTechnicalView = useRef<((view: TechnicalPlayerView, guides: boolean) => void) | null>(null)

  useImperativeHandle(ref, () => ({
    attach(canvas, playerRoots) {
      canvasRef.current = canvas
      let generation = 0
      let presentation: ReturnType<typeof import('@/game/player/technicalPresentation').createTechnicalPresentation> | undefined
      const releaseDiagnosticSpace = () => {
        diagnosticSpaceButton.current = null
      }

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
            if (!root) throw new Error('Missing technical player root for ' + playerId)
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

      window.addEventListener('blur', releaseDiagnosticSpace)
      return () => {
        ++generation
        window.removeEventListener('blur', releaseDiagnosticSpace)
        releaseDiagnosticSpace()
        canvasRef.current = null
        requestTechnicalView.current = null
        presentation?.dispose()
      }
    },
  }), [])

  function selectTechnicalView(view: TechnicalPlayerView, guides = showGuides) {
    setTechnicalView(view)
    setShowGuides(guides)
    setTechnicalError(false)
    requestTechnicalView.current?.(view, guides)
  }

  return (
    <aside
      aria-label="Technical character preview"
      className="technical-character-preview"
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
      <div className="technical-character-preview-controls">
        {(['capsule', 'neutral', 'ready'] as const).map((view) => (
          <button
            key={view}
            type="button"
            aria-pressed={technicalView === view}
            onClick={() => selectTechnicalView(view)}
          >
            {view === 'ready' ? 'Ready (diagnostic)' : view === 'neutral' ? 'Technical neutral' : 'Capsule'}
          </button>
        ))}
        {technicalView !== 'capsule' && (
          <button
            type="button"
            aria-pressed={showGuides}
            onClick={() => selectTechnicalView(technicalView, !showGuides)}
          >
            Palm guides
          </button>
        )}
      </div>
      {technicalView !== 'capsule' && <p>Left: mint Â· Right: amber</p>}
      {technicalError && <p role="status">Technical preview unavailable.</p>}
    </aside>
  )
}

export default function DevelopmentPreview({ Canvas }: { Canvas: ComponentType<GameCanvasProps> }) {
  const technicalPreviewRef = useRef<TechnicalPreviewAttachment>(null)
  return (
    <>
      <Canvas technicalPreviewRef={technicalPreviewRef} />
      <TechnicalCharacterPreview ref={technicalPreviewRef} />
    </>
  )
}
