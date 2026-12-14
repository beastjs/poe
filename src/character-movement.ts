import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { disposePracticeEnemy, fitPracticeEnemy, loadPracticeModel } from './practice-enemy'
import { DEFAULT_WALK_SPEED, normalizeWalkSpeed } from './movement-tuning'
import msUrl from './lib/models/ms.glb?url'

const MAP_RADIUS = 12
const EDGE_MARGIN = .42

export function createCharacterMovement(renderer: THREE.WebGLRenderer, onReady: () => void) {
  const group = new THREE.Group()
  group.visible = false
  const player = new THREE.Group()
  const position = player.position
  const destination = new THREE.Vector3()
  const displacement = new THREE.Vector3()

  const tile = new THREE.PlaneGeometry(.985, .985)
  tile.rotateX(-Math.PI / 2)
  const tilePaint = new THREE.MeshStandardMaterial({ roughness: .95 })
  const tiles = new THREE.InstancedMesh(tile, tilePaint, MAP_RADIUS ** 2 * 4)
  const transform = new THREE.Object3D()
  const tint = new THREE.Color()
  let i = 0
  for (let x = -MAP_RADIUS; x < MAP_RADIUS; x++) {
    for (let z = -MAP_RADIUS; z < MAP_RADIUS; z++) {
      transform.position.set(x + .5, 0, z + .5)
      transform.updateMatrix()
      tiles.setMatrixAt(i, transform.matrix)
      const mainPath = (x >= -1 && x < 1) || (z >= -1 && z < 1)
      const variation = ((x * 73 + z * 193) & 15) / 15
      tiles.setColorAt(i++, tint.set(mainPath ? '#495055' : '#293536').multiplyScalar(.87 + .25 * variation))
    }
  }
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
  group.add(tiles, pin, player, fill, key)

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

  async function load() {
    if (loading || model || disposed) return
    loading = true
    try {
      const { scene, animations } = await loadPracticeModel(msUrl)
      if (disposed) {
        disposePracticeEnemy(scene)
        return
      }
      model = fitPracticeEnemy(scene, 1.7)
      player.add(model)
      fallback.visible = false
      const room = new RoomEnvironment()
      const pmrem = new THREE.PMREMGenerator(renderer)
      try {
        studio = pmrem.fromScene(room, .04, .1, 30, { size: 128 })
      } finally {
        room.dispose()
        pmrem.dispose()
      }
      scene.traverse(node => {
        if (node instanceof THREE.SkinnedMesh) node.frustumCulled = false
        if (!(node instanceof THREE.Mesh)) return
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (material instanceof THREE.MeshStandardMaterial) {
            material.envMap = studio?.texture ?? null
            material.envMapIntensity = 1.1
            material.needsUpdate = true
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

  return {
    group,
    position,
    setEnabled(enabled: boolean) {
      group.visible = enabled
      if (enabled) void load()
      else stop()
    },
    setSpeed(value: number) {
      speed = normalizeWalkSpeed(value)
      walk?.setEffectiveTimeScale(speed / DEFAULT_WALK_SPEED)
    },
    moveTo(point: THREE.Vector3, now: number) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) return false
      destination.set(
        THREE.MathUtils.clamp(point.x, -MAP_RADIUS + EDGE_MARGIN, MAP_RADIUS - EDGE_MARGIN),
        0,
        THREE.MathUtils.clamp(point.z, -MAP_RADIUS + EDGE_MARGIN, MAP_RADIUS - EDGE_MARGIN),
      )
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
    },
    update(now: number) {
      if (!group.visible || (!moving && strideWeight <= 0)) return false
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
      strideWeight = THREE.MathUtils.clamp(strideWeight + (moving ? 1 : -1) * dt * 9, 0, 1)
      walk?.setEffectiveWeight(strideWeight)
      idle?.setEffectiveWeight(1 - strideWeight)
      mixer?.update(dt)
      if (!moving && strideWeight === 0) lastTick = undefined
      return moving || strideWeight > 0
    },
    reset() {
      stop()
      position.set(0, 0, 0)
      player.rotation.y = 0
    },
    dispose() {
      disposed = true
      mixer?.stopAllAction()
      if (mixer) mixer.uncacheRoot(mixer.getRoot())
      if (model) disposePracticeEnemy(model)
      studio?.dispose()
      tiles.dispose()
      for (const geo of [tile, wallGeo, pinGeo, fallbackGeo]) geo.dispose()
      for (const paint of [tilePaint, stone, bronze, pinPaint, fallbackPaint, groundRing.material]) paint.dispose()
    },
  }
}
