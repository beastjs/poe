import type { ArcherSkin } from './archer-skin'
import { archerLandingLift } from './archer-landing'
import type { CourtyardLight } from './courtyard-light'
import type { MovementCharacter } from './movement-tuning'
import type { CourtyardFlooring } from './courtyard-flooring'
import type { MovementSkin } from './movement-skin'
import { createCharacterMovement } from './character-movement'
import { DEFAULT_ARROW_TUNING, autoFireDelayMs, type ArrowTuning } from './arrow-tuning'
import { createRangedArrow } from './ranged-arrow'
import type { SlashContact } from './hit-splinters'
import { DEFAULT_SLASH_TUNING, type SlashTuning } from './slash-tuning'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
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

export type LabEffect = 'fire' | 'slash' | 'arrow' | 'movement'

export type StageCameraView = 'default' | 'overhead' | 'diablo'

export interface ImpactScene {
  setCameraView(view: StageCameraView): void
  resetMovement(): void
  setWalkSpeed(speed: number): void
  setArcherStepDistance(distance: number): void
  setWalkInPlace(enabled: boolean): void
  playArcherLanding(): boolean
  playArcherJumpFire(): boolean
  setBowRange(radius: number): void
  setCourtyardFlooring(flooring: CourtyardFlooring): void
  setTileBrightness(brightness: number): void
  setCourtyardLight(light: CourtyardLight): void
  setLanternRadius(radius: number): void
  setLanternBrightness(brightness: number): void
  setLanternColor(color: string): void
  setArcherSkin(skin: ArcherSkin): void
  setMovementSkin(skin: MovementSkin): void
  setMovementCharacter(character: MovementCharacter): void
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
  const defaultPosition = new THREE.Vector3(4, 3.4, 6)
  const defaultFocus = new THREE.Vector3(0, 0.45, 0)
  camera.position.copy(defaultPosition)
  camera.lookAt(defaultFocus)
  const overheadPosition = new THREE.Vector3(4.2, 8.3, 5.4)
  const diabloPosition = overheadPosition.clone().sub(defaultFocus).multiplyScalar(1.95).add(defaultFocus)
  const presetPositions: Record<StageCameraView, THREE.Vector3> = {
    default: defaultPosition, overhead: overheadPosition, diablo: diabloPosition,
  }
  const startingPose = () => ({ position: defaultPosition.clone(), focus: defaultFocus.clone() })
  const cameraPoses = { fire: startingPose(), slash: startingPose(), arrow: startingPose(),
    movement: { position: diabloPosition.clone(), focus: defaultFocus.clone() } }
  const orbit = new OrbitControls(camera)
  orbit.target.copy(defaultFocus)
  orbit.minDistance = 1.5
  orbit.maxDistance = 24
  orbit.maxPolarAngle = Math.PI * 0.48
  orbit.screenSpacePanning = false
  orbit.update()
  orbit.connect(canvas)
  orbit.cursorStyle = 'grab'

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
  const sword = createMagicSlash(camera, renderer, () => renderScene())
  const arrow = createRangedArrow(camera, renderer, () => {
    if (pausedTime !== null) renderScene()
    else {
      cancelFrame()
      draw(performance.now())
    }
  })
  const movement = createCharacterMovement(renderer, () => {
    if (effect === 'movement' && pausedTime === null && frame === null) draw(performance.now())
    else renderScene()
  }, arrow.launchCourtyard)
  scene.add(sword.group, arrow.group, movement.group)
  shockwave.maskGrid(grid)
  smoke.mesh.renderOrder = 1
  sparks.points.renderOrder = 2
  flash.renderOrder = 3
  scene.add(debris.mesh, shockwave.mesh, smoke.mesh, sparks.points, flash, smoke.glareMesh)

  let effect: LabEffect = 'fire'
  let hoverPoint: { x: number; y: number } | undefined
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

  function renderScene() {
    arrow.render(renderer, scene)
  }

  orbit.addEventListener('change', () => {
    if (effect === 'arrow' || effect === 'movement') arrow.cameraChanged(frame === null)
    if (effect === 'movement') refreshHover()
    if (effect === 'fire') {
      flash.quaternion.copy(camera.quaternion)
      if (frame === null && smokeEnabled) smoke.update(lastFrameTime)
    }
    if (frame === null) renderScene()
  })

  const followedPosition = new THREE.Vector3()
  const cameraStep = new THREE.Vector3()
  function followPlayer() {
    cameraStep.subVectors(movement.position, followedPosition)
    if (cameraStep.lengthSq() > 0) {
      camera.position.add(cameraStep)
      orbit.target.add(cameraStep)
      followedPosition.copy(movement.position)
    }
  }

