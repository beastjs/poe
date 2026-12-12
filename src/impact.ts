import * as THREE from 'three'
import { createSparks } from './sparks'

export interface ImpactScene {
  burst(): void
  dispose(): void
}

const FLASH_SECONDS = 0.24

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
  let frame: number | null = null

  function draw(now: number) {
    frame = null
    const seconds = Math.max(0, (now - startedAt) / 1_000)
    const progress = Math.min(1, seconds / FLASH_SECONDS)
    flash.visible = progress < 1
    if (flash.visible) {
      // Expand quickly while brightness falls off faster than a linear fade.
      flash.scale.setScalar(0.35 + 1.25 * (1 - (1 - progress) ** 3))
      flashMaterial.uniforms.intensity.value = (1 - progress) ** 2
    }
    const sparksAlive = sparks.update(seconds)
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
    burst() {
      if (frame !== null) cancelAnimationFrame(frame)
      startedAt = performance.now()
      sparks.reset()
      draw(startedAt)
    },
    dispose() {
      if (frame !== null) cancelAnimationFrame(frame)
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
