import { archerJumpFirePose, ARCHER_JUMP_SHOTS, ARCHER_JUMP_START } from './archer-jump-fire'
import { archerLandingPose, ARCHER_LANDING_START } from './archer-landing'
import { archerWalkRate, DEFAULT_ARCHER_STEP_DISTANCE, normalizeArcherStepDistance } from './movement-tuning'
import { isArcherFabricTrack } from './archer-fabric'
import { courtyardLightUnit, normalizeCourtyardLightLevels, type CourtyardLight } from './courtyard-light'
import { createArcherGaitBuilder } from './archer-walk'
import type { CourtyardFlooring } from './courtyard-flooring'
import { createCourtyardFloor } from './courtyard-floor'
import { COURTYARD_MS_HEIGHT, createCourtyardArchery } from './courtyard-archery'
import { createCourtyardTarget } from './courtyard-target'
import { createMovementSkin, type MovementSkin } from './movement-skin'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { disposePracticeEnemy, fitPracticeEnemy, loadPracticeModel } from './practice-enemy'
import { DEFAULT_BOW_RANGE, DEFAULT_WALK_SPEED, normalizeBowRange, normalizeWalkSpeed, type MovementCharacter } from './movement-tuning'
import msUrl from './lib/models/ms.glb?url'
import { createArcherSkin, type ArcherSkin } from './archer-skin'
import archerUrl from './lib/models/archer.glb?url'

const MAP_RADIUS = 12
const EDGE_MARGIN = .42
const MODEL_URLS: Record<MovementCharacter, string> = { ms: msUrl, archer: archerUrl }