  function draw(wallTime: number) {
    frame = null
    if (pausedTime !== null) return
    // A queued animation-frame timestamp can predate a synchronous click render.
    const now = Math.max(lastFrameTime, wallTime - timeOffset)
    lastFrameTime = now
    if (effect === 'movement') {
      arrow.setCourtyardTarget(movement.targetModel())
      const moving = movement.update(now)
      followPlayer()
      refreshHover()
      const projectilesAlive = arrow.update(now)
      if (moving || projectilesAlive) frame = requestAnimationFrame(draw)
      renderScene()
      return
    }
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
    renderScene()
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
    renderScene()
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

  let slashPress: { id: number; x: number; y: number } | undefined
  let suppressSlashClick = false
  function trackPress(event: PointerEvent) {
    if (effect !== 'slash') return
    if (!event.isPrimary || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      suppressSlashClick = true
      return
    }
    suppressSlashClick = event.button !== 0
    slashPress = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }
  function trackDrag(event: PointerEvent) {
    if (event.pointerId !== slashPress?.id) return
    if (Math.hypot(event.clientX - slashPress.x, event.clientY - slashPress.y) > 3) suppressSlashClick = true
  }
  function endPress(event: PointerEvent) {
    trackDrag(event)
    if (event.pointerId === slashPress?.id) slashPress = undefined
    if (event.type === 'pointercancel') suppressSlashClick = true
  }
  canvas.addEventListener('pointerdown', trackPress)
  canvas.addEventListener('pointermove', trackDrag)
  canvas.addEventListener('pointerup', endPress)
  canvas.addEventListener('pointercancel', endPress)

  function hitTarget(event: MouseEvent) {
    if (!sword.group.visible || pausedTime !== null || (event.detail > 0 && suppressSlashClick)) return
    camera.updateMatrixWorld()
    const rect = canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width * 2 - 1
    const y = 1 - (event.clientY - rect.top) / rect.height * 2
    const hit = sword.pick(x, y)
    if (hit) slashTarget(0, hit.contact)
  }
  canvas.addEventListener('click', hitTarget)

  let movePress: { id: number; x: number; y: number; dragged: boolean } | undefined
  const moveRay = new THREE.Raycaster()
  const moveNdc = new THREE.Vector2()
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const movePoint = new THREE.Vector3()
  function setMovementRay(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return false
    camera.updateMatrixWorld()
    moveNdc.set(2 * (clientX - rect.left) / rect.width - 1, 1 - 2 * (clientY - rect.top) / rect.height)
    moveRay.setFromCamera(moveNdc, camera)
    return true
  }
  function refreshHover() {
    if (!hoverPoint || !setMovementRay(hoverPoint.x, hoverPoint.y)) return false
    const { hovered, changed } = movement.hover(moveRay.ray, moveRay.ray.intersectPlane(ground, movePoint))
    canvas.style.cursor = hovered ? 'crosshair' : 'grab'
    return changed
  }
  function trackHover(event: PointerEvent) {
    if (effect !== 'movement' || event.pointerType === 'touch') return
    if (event.buttons !== 0) {
      clearHover()
      return
    }
    hoverPoint = { x: event.clientX, y: event.clientY }
    if (refreshHover() && frame === null) renderScene()
  }
  function clearHover() {
    if (effect !== 'movement' || !hoverPoint) return
    hoverPoint = undefined
    canvas.style.cursor = 'grab'
    if (movement.hover().changed && frame === null) renderScene()
  }
  function moveAt(clientX: number, clientY: number) {
    if (effect !== 'movement' || pausedTime !== null || !setMovementRay(clientX, clientY)) return
    const now = performance.now()
    if (movement.command(moveRay.ray, moveRay.ray.intersectPlane(ground, movePoint), now - timeOffset)) {
      // Render the new marker immediately. The next input replaces the destination, never queues.
      cancelFrame()
      draw(now)
    }
  }
  function moveOnMouseDown(event: MouseEvent) {
    if (effect !== 'movement' || (event.button !== 2 && !(event.button === 0 && event.ctrlKey))) return
    event.preventDefault()
    moveAt(event.clientX, event.clientY)
  }
  function startMovePress(event: PointerEvent) {
    if (effect !== 'movement' || event.pointerType !== 'touch') return
    if (!event.isPrimary) {
      if (movePress) movePress.dragged = true
      return
    }
    movePress = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false }
  }
  function trackMovePress(event: PointerEvent) {
    if (movePress?.id === event.pointerId &&
      Math.hypot(event.clientX - movePress.x, event.clientY - movePress.y) > 5) movePress.dragged = true
  }
  function endMovePress(event: PointerEvent) {
    if (movePress?.id !== event.pointerId) return
    trackMovePress(event)
    const dragged = movePress.dragged
    movePress = undefined
    if (!dragged && event.type === 'pointerup') moveAt(event.clientX, event.clientY)
  }
  canvas.addEventListener('pointermove', trackHover)
  canvas.addEventListener('pointerleave', clearHover)
  canvas.addEventListener('mousedown', moveOnMouseDown)
  canvas.addEventListener('pointerdown', startMovePress)
  canvas.addEventListener('pointermove', trackMovePress)
  canvas.addEventListener('pointerup', endMovePress)
  canvas.addEventListener('pointercancel', endMovePress)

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
    setCameraView(view) {
      camera.position.copy(presetPositions[view])
      orbit.target.copy(defaultFocus)
      if (effect === 'movement') {
        camera.position.add(movement.position)
        orbit.target.add(movement.position)
      }
      orbit.update()
    },
    resetMovement() {
      if (effect !== 'movement') return
      arrow.clear()
      movement.reset()
      movement.update(lastFrameTime)
      followPlayer()
      cancelFrame()
      renderScene()
    },
    setArcherSkin(skin) { movement.setArcherSkin(skin) },
    setMovementSkin(skin) { movement.setSkin(skin) },
    setMovementCharacter(character) { movement.setCharacter(character) },
    setBowRange(radius) {
      const now = performance.now()
      movement.setBowRange(radius, pausedTime ?? now - timeOffset)
      if (effect !== 'movement' || frame !== null) return
      if (pausedTime === null) draw(now)
      else renderScene()
    },
    setCourtyardFlooring(flooring) { movement.setFlooring(flooring) },
    setCourtyardLight(angles) {
      movement.setCourtyardLight(angles)
      if (effect === 'movement') renderScene()
    },
    setTileBrightness(brightness) {
      movement.setTileBrightness(brightness)
      if (effect === 'movement') renderScene()
    },
    setLanternRadius(radius) {
      movement.setLanternRadius(radius)
      if (effect === 'movement') renderScene()
    },
    setLanternBrightness(brightness) {
      movement.setLanternBrightness(brightness)
      if (effect === 'movement') renderScene()
    },
    setLanternColor(color) {
      movement.setLanternColor(color)
      if (effect === 'movement') renderScene()
    },
    playArcherJumpFire() {
      if (effect !== 'movement') return false
      const now = performance.now()
      if (!movement.playArcherJumpFire(pausedTime ?? now - timeOffset)) return false
      if (pausedTime === null && frame === null) draw(now)
      return true
    },
    playArcherLanding() {
      if (effect !== 'movement') return false
      const now = performance.now()
      if (!movement.playArcherLanding(pausedTime ?? now - timeOffset, top => archerLandingLift(top, camera))) return false
      if (pausedTime === null && frame === null) draw(now)
      return true
    },
    setWalkInPlace(enabled) {
      movement.setWalkInPlace(enabled)
      if (effect !== 'movement') return
      if (pausedTime !== null) renderScene()
      else if (frame === null) draw(performance.now())
    },
    setArcherStepDistance(distance) { movement.setArcherStepDistance(distance) },
    setWalkSpeed(speed) {
      movement.setSpeed(speed)
    },
    setArrowTuning(tuning) {
      arrowTuning = tuning
      arrow.setPositions(tuning)
      if (effect === 'arrow') renderScene()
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
      cameraPoses[effect].position.copy(camera.position)
      cameraPoses[effect].focus.copy(orbit.target)
      slashPress = undefined
      movePress = undefined
      clearHover()
      suppressSlashClick = false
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
      const walking = next === 'movement'
      arrow.setEnabled(next === 'arrow' || walking, walking)
      sword.setEnabled(next === 'slash')
      movement.setEnabled(walking)
      floor.visible = grid.visible = !walking
      // In movement mode, keep the orbit pivot on MS rather than panning it off her.
      orbit.enablePan = !walking
      followedPosition.copy(movement.position)
      camera.position.copy(cameraPoses[next].position)
      orbit.target.copy(cameraPoses[next].focus)
      orbit.update()
      if ((next === 'arrow' || walking) && pausedTime === null) draw(performance.now())
      else renderScene()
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
      if (clearMist || clearChips || clearBlood) renderScene()
    },
    setSmokeEnabled(enabled) {
      smokeEnabled = enabled
      if (!enabled) {
        smoke.clear()
        renderScene()
      }
    },
    setExplosionEnabled(enabled) {
      explosionEnabled = enabled
      if (!enabled) {
        shockwave.clear()
        debris.clear()
        smoke.clearHeavy()
        smoke.update(pausedTime ?? (performance.now() - timeOffset))
        renderScene()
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
      orbit.dispose()
      canvas.removeEventListener('pointerdown', trackPress)
      canvas.removeEventListener('pointermove', trackDrag)
      canvas.removeEventListener('pointerup', endPress)
      canvas.removeEventListener('pointercancel', endPress)
      canvas.removeEventListener('click', hitTarget)
      canvas.removeEventListener('pointermove', trackHover)
      canvas.removeEventListener('pointerleave', clearHover)
      canvas.removeEventListener('mousedown', moveOnMouseDown)
      canvas.removeEventListener('pointerdown', startMovePress)
      canvas.removeEventListener('pointermove', trackMovePress)
      canvas.removeEventListener('pointerup', endMovePress)
      canvas.removeEventListener('pointercancel', endMovePress)
      movement.dispose()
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
