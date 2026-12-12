import { DEFAULT_ARROW_TUNING, autoFireDelayMs, type ArrowTuning } from './arrow-tuning'
import { createRangedArrow } from './ranged-arrow'
import type { SlashContact } from './hit-splinters'
import { DEFAULT_SLASH_TUNING, type SlashTuning } from './slash-tuning'
import * as THREE from 'three'
import { createMagicSlash } from './magic-slash'
import { createSparks, DEFAULT_SPARK_TUNING, type SparkTuning } from './sparks'
import { createSmoke, DEFAULT_SMOKE_TUNING, type SmokeTuning } from './smoke'
import { createDebris } from './debris'
import { createShockwave } from './shockwave'
import { DEFAULT_EXPLOSION_TUNING, type ExplosionTuning } from './explosion-tuning'

export interface ImpactTuning extends SparkTuning, SmokeTuning, ExplosionTuning {
  readonly flashSeconds: number
  readonly flashIntensity: number
  readonly flashStartSize: number
  readonly flashExpansion: number
  readonly flashFadePower: number
}

export const DEFAULT_IMPACT_TUNING: ImpactTuning = {
  ...DEFAULT_SPARK_TUNING,
  ...DEFAULT_SMOKE_TUNING,
  ...DEFAULT_EXPLOSION_TUNING,
  flashSeconds: 0.24,
  flashIntensity: 1,
  flashStartSize: 0.35,
  flashExpansion: 1.25,
  flashFadePower: 2,
}

export type LabEffect = 'fire' | 'slash' | 'arrow'

export interface ImpactScene {
  burst(tuning?: ImpactTuning): void
  setEffect(effect: LabEffect): void
  shootArrow(): void
  setArrowTuning(tuning: ArrowTuning): void
  setArrowAutoFire(enabled: boolean): void
  slashTarget(index: number): void
  setSlashTuning(tuning: SlashTuning): void
  setPaused(paused: boolean): void
  setSmokeEnabled(enabled: boolean): void
  setExplosionEnabled(enabled: boolean): void
  dispose(): void
}