type Avatar = {
  frame: THREE.Group
  mixer?: THREE.AnimationMixer
  walk?: THREE.AnimationAction
  landing?: THREE.AnimationAction
  buildGait?: ReturnType<typeof createArcherGaitBuilder>
  stepDistance?: number
  authoredIdle?: { actions: THREE.AnimationAction[]; duration: number; time: number; lastTick?: number }
  idle?: THREE.AnimationAction
  leftFoot?: THREE.Bone
  rightFoot?: THREE.Bone
}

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

  const avatars = new Map<MovementCharacter, Avatar>()
  const loading = new Set<MovementCharacter>()
  let selected: MovementCharacter = 'ms'
  let avatar: Avatar | undefined
  let studio: THREE.WebGLRenderTarget | undefined
  let moving = false
  let walkInPlace = false
  let landingStartedAt: number | undefined
  let archerPreview: 'landing' | 'jump-fire' = 'landing'
  let nextJumpShot: number = ARCHER_JUMP_SHOTS.length
  let jumpQueued = false
  let jumpBowReady = false
  const jumpReleaseLocal = ARCHER_JUMP_SHOTS.map(() => new THREE.Vector3())
  let jumpFacingStart = 0
  let jumpFacingEnd = 0
  const jumpOrigin = new THREE.Vector3()
  const jumpDirection = new THREE.Vector3()
  let landingLift = 0
  let landingDescentSpeed = 0
  let stepPreparation = 0
  let lastTick: number | undefined
  let strideWeight = 0
  let speed = DEFAULT_WALK_SPEED
  let archerStepDistance = DEFAULT_ARCHER_STEP_DISTANCE
  let gaitTimer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  const skin = createMovementSkin(() => { if (group.visible) onReady() })
  const archerSkin = createArcherSkin(() => { if (group.visible) onReady() })
  const target = createCourtyardTarget(() => { if (group.visible) onReady() })
  const archery = createCourtyardArchery(renderer, material => skin.addMaterial(material), () => {
    if (group.visible) onReady()
  }, launch)
  group.add(target.group, archery.group)
  let attacking = false
  let manualMove = false
  const steps = { left: new THREE.Vector3(), right: new THREE.Vector3(), weight: 0 }
  let bowRange = DEFAULT_BOW_RANGE
  const approach = new THREE.Vector3()
  const aim = new THREE.Vector3()

  function syncWalkSpeed() {
    const rate = avatar?.stepDistance === undefined ? speed / DEFAULT_WALK_SPEED : archerWalkRate(speed, avatar.stepDistance)
    avatar?.walk?.setEffectiveTimeScale(rate)
  }

  function showAvatar() {
    clearLanding()
    if (avatar?.authoredIdle) avatar.authoredIdle.lastTick = undefined
    avatar = avatars.get(selected)
    for (const existing of avatars.values()) existing.frame.visible = existing === avatar
    fallback.visible = !avatar
    syncWalkSpeed()
    if (group.visible) onReady()
  }

  async function load(character = selected) {
    if (loading.has(character) || avatars.has(character) || disposed) return
    loading.add(character)
    try {
      const { scene, animations } = await loadPracticeModel(MODEL_URLS[character])
      if (disposed) {
        disposePracticeEnemy(scene)
        return
      }
      if (!studio) {
        const room = new RoomEnvironment()
        const pmrem = new THREE.PMREMGenerator(renderer)
        try {
          studio = pmrem.fromScene(room, .04, .1, 30, { size: 128 })
          target.setEnvironment(studio.texture)
        } finally {
          room.dispose()
          pmrem.dispose()
        }
      }
      const next: Avatar = { frame: fitPracticeEnemy(scene, COURTYARD_MS_HEIGHT) }
      next.frame.visible = false
      player.add(next.frame)
      scene.traverse(node => {
        if (character === 'ms' && node instanceof THREE.Bone) {
          const name = node.name.replace(/^mixamorig:?/, '').replace(/_\d+$/, '')
          if (name === 'LeftFoot') next.leftFoot = node
          if (name === 'RightFoot') next.rightFoot = node
        }
        if (node instanceof THREE.SkinnedMesh) node.frustumCulled = false
        if (!(node instanceof THREE.Mesh)) return
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (material instanceof THREE.MeshStandardMaterial) {
            material.envMap = studio?.texture ?? null
            material.envMapIntensity = 1.1
            material.needsUpdate = true
            if (character === 'ms') skin.addMaterial(material)
            else archerSkin.addMaterial(material)
          }
        }
      })
      const walking = animations.find(animation => animation.name === 'walking')
      let standing = walking
        ? new THREE.AnimationClip('Rest', .1, walking.tracks.map(track => track.clone().trim(0, 0)))
        : animations.find(animation => /(?:^|_)idle$/i.test(animation.name))
      if (walking || standing || character === 'archer') {
        next.mixer = new THREE.AnimationMixer(scene)
        if (walking) next.walk = next.mixer.clipAction(walking).setEffectiveWeight(0).play()
        if (standing) next.idle = next.mixer.clipAction(standing).play()
        next.mixer.update(0)
        if (character === 'archer') {
          const entrance = animations.find(clip => clip.name.endsWith('_action') && clip.duration > ARCHER_LANDING_START)
          if (entrance) {
            next.landing = next.mixer.clipAction(entrance).setEffectiveWeight(0).play()
            next.landing.paused = true
          }
          next.buildGait = createArcherGaitBuilder(next.frame)
          next.stepDistance = archerStepDistance
          const gait = next.buildGait(archerStepDistance)
          if (gait && standing && next.idle) {
            const gaitTracks = new Set(gait.tracks.map(track => track.name))
            const legs = standing.tracks.filter(track => gaitTracks.has(track.name))
            const fabric = standing.tracks.filter(isArcherFabricTrack)
            const upper = standing.tracks.filter(track => !gaitTracks.has(track.name) && !isArcherFabricTrack(track))
            next.idle.stop()
            next.mixer.uncacheClip(standing)
            standing = new THREE.AnimationClip('Archer idle legs', standing.duration, legs)
            next.idle = next.mixer.clipAction(standing).play()
            const upperIdle = next.mixer.clipAction(new THREE.AnimationClip('Archer idle upper body', standing.duration, upper)).play()
            const actions = [next.idle, upperIdle]
            if (fabric.length) actions.push(next.mixer.clipAction(new THREE.AnimationClip('Archer hair and cape', standing.duration, fabric)).play())
            // Sample the original idle on one uninterrupted clock. The walk
            // uses a capped movement delta; the cloth should not slow with it.
            for (const action of actions) action.paused = true
            next.authoredIdle = { actions, duration: standing.duration, time: 0 }
            next.walk = next.mixer.clipAction(gait).setEffectiveWeight(0).play()
            next.mixer.update(0)
          }
        }
      }
      avatars.set(character, next)
      if (selected === character) showAvatar()
    } catch (error) {
      console.warn('Could not load the courtyard character.', error)
      if (selected === character && group.visible) onReady()
    } finally {
      loading.delete(character)
    }
  }

  function clearLanding() {
    jumpQueued = false
    if (landingStartedAt === undefined) return
    landingStartedAt = undefined
    nextJumpShot = ARCHER_JUMP_SHOTS.length
    avatar?.landing?.setEffectiveWeight(0)
    if (avatar) avatar.frame.position.y = 0
    for (const action of avatar?.authoredIdle?.actions ?? []) action.setEffectiveWeight(1)
    avatar?.idle?.setEffectiveWeight(1)
    avatar?.mixer?.update(0)
  }

  function stop() {
    clearLanding()
    moving = false
    stepPreparation = 0
    if (avatar?.walk) avatar.walk.paused = false
    lastTick = undefined
    pin.visible = false
    strideWeight = 0
    avatar?.walk?.reset().setEffectiveWeight(0).play()
    if (avatar?.authoredIdle) avatar.authoredIdle.lastTick = undefined
    avatar?.idle?.setEffectiveWeight(1)
    avatar?.mixer?.update(0)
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
    if (!moving) {
      lastTick = now
      if (selected === 'archer' && avatar?.walk && strideWeight < .1) {
        stepPreparation = .10
        avatar.walk.time = 0
      }
    }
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

  function beginArcherPreview(start: number) {
    if (selected !== 'archer' || !group.visible || !avatar?.landing) return undefined
    stop()
    walkInPlace = false
    manualMove = false
    attacking = false
    archery.clear()
    target.setHovered(false)
    player.visible = true
    const movie = avatar.landing
    movie.time = start
    movie.setEffectiveWeight(1)
    for (const base of avatar.authoredIdle?.actions ?? []) base.setEffectiveWeight(0)
    avatar.idle?.setEffectiveWeight(0)
    avatar.mixer?.update(0)
    return { movie, avatar }
  }

  function startArcherJumpFire(now: number) {
    const current = beginArcherPreview(ARCHER_JUMP_START)
    if (!current) return false
    const { movie, avatar: archer } = current
    archerPreview = 'jump-fire'
    nextJumpShot = 0
    const bow = archer.frame.getObjectByName('Bone_Weapon_01_0124_0126')
    const drawHand = archer.frame.getObjectByName('Bip001_R_Hand_070_071')
    jumpFacingEnd = Math.atan2(target.group.position.x - position.x, target.group.position.z - position.z)
    jumpFacingStart = jumpFacingEnd
    jumpBowReady = bow !== undefined
    if (bow) {
      // Aim the authored release pose, not the stance the clip starts from.
      ARCHER_JUMP_SHOTS.forEach((time, index) => {
        movie.time = time
        archer.mixer?.update(0)
        const local = player.worldToLocal(bow.getWorldPosition(jumpReleaseLocal[index]!))
        if (index === 0 && drawHand) {
          const draw = player.worldToLocal(drawHand.getWorldPosition(jumpDirection))
          const direction = jumpOrigin.copy(local).sub(draw)
          if (direction.x * direction.x + direction.z * direction.z > 1e-5) jumpFacingStart -= Math.atan2(direction.x, direction.z)
        }
      })
      movie.time = ARCHER_JUMP_START
      archer.mixer?.update(0)
    }
    player.rotation.y = jumpFacingStart
    landingStartedAt = now
    return true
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
    setCharacter(character: MovementCharacter) {
      if (selected === character) return
      selected = character
      stepPreparation = 0
      archery.clear()
      if (selected === 'ms' && attacking) archery.prepare()
      player.visible = true
      showAvatar()
      if (group.visible) void load()
    },
    setArcherSkin(value: ArcherSkin) { archerSkin.select(value) },
    setSkin(value: MovementSkin) { skin.select(value) },
    setBowRange(value: number, now: number) {
      bowRange = normalizeBowRange(value)
      archery.setRange(bowRange)
      if (attacking && !manualMove) approachTarget(now)
    },
    playArcherJumpFire(now: number) {
      if (selected !== 'archer' || !group.visible || !avatar?.landing) return false
      if (!target.getModel()) {
        stop()
        walkInPlace = false
        manualMove = false
        attacking = false
        archery.clear()
        player.visible = true
        jumpQueued = true
        return true
      }
      return startArcherJumpFire(now)
    },
    playArcherLanding(now: number, heightFor: (modelTop: THREE.Vector3) => number) {
      const current = beginArcherPreview(ARCHER_LANDING_START)
      if (!current) return false
      const { movie: action, avatar } = current
      archerPreview = 'landing'
      avatar.frame.updateWorldMatrix(true, true)
      const bounds = new THREE.Box3().setFromObject(avatar.frame, true)
      const top = bounds.getCenter(new THREE.Vector3()).setY(bounds.max.y)
      landingLift = bounds.isEmpty() ? 0 : heightFor(top)
      landingDescentSpeed = 0
      const pelvis = avatar.frame.getObjectByName('Bip001_Pelvis_01_04')
      if (pelvis && landingLift > 0 && avatar.mixer) {
        const position = new THREE.Vector3()
        const startY = pelvis.getWorldPosition(position).y
        const sample = 1 / 24
        action.time = ARCHER_LANDING_START + sample
        avatar.mixer.update(0)
        landingDescentSpeed = Math.max(0, (startY - pelvis.getWorldPosition(position).y) / sample)
        action.time = ARCHER_LANDING_START
        avatar.mixer.update(0)
      }
      avatar.frame.position.y = landingLift
      landingStartedAt = now
      return true
    },
    setWalkInPlace(enabled: boolean) {
      if (walkInPlace === enabled) return
      walkInPlace = enabled
      if (!enabled) return
      clearLanding()
      moving = false
      stepPreparation = 0
      pin.visible = false
      manualMove = false
      attacking = false
      archery.clear()
      target.setHovered(false)
      player.visible = true
    },
    setArcherStepDistance(value: number) {
      const distance = normalizeArcherStepDistance(value)
      if (distance === archerStepDistance) return
      archerStepDistance = distance
      clearTimeout(gaitTimer)
      gaitTimer = setTimeout(() => {
        const archer = avatars.get('archer')
        if (disposed || !archer?.walk || !archer.mixer || !archer.buildGait || archer.stepDistance === distance) return
        const newClip = archer.buildGait(distance)
        if (!newClip) return
        const oldWalk = archer.walk
        const { time, paused } = oldWalk
        const weight = oldWalk.getEffectiveWeight()
        const oldClip = oldWalk.getClip()
        oldWalk.stop()
        archer.mixer.uncacheClip(oldClip)
        archer.stepDistance = distance
        archer.walk = archer.mixer.clipAction(newClip).setEffectiveWeight(weight)
          .setEffectiveTimeScale(archerWalkRate(speed, distance)).play()
        archer.walk.time = time
        archer.walk.paused = paused
        archer.mixer.update(0)
        if (selected === 'archer' && group.visible) onReady()
      }, 80)
    },
    setSpeed(value: number) {
      speed = normalizeWalkSpeed(value)
      syncWalkSpeed()
    },
    hover(ray?: THREE.Ray, point: THREE.Vector3 | null = null) {
      const hovered = !walkInPlace && landingStartedAt === undefined && ray !== undefined && target.hitTest(ray, point)
      return { hovered, changed: target.setHovered(hovered) }
    },
    command(ray: THREE.Ray, point: THREE.Vector3 | null, now: number) {
      if (walkInPlace || jumpQueued || landingStartedAt !== undefined) return false
      if (target.hitTest(ray, point)) {
        if (attacking && !manualMove) return true
        attacking = true
        manualMove = false
        if (selected === 'ms') archery.prepare()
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
      if (jumpQueued && target.getModel()) startArcherJumpFire(now)
      const dt = Math.min(.05, Math.max(0, (now - (lastTick ?? now)) / 1000))
      lastTick = now
      const preparing = moving && stepPreparation > 0
      if (preparing) stepPreparation = Math.max(0, stepPreparation - dt)
      if (moving) {
        displacement.subVectors(destination, position)
        const remaining = displacement.length()
        const targetAngle = Math.atan2(displacement.x, displacement.z)
        const turn = Math.atan2(Math.sin(targetAngle - player.rotation.y), Math.cos(targetAngle - player.rotation.y))
        player.rotation.y += THREE.MathUtils.clamp(turn, -dt * 15, dt * 15)
        const step = preparing ? 0 : speed * dt
        if (remaining <= step) {
          position.copy(destination)
          moving = false
          pin.visible = false
        } else {
          position.addScaledVector(displacement, step / remaining)
        }
      }
      floor.setLanternPosition(position.x, position.z)
      const previewing = walkInPlace && avatar?.walk !== undefined
      strideWeight = THREE.MathUtils.clamp(strideWeight + (moving || previewing ? 1 : -1) * dt * 9, 0, 1)
      const { walk, authoredIdle, idle, mixer, leftFoot, rightFoot } = avatar ?? {}
      if (walk) walk.paused = preparing
      walk?.setEffectiveWeight(strideWeight)
      let landingWeight = 0
      let releaseJumpShot = -1
      if (landingStartedAt !== undefined && avatar?.landing) {
        const action = avatar.landing
        const elapsed = (now - landingStartedAt) / 1000
        const duration = action.getClip().duration
        const pose = archerPreview === 'jump-fire'
          ? archerJumpFirePose(elapsed, duration)
          : archerLandingPose(elapsed, duration, landingLift, landingDescentSpeed)
        avatar.frame.position.y = pose.height
        action.time = pose.time
        action.setEffectiveWeight(pose.weight)
        landingWeight = pose.weight
        if (archerPreview === 'jump-fire') {
          const turn = Math.atan2(Math.sin(jumpFacingEnd - jumpFacingStart), Math.cos(jumpFacingEnd - jumpFacingStart))
          player.rotation.y = jumpFacingStart + turn * (1 - pose.weight)
          if (pose.time >= 5.35) nextJumpShot = ARCHER_JUMP_SHOTS.length
          else if (nextJumpShot < ARCHER_JUMP_SHOTS.length && pose.time >= ARCHER_JUMP_SHOTS[nextJumpShot]!) {
            releaseJumpShot = nextJumpShot++
          }
        }
        if (pose.finished) landingStartedAt = undefined
      }
      if (authoredIdle && authoredIdle.duration > 0) {
        const elapsed = Math.max(0, now - (authoredIdle.lastTick ?? now)) / 1000
        authoredIdle.lastTick = now
        authoredIdle.time = (authoredIdle.time + elapsed) % authoredIdle.duration
        for (const action of authoredIdle.actions) {
          action.time = authoredIdle.time
          if (action !== idle) action.setEffectiveWeight(1 - landingWeight)
        }
      }
      idle?.setEffectiveWeight((walk ? 1 - strideWeight : 1) * (1 - landingWeight))
      mixer?.update(dt)
      if (releaseJumpShot >= 0 && jumpBowReady && target.getModel()) {
        const targetPoint = target.aimAt(aim)
        player.localToWorld(jumpOrigin.copy(jumpReleaseLocal[releaseJumpShot]!))
        jumpDirection.subVectors(targetPoint, jumpOrigin).normalize()
        jumpOrigin.addScaledVector(jumpDirection, .09)
        launch(now, jumpOrigin, targetPoint)
      }
      const animatedIdle = selected === 'archer' && idle !== undefined
      if (!moving && strideWeight === 0 && !animatedIdle) lastTick = undefined
      const inRange = attacking && Boolean(target.getModel()) && (manualMove || (!moving && strideWeight === 0)) &&
        position.distanceToSquared(target.group.position) <= bowRange ** 2
      if (inRange && strideWeight > 0 && leftFoot && rightFoot) {
        leftFoot.getWorldPosition(steps.left)
        rightFoot.getWorldPosition(steps.right)
        steps.weight = strideWeight
      } else steps.weight = 0
      if (selected === 'archer' && inRange && !moving) {
        player.rotation.y = Math.atan2(target.group.position.x - position.x, target.group.position.z - position.z)
      }
      const combat = archery.update(
        now, position, target.group.position, target.aimAt(aim), attacking, inRange && (selected === 'ms' || avatar !== undefined),
        steps.weight > 0 ? steps : undefined, selected === 'archer' && avatar !== undefined,
      )
      player.visible = !combat.armed
      return moving || previewing || landingStartedAt !== undefined || strideWeight > 0 || combat.active || animatedIdle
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
      clearTimeout(gaitTimer)
      skin.dispose()
      archerSkin.dispose()
      archery.dispose()
      target.dispose()
      for (const { frame, mixer } of avatars.values()) {
        mixer?.stopAllAction()
        if (mixer) mixer.uncacheRoot(mixer.getRoot())
        disposePracticeEnemy(frame)
      }
      avatars.clear()
      studio?.dispose()
      floor.dispose()
      for (const geo of [wallGeo, pinGeo, fallbackGeo]) geo.dispose()
      for (const paint of [stone, bronze, pinPaint, fallbackPaint, groundRing.material]) paint.dispose()
    },
  }
}
