// @vitest-environment node
import { build } from 'vite'
import { expect, it, vi } from 'vitest'

it('excludes character preview code and styles from the production build', async () => {
  // Run Vite under the same build-time Node environment as npm run build.
  vi.stubEnv('NODE_ENV', 'production')
  const bundles = await build({ build: { write: false }, logLevel: 'silent' }).finally(() => {
    vi.unstubAllEnvs()
  })
  const outputs = [bundles].flat().flatMap((result) => 'output' in result ? result.output : [])
  const modules = outputs.flatMap((output) => output.type === 'chunk' ? Object.keys(output.modules) : [])
  const css = outputs.flatMap((output) =>
    output.type === 'asset' && output.fileName.endsWith('.css') ? String(output.source) : [],
  ).join('\n')
  const js = outputs.flatMap((output) => output.type === 'chunk' ? output.code : []).join('\n')

  expect(modules.some((id) => /[/\\]GameCanvas\.tsx$/.test(id))).toBe(true)
  expect(modules.filter((id) => /TechnicalCharacterPreview|technicalPresentation|createTechnicalPlayerRig|characterPose/.test(id))).toEqual([])
  expect(js).not.toMatch(/useState\)\(["'\x60]capsule["'\x60]\)/)
  expect(js).not.toContain('technicalPreviewRef')
  expect(css).not.toContain('.technical-character-preview')
  for (const name of [['bottom', '3'], ['text', 'slate', '300'], ['px', '2'], ['py', '1']]) {
    expect(css).not.toContain('.' + name.join('-') + '{')
  }
  expect(css).toContain('.touch-' + 'none{')
  expect(css).toContain('.overflow-' + 'hidden{')
}, 20_000)