export function createImpactScene(canvas: HTMLCanvasElement): ImpactScene | null {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })
  if (!gl) return null

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl })
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0e0e0e)

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60)
  camera.position.set(4, 3.4, 6)
  camera.lookAt(0, 0.45, 0)

  const floorGeometry = new THREE.PlaneGeometry(200, 200)
  const floorMaterial = new THREE.MeshBasicMaterial({ color: 0x0e0e0e })
  const floor = new THREE.Mesh(floorGeometry, floorMaterial)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.012
  const grid = new THREE.GridHelper(16, 32, 0x3d3d3d, 0x292929)
  scene.add(floor, grid)

  const flashMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { intensity: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float intensity;
      void main() {
        float r = length(vUv * 2.0 - 1.0);
        float falloff = 1.0 - smoothstep(0.0, 1.0, r);
        vec3 color = mix(vec3(1.0, 0.28, 0.03), vec3(1.0, 0.98, 0.82), falloff * falloff);
        gl_FragColor = vec4(color, intensity * falloff);
      }
    `,
  })
  const flashGeometry = new THREE.PlaneGeometry(2, 2)
  const flash = new THREE.Mesh(flashGeometry, flashMaterial)
  flash.position.y = 0.18
  flash.quaternion.copy(camera.quaternion)
  flash.visible = false
  const sparks = createSparks()
  const smoke = createSmoke(camera)
  const shockwave = createShockwave()
  const debris = createDebris()
  const sword = createMagicSlash(camera, renderer, () => renderer.render(scene, camera))
  const arrow = createRangedArrow(camera, () => {
    if (pausedTime !== null) renderer.render(scene, camera)
    else {
      cancelFrame()
      draw(performance.now())
    }
  })
  scene.add(sword.group, arrow.group)
  shockwave.maskGrid(grid)
  smoke.mesh.renderOrder = 1
  sparks.points.renderOrder = 2
  flash.renderOrder = 3
  scene.add(debris.mesh, shockwave.mesh, smoke.mesh, sparks.points, flash, smoke.glareMesh)

  let effect: LabEffect = 'fire'
  let arrowTuning = DEFAULT_ARROW_TUNING
  let arrowAutoFire = false
  let lastAutoShot = -Infinity
  let delayRoll = 0
  let slashTuning = DEFAULT_SLASH_TUNING
  let smokeEnabled = true
  let explosionEnabled = false
  let startedAt = Number.NEGATIVE_INFINITY
  let flashTuning = DEFAULT_IMPACT_TUNING
  let plainFlash = false
  let frame: number | null = null
  let timeOffset = 0
  let lastFrameTime = 0
  let pausedTime: number | null = null

  function cancelFrame() {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
  }

  function draw(wallTime: number) {
    frame = null
    if (pausedTime !== null) return
    // A queued animation-frame timestamp can predate a synchronous click render.
    const now = Math.max(lastFrameTime, wallTime - timeOffset)
    lastFrameTime = now
    const seconds = Math.max(0, (now - startedAt) / 1_000)
    const progress = Math.min(1, seconds / flashTuning.flashSeconds)
    flash.visible = plainFlash && progress < 1 && flashTuning.flashIntensity > 0
    if (flash.visible) {
      flash.scale.setScalar(flashTuning.flashStartSize + flashTuning.flashExpansion * (1 - (1 - progress) ** 3))
      flashMaterial.uniforms.intensity.value = flashTuning.flashIntensity * (1 - progress) ** flashTuning.flashFadePower
    }
    const sparksAlive = sparks.update(now)
    const smokeAlive = smokeEnabled && smoke.update(now)
    const waveAlive = explosionEnabled && shockwave.update(now)
    const debrisAlive = explosionEnabled && debris.update(now)
    const slashAlive = sword.update(now)
    if (arrowAutoFire && now - lastAutoShot >= autoFireDelayMs(arrowTuning, delayRoll)) {
      arrow.launch(now, arrowTuning)
      // Never queue missed shots if a tab or frame stalls.
      lastAutoShot = now
      delayRoll = Math.random() * 2 - 1
    }
    const arrowAlive = arrow.update(now)
    if (flash.visible || sparksAlive || smokeAlive || waveAlive || debrisAlive || slashAlive || arrowAlive || arrowAutoFire) frame = requestAnimationFrame(draw)
    renderer.render(scene, camera)
  }

  function resize() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width === 0 || height === 0) return
    const ratio = Math.min(window.devicePixelRatio, 2)
    renderer.setPixelRatio(ratio)
    sparks.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  }

  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  function slashTarget(index: number, contact?: SlashContact) {
    if (pausedTime !== null || !sword.group.visible || index < 0) return
    cancelFrame()
    const wallTime = performance.now()
    sword.fire(index, wallTime - timeOffset, slashTuning, contact)
    draw(wallTime)
  }

  function hitTarget(event: MouseEvent) {
    if (!sword.group.visible || pausedTime !== null) return
    const rect = canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width * 2 - 1
    const y = 1 - (event.clientY - rect.top) / rect.height * 2
    const hit = sword.pick(x, y)
    if (hit) slashTarget(0, hit.contact)
  }
  canvas.addEventListener('click', hitTarget)

  return {
    burst(tuning = DEFAULT_IMPACT_TUNING) {
      if (pausedTime !== null || effect !== 'fire') return
      cancelFrame()
      const wallTime = performance.now()
      startedAt = wallTime - timeOffset
      flashTuning = tuning
      plainFlash = !explosionEnabled
      sparks.update(startedAt)
      sparks.spawn(startedAt, tuning)
      if (smokeEnabled) smoke.burst(startedAt, tuning, explosionEnabled ? tuning : undefined, tuning.flashIntensity)
      if (explosionEnabled) {
        shockwave.update(startedAt)
        shockwave.spawn(startedAt, tuning)
        debris.update(startedAt)
        debris.spawn(startedAt, tuning)
      }
      draw(wallTime)
    },
    setArrowTuning(tuning) {
      arrowTuning = tuning
      arrow.setPositions(tuning)
      if (effect === 'arrow') renderer.render(scene, camera)
    },
    setArrowAutoFire(enabled) {
      if (!enabled) {
        arrowAutoFire = false
        return
      }
      if (effect !== 'arrow' || pausedTime !== null || arrowAutoFire) return
      arrowAutoFire = true
      lastAutoShot = -Infinity
      cancelFrame()
      draw(performance.now())
    },
    shootArrow() {
      if (pausedTime !== null || effect !== 'arrow') return
      cancelFrame()
      const wallTime = performance.now()
      arrow.launch(Math.max(lastFrameTime, wallTime - timeOffset), arrowTuning)
      draw(wallTime)
    },
    setEffect(next) {
      if (next === effect) return
      effect = next
      cancelFrame()
      plainFlash = false
      flash.visible = false
      sparks.clear()
      smoke.clear()
      shockwave.clear()
      debris.clear()
      arrowAutoFire = false
      arrow.clear()
      arrow.setEnabled(next === 'arrow')
      sword.setEnabled(next === 'slash')
      if (next === 'arrow' && pausedTime === null) draw(performance.now())
      else renderer.render(scene, camera)
    },
    slashTarget,
    setSlashTuning(tuning) {
      const clearMist = slashTuning.magicMist && !tuning.magicMist
      const clearBlood = slashTuning.blood && !tuning.blood
      const clearChips = slashTuning.metalChips && !tuning.metalChips
      if (clearMist) sword.clearMist()
      if (clearChips) sword.clearMetalChips()
      if (clearBlood) sword.clearBlood()
      slashTuning = tuning
      if (clearMist || clearChips || clearBlood) renderer.render(scene, camera)
    },
    setSmokeEnabled(enabled) {
      smokeEnabled = enabled
      if (!enabled) {
        smoke.clear()
        renderer.render(scene, camera)
      }
    },
    setExplosionEnabled(enabled) {
      explosionEnabled = enabled
      if (!enabled) {
        shockwave.clear()
        debris.clear()
        smoke.clearHeavy()
        smoke.update(pausedTime ?? (performance.now() - timeOffset))
        renderer.render(scene, camera)
      }
    },
    setPaused(paused) {
      if (paused) {
        if (pausedTime !== null) return
        pausedTime = frame === null ? performance.now() - timeOffset : lastFrameTime
        cancelFrame()
      } else {
        if (pausedTime === null) return
        // Resume from the last displayed frame, not from the wall clock.
        const wallTime = performance.now()
        timeOffset = wallTime - pausedTime
        pausedTime = null
        draw(wallTime)
      }
    },
    dispose() {
      cancelFrame()
      observer.disconnect()
      canvas.removeEventListener('click', hitTarget)
      sparks.dispose()
      smoke.dispose()
      shockwave.dispose()
      debris.dispose()
      sword.dispose()
      arrow.dispose()
      flashGeometry.dispose()
      flashMaterial.dispose()
      floorGeometry.dispose()
      floorMaterial.dispose()
      grid.dispose()
      renderer.dispose()
    },
  }
}
