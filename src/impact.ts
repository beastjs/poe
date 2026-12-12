import * as THREE from 'three'
import { createSparks, DEFAULT_SPARK_TUNING, type SparkTuning } from './sparks'

export interface ImpactTuning extends SparkTuning {
  readonly flashSeconds: number
  readonly flashIntensity: number
  readonly flashStartSize: number
  readonly flashExpansion: number
  readonly flashFadePower: number
}

export const DEFAULT_IMPACT_TUNING: ImpactTuning = {
  ...DEFAULT_SPARK_TUNING,
  flashSeconds: 0.24,
  flashIntensity: 1,
  flashStartSize: 0.35,
  flashExpansion: 1.25,
  flashFadePower: 2,
}

export interface ImpactScene {
  burst(tuning?: ImpactTuning): void
  setPaused(paused: boolean): void
  dispose(): void
}

export function createImpactScene(canvas: HTMLCanvasElement): ImpactScene | null {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })
  if (!gl) return null

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl })
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0c1019)

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60)
  camera.position.set(4, 3.4, 6)
  camera.lookAt(0, 0.45, 0)

  const floorGeometry = new THREE.PlaneGeometry(200, 200)
  const floorMaterial = new THREE.MeshBasicMaterial({ color: 0x101623 })
  const floor = new THREE.Mesh(floorGeometry, floorMaterial)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.012
  const grid = new THREE.GridHelper(16, 32, 0x34415a, 0x202b3e)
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
  scene.add(flash, sparks.points)

  let startedAt = 0
  let flashTuning = DEFAULT_IMPACT_TUNING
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
    const now = wallTime - timeOffset
    lastFrameTime = now
    const seconds = Math.max(0, (now - startedAt) / 1_000)
    const progress = Math.min(1, seconds / flashTuning.flashSeconds)
    flash.visible = progress < 1 && flashTuning.flashIntensity > 0
    if (flash.visible) {
      // Expand quickly while brightness falls off faster than a linear fade.
      flash.scale.setScalar(flashTuning.flashStartSize + flashTuning.flashExpansion * (1 - (1 - progress) ** 3))
      flashMaterial.uniforms.intensity.value = flashTuning.flashIntensity * (1 - progress) ** flashTuning.flashFadePower
    }
    const sparksAlive = sparks.update(now)
    if (flash.visible || sparksAlive) frame = requestAnimationFrame(draw)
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

  return {
    burst(tuning = DEFAULT_IMPACT_TUNING) {
      if (pausedTime !== null) return
      cancelFrame()
      const wallTime = performance.now()
      startedAt = wallTime - timeOffset
      flashTuning = tuning
      sparks.update(startedAt)
      sparks.spawn(startedAt, tuning)
      draw(wallTime)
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
        if (flash.visible || sparks.points.visible) draw(wallTime)
      }
    },
    dispose() {
      cancelFrame()
      observer.disconnect()
      sparks.dispose()
      flashGeometry.dispose()
      flashMaterial.dispose()
      floorGeometry.dispose()
      floorMaterial.dispose()
      grid.dispose()
      renderer.dispose()
    },
  }
}
