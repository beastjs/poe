import { courtyardLightUnit, normalizeCourtyardLightLevels, type CourtyardLight } from './courtyard-light'
import type { CourtyardFlooring } from './courtyard-flooring'
import { createCourtyardFloor } from './courtyard-floor'
import { COURTYARD_MS_HEIGHT, createCourtyardArchery } from './courtyard-archery'
import { createCourtyardTarget } from './courtyard-target'
import { createMovementSkin, type MovementSkin } from './movement-skin'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { disposePracticeEnemy, fitPracticeEnemy, loadPracticeModel } from './practice-enemy'
import { DEFAULT_BOW_RANGE, DEFAULT_WALK_SPEED, normalizeBowRange, normalizeWalkSpeed } from './movement-tuning'
import msUrl from './lib/models/ms.glb?url'

const MAP_RADIUS = 12
const EDGE_MARGIN = .42

export function createCharacterMovement(
  renderer: THREE.WebGLRenderer,
  onReady: () => void,
  launch: (now: number, origin: THREE.Vector3, target: THREE.Vector3) => boolean,
) {
  const group = new THREE.Group()
  group.visible = false
  const player = new THREE.Group()
  const position = player.position
  const destination = new THREE.Vector3()
  const displacement = new THREE.Vector3()

  const floor = createCourtyardFloor(MAP_RADIUS * 2, renderer.capabilities.getMaxAnisotropy(), () => {
    if (group.visible) onReady()
  })
  const wallGeo = new THREE.BoxGeometry(1, 1, 1)
  const stone = new THREE.MeshStandardMaterial({ color: '#51585a', roughness: .9 })
  const bronze = new THREE.MeshStandardMaterial({ color: '#ab8051', roughness: .5, metalness: .22 })
  for (const sign of [-1, 1]) {
    for (const xAxis of [false, true]) {
      const wall = new THREE.Mesh(wallGeo, stone)
      wall.position.set(xAxis ? sign * (MAP_RADIUS + .16) : 0, .24, xAxis ? 0 : sign * (MAP_RADIUS + .16))
      wall.scale.set(xAxis ? .32 : MAP_RADIUS * 2, .48, xAxis ? MAP_RADIUS * 2 : .32)
      group.add(wall)
    }
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(wallGeo, stone)
      pillar.position.set(sign * MAP_RADIUS, .7, side * MAP_RADIUS)
      pillar.scale.set(.82, 1.4, .82)
      const finial = new THREE.Mesh(wallGeo, bronze)
      finial.position.copy(pillar.position).setY(1.47)
      finial.scale.set(.68, .15, .68)
      group.add(pillar, finial)
    }
  }

  const pinGeo = new THREE.RingGeometry(.16, .235, 32)
  pinGeo.rotateX(-Math.PI / 2)
  const pinPaint = new THREE.MeshBasicMaterial({ color: '#bceee0', transparent: true, opacity: .84, depthWrite: false })
  const pin = new THREE.Mesh(pinGeo, pinPaint)
  pin.visible = false
  const fallbackGeo = new THREE.CapsuleGeometry(.24, .92, 5, 10)
  const fallbackPaint = new THREE.MeshStandardMaterial({ color: '#dce6e4', roughness: .62 })
  const fallback = new THREE.Mesh(fallbackGeo, fallbackPaint)
  fallback.position.y = .72
  player.add(fallback)
  const groundRing = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color: '#a3c5bd', transparent: true, opacity: .32, depthWrite: false }))
  groundRing.position.y = .021
  groundRing.scale.setScalar(1.4)
  player.add(groundRing)
  const fill = new THREE.HemisphereLight(0xdce6ff, 0x90908a, 2.0)
  const key = new THREE.DirectionalLight(0xffecd5, 2.0)
  key.position.set(-4, 7, 5)
  group.add(floor.mesh, pin, player, fill, key)

  let mixer: THREE.AnimationMixer | undefined
  let walk: THREE.AnimationAction | undefined
  let idle: THREE.AnimationAction | undefined
  let model: THREE.Group | undefined
  let studio: THREE.WebGLRenderTarget | undefined
  let moving = false
  let lastTick: number | undefined
  let strideWeight = 0
  let speed = DEFAULT_WALK_SPEED
  let loading = false
  let disposed = false
  const skin = createMovementSkin(() => { if (group.visible) onReady() })
  const target = createCourtyardTarget(() => { if (group.visible) onReady() })
  const archery = createCourtyardArchery(renderer, material => skin.addMaterial(material), () => {
    if (group.visible) onReady()
  }, launch)
  group.add(target.group, archery.group)
  let attacking = false
  let manualMove = false
  let leftFoot: THREE.Bone | undefined
  let rightFoot: THREE.Bone | undefined
  const steps = { left: new THREE.Vector3(), right: new THREE.Vector3(), weight: 0 }
  let bowRange = DEFAULT_BOW_RANGE
  const approach = new THREE.Vector3()
  const aim = new THREE.Vector3()

  async function load() {
    if (loading || model || disposed) return
    loading = true
    try {
      const { scene, animations } = await loadPracticeModel(msUrl)
      if (disposed) {
        disposePracticeEnemy(scene)
        return
      }
      model = fitPracticeEnemy(scene, COURTYARD_MS_HEIGHT)
      player.add(model)
      fallback.visible = false
      const room = new RoomEnvironment()
      const pmrem = new THREE.PMREMGenerator(renderer)
      try {
        studio = pmrem.fromScene(room, .04, .1, 30, { size: 128 })
        target.setEnvironment(studio.texture)
      } finally {
        room.dispose()
        pmrem.dispose()
      }
      scene.traverse(node => {
        if (node instanceof THREE.Bone) {
          const name = node.name.replace(/^mixamorig:?/, '').replace(/_\d+$/, '')
          if (name === 'LeftFoot') leftFoot = node
          if (name === 'RightFoot') rightFoot = node
        }
        if (node instanceof THREE.SkinnedMesh) node.frustumCulled = false
        if (!(node instanceof THREE.Mesh)) return
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (material instanceof THREE.MeshStandardMaterial) {
            material.envMap = studio?.texture ?? null
            material.envMapIntensity = 1.1
            material.needsUpdate = true
            skin.addMaterial(material)
          }
        }
      })
      const clip = animations.find(animation => animation.name === 'walking')
      if (clip) {
        mixer = new THREE.AnimationMixer(scene)
        walk = mixer.clipAction(clip).setEffectiveWeight(0).setEffectiveTimeScale(speed / DEFAULT_WALK_SPEED).play()
        const plant = new THREE.AnimationClip('Rest', .1, clip.tracks.map(track => track.clone().trim(0, 0)))
        idle = mixer.clipAction(plant).play()
        mixer.update(0)
      }
      if (group.visible) onReady()
    } catch {
      if (group.visible) onReady()
    } finally {
      loading = false
    }
  }

  function stop() {
    moving = false
    lastTick = undefined
    pin.visible = false
    strideWeight = 0
    walk?.reset().setEffectiveWeight(0).play()
    idle?.setEffectiveWeight(1)
    mixer?.update(0)
  }

  function walkTo(point: THREE.Vector3, now: number) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) return false
    destination.set(
      THREE.MathUtils.clamp(point.x, -MAP_RADIUS + EDGE_MARGIN, MAP_RADIUS - EDGE_MARGIN),
      0,
      THREE.MathUtils.clamp(point.z, -MAP_RADIUS + EDGE_MARGIN, MAP_RADIUS - EDGE_MARGIN),
    )
    target.stopShort(position, destination)
    if (position.distanceToSquared(destination) < .0025) {
      if (!moving) return false
      moving = false
      pin.visible = false
      return true
    }
    if (!moving) lastTick = now
    moving = true
    pin.position.copy(destination).setY(.032)
    pin.visible = true
    return true
  }

  function approachTarget(now: number) {
    const distance = position.distanceTo(target.group.position)
    if (distance > bowRange) {
      approach.copy(position).sub(target.group.position).setLength(bowRange - .045)
        .add(target.group.position)
      walkTo(approach, now)
    } else if (moving) {
      moving = false
      pin.visible = false
    }
  }

  return {
    group,
    position,
    targetModel: target.getModel,
    setEnabled(enabled: boolean) {
      group.visible = enabled
      if (enabled) {
        void floor.load()
        void load()
        void target.load()
      } else stop()
    },
    setFlooring(value: CourtyardFlooring) {
      floor.select(value)
      if (group.visible) void floor.load()
    },
    setTileBrightness: floor.setBrightness,
    setCourtyardLight(value: CourtyardLight) {
      const light = normalizeCourtyardLightLevels(value)
      key.position.set(...courtyardLightUnit(light)).multiplyScalar(9.5)
      key.intensity = 2 * light.intensity / 100
      fill.intensity = 2 * light.brightness / 100
      floor.setDirectionalLight(key.position, light.intensity / 100, light.size, light.glareSharpness)
    },
    setLanternRadius: floor.setLanternRadius,
    setLanternBrightness: floor.setLanternBrightness,
    setLanternColor: floor.setLanternColor,
    setSkin(value: MovementSkin) { skin.select(value) },
    setBowRange(value: number, now: number) {
      bowRange = normalizeBowRange(value)
      archery.setRange(bowRange)
      if (attacking && !manualMove) approachTarget(now)
    },
    setSpeed(value: number) {
      speed = normalizeWalkSpeed(value)
      walk?.setEffectiveTimeScale(speed / DEFAULT_WALK_SPEED)
    },
    hover(ray?: THREE.Ray, point: THREE.Vector3 | null = null) {
      const hovered = ray !== undefined && target.hitTest(ray, point)
      return { hovered, changed: target.setHovered(hovered) }
    },
    command(ray: THREE.Ray, point: THREE.Vector3 | null, now: number) {
      if (target.hitTest(ray, point)) {
        if (attacking && !manualMove) return true
        attacking = true
        manualMove = false
        archery.prepare()
        approachTarget(now)
        return true
      }
      if (!point) return false
      manualMove = true
      walkTo(point, now)
      return true
    },
    update(now: number) {
      if (!group.visible) return false
      const dt = Math.min(.05, Math.max(0, (now - (lastTick ?? now)) / 1000))
      lastTick = now
      if (moving) {
        displacement.subVectors(destination, position)
        const remaining = displacement.length()
        const targetAngle = Math.atan2(displacement.x, displacement.z)
        const turn = Math.atan2(Math.sin(targetAngle - player.rotation.y), Math.cos(targetAngle - player.rotation.y))
        player.rotation.y += THREE.MathUtils.clamp(turn, -dt * 15, dt * 15)
        const step = speed * dt
        if (remaining <= step) {
          position.copy(destination)
          moving = false
          pin.visible = false
        } else {
          position.addScaledVector(displacement, step / remaining)
        }
      }
      floor.setLanternPosition(position.x, position.z)
      strideWeight = THREE.MathUtils.clamp(strideWeight + (moving ? 1 : -1) * dt * 9, 0, 1)
      walk?.setEffectiveWeight(strideWeight)
      idle?.setEffectiveWeight(1 - strideWeight)
      mixer?.update(dt)
      if (!moving && strideWeight === 0) lastTick = undefined
      const inRange = attacking && Boolean(target.getModel()) && (manualMove || (!moving && strideWeight === 0)) &&
        position.distanceToSquared(target.group.position) <= bowRange ** 2
      if (inRange && strideWeight > 0 && leftFoot && rightFoot) {
        leftFoot.getWorldPosition(steps.left)
        rightFoot.getWorldPosition(steps.right)
        steps.weight = strideWeight
      } else steps.weight = 0
      const combat = archery.update(
        now, position, target.group.position, target.aimAt(aim), attacking, inRange,
        steps.weight > 0 ? steps : undefined,
      )
      player.visible = !combat.armed
      return moving || strideWeight > 0 || combat.active
    },
    reset() {
      attacking = false
      manualMove = false
      archery.clear()
      player.visible = true
      stop()
      position.set(0, 0, 0)
      player.rotation.y = 0
    },
    dispose() {
      disposed = true
      mixer?.stopAllAction()
      if (mixer) mixer.uncacheRoot(mixer.getRoot())
      skin.dispose()
      archery.dispose()
      target.dispose()
      if (model) disposePracticeEnemy(model)
      studio?.dispose()
      floor.dispose()
      for (const geo of [wallGeo, pinGeo, fallbackGeo]) geo.dispose()
      for (const paint of [stone, bronze, pinPaint, fallbackPaint, groundRing.material]) paint.dispose()
    },
  }
}
