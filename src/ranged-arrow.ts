import { createProjectileAirWave, AIR_WAVE_EXEMPT_LAYER } from './projectile-air-wave'
import * as THREE from 'three'
import { DEFAULT_ARROW_TUNING, type ArrowTuning, type ProjectileShape } from './arrow-tuning'
import { createHitSplinters, createSplinterPool } from './hit-splinters'
import { createBloodSplats } from './blood-splats'
import svModelUrl from './lib/models/sv.glb?url'
import { disposePracticeEnemy, fitPracticeEnemy, loadPracticeModel } from './practice-enemy'
import { BOW_RELEASE_MS, loadRangedArcher } from './ranged-archer'
import { createRangedHitMarks, type HitSurface } from './ranged-hit-marks'
import { createRangedHitReaction } from './ranged-hit-reaction'
import { createRangedTargetRaycast } from './ranged-target-raycast'

const TRAIL_SAMPLES = 18
const SHAFT_LENGTH = 0.22
const ARCHER_RELEASE_LIFT = 0.39
const BODY_LENGTH: Record<ProjectileShape, number> = {
  arrow: 0.3,
  shaft: SHAFT_LENGTH,
  cross: 0.3,
  bullet: 0.17,
  dart: 0.335,
  trail: 0
}

function trailHeadAt(head: number, distance: number, from: THREE.Vector3, to: THREE.Vector3, height: number) {
  if (distance <= 0) return head
  const horizontal = Math.hypot(to.x - from.x, to.z - from.z)
  const y = to.y - from.y
  const speed = (t: number) => Math.hypot(horizontal, y + 4 * height * (1 - 2 * t))
  const headSpeed = speed(head)
  let end = Math.max(0, head - distance / Math.max(1e-6, headSpeed))
  // Solve for distance along the curved trail, rather than a fraction of shot time.
  for (let i = 0; i < 4; i++) {
    const endSpeed = speed(end)
    const estimate = ((head - end) * (endSpeed + 4 * speed((head + end) * 0.5) + headSpeed)) / 6
    end = THREE.MathUtils.clamp(end + (estimate - distance) / Math.max(1e-6, endSpeed), 0, head)
  }
  return end
}

function plumeVariation(position: number, seed: number) {
  const cell = Math.floor(position)
  const hash = (n: number) => {
    const value = Math.sin(n * 127.1 + seed * 31.7) * 43758.5453
    return value - Math.floor(value)
  }
  return THREE.MathUtils.lerp(hash(cell), hash(cell + 1), THREE.MathUtils.smoothstep(position, cell, cell + 1))
}

type TrailAnchor = HitSurface & { point: THREE.Vector3 }

function positionAt(t: number, height: number, from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3) {
  out.lerpVectors(from, to, t)
  out.y += height * 4 * t * (1 - t)
  return out
}

export function createRangedArrow(camera: THREE.Camera, renderer: THREE.WebGLRenderer, onTargetReady?: () => void) {
  const group = new THREE.Group()
  group.visible = false
  const airWave = createProjectileAirWave()
  const launchStreaks = createSplinterPool('blade')
  const hitChips = createHitSplinters()
  const bloodSplats = createBloodSplats()
  const hitBlood = createHitSplinters('blood', bloodSplats)
  const hitMarks = createRangedHitMarks()
  group.add(launchStreaks.mesh, hitChips.mesh, hitBlood.mesh, bloodSplats.mesh, hitMarks.mesh)
  const shaft = new THREE.CylinderGeometry(0.012, 0.012, SHAFT_LENGTH, 8)
  const tip = new THREE.ConeGeometry(0.032, 0.09, 8)
  const crossBlade = new THREE.BufferGeometry()
  crossBlade.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.046, -0.095, 0, 0.046, -0.095, 0, 0, 0, 0], 3)
  )
  crossBlade.computeBoundingSphere()
  // Silhouettes for the preview, sharing the same tip anchor and flight physics.
  const bullet = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, -0.17),
      new THREE.Vector2(0.034, -0.17),
      new THREE.Vector2(0.039, -0.14),
      new THREE.Vector2(0.039, -0.067),
      new THREE.Vector2(0.031, -0.026),
      new THREE.Vector2(0.017, -0.007),
      new THREE.Vector2(0, 0)
    ],
    12
  )
  const dart = new THREE.CylinderGeometry(0.016, 0.026, 0.25, 5)
  const dartTip = new THREE.ConeGeometry(0.023, 0.09, 5)
  const dartCollar = new THREE.CylinderGeometry(0.038, 0.025, 0.039, 5)
  const crossMaterial = new THREE.MeshBasicMaterial({ color: 0xe9fff9, side: THREE.DoubleSide })
  const bulletMaterial = new THREE.MeshBasicMaterial({ color: 0xf8cc95 })
  const flightCore = new THREE.MeshBasicMaterial({ color: 0xe9fff9 })
  const flightAccent = new THREE.MeshBasicMaterial({ color: 0x60efc4 })
  const slab = new THREE.Shape()
  slab.moveTo(-0.28, -0.24)
  slab.lineTo(0.28, -0.24)
  slab.lineTo(0.28, 0.24)
  slab.lineTo(-0.28, 0.24)
  slab.closePath()
  const targetBody = new THREE.ExtrudeGeometry(slab, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.038,
    bevelSize: 0.035,
    bevelSegments: 2,
    steps: 1
  }).translate(0, 0, -0.12)
  const targetRing = new THREE.RingGeometry(0.147, 0.162, 40)
  const bullseye = new THREE.CircleGeometry(0.042, 24)
  const railGeometry = new THREE.BoxGeometry(0.059, 1, 0.085)
  const footGeometry = new THREE.BoxGeometry(0.53, 0.072, 0.31)
  const fixture = new THREE.MeshStandardMaterial({ color: 0x46545d, roughness: 0.68, metalness: 0.18 })
  const face = new THREE.MeshStandardMaterial({ color: 0x354f58, roughness: 0.72, metalness: 0.15 })
  const sides = new THREE.MeshStandardMaterial({ color: 0x65777e, roughness: 0.64, metalness: 0.18 })
  const marking = new THREE.MeshBasicMaterial({ color: 0x8fa7aa, side: THREE.DoubleSide })
  // A translucent tube for the preview. Its local origin is the mouth.
  const launcher = new THREE.Group()
  const tubeLength = 0.3
  const tubeGeometry = new THREE.CylinderGeometry(0.095, 0.095, tubeLength, 24, 1, true)
  tubeGeometry.rotateX(Math.PI / 2)
  const tubeMaterial = new THREE.MeshStandardMaterial({
    color: 0x86d1c9,
    emissive: 0x377e77,
    emissiveIntensity: 0.34,
    roughness: 0.34,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    side: THREE.DoubleSide
  })
  const tube = new THREE.Mesh(tubeGeometry, tubeMaterial)
  tube.position.z = -tubeLength / 2
  launcher.add(tube)
  const barrelForward = new THREE.Vector3(0, 0, 1)
  const barrelAxis = new THREE.Vector3()
  const archerOrigin = new THREE.Vector3()
  const archerAxis = new THREE.Vector3()

  const board = new THREE.Group()
  const fallback = new THREE.Group()
  const hull = new THREE.Mesh(targetBody, [face, sides])
  const rails = [-0.16, 0.16].map((x) => {
    const rail = new THREE.Mesh(railGeometry, fixture)
    rail.position.set(x, 0, -0.035)
    return rail
  })
  const foot = new THREE.Mesh(footGeometry, sides)
  foot.position.z = -0.035
  fallback.add(hull, ...rails, foot)
  board.add(fallback)
  for (const sign of [-1, 1]) {
    const ring = new THREE.Mesh(targetRing, marking)
    const dot = new THREE.Mesh(bullseye, flightAccent)
    ring.position.z = dot.position.z = sign * 0.16
    fallback.add(ring, dot)
  }

  const fill = new THREE.HemisphereLight(0xe8f8ff, 0x65818a, 1.8)
  const key = new THREE.DirectionalLight(0xf4fbff, 2.2)
  key.position.set(2, 3, 5)
  const lab = new THREE.Group()
  lab.add(launcher, board, fill, key)
  group.add(lab)

  let sv: THREE.Group | undefined
  let courtyard = false
  let courtyardTarget: THREE.Group | undefined
  let courtyardReaction: ReturnType<typeof createRangedHitReaction>
  let hitReaction: ReturnType<typeof createRangedHitReaction>
  let svMixer: THREE.AnimationMixer | undefined
  let svClip: THREE.AnimationClip | undefined
  let animationStartedAt: number | undefined
  let loadingSV = false
  let disposed = false
  let archer: Awaited<ReturnType<typeof loadRangedArcher>> | undefined
  let loadingArcher = false
  let archerUnavailable = false
  let currentTuning = DEFAULT_ARROW_TUNING
  let visualTime = 0
  let recoil = 0
  let bowShotAge = Infinity
  let lastArcherShot = -Infinity
  let recoilFrom = 0

  function archerRecoilAt(now: number) {
    const age = now - lastArcherShot
    if (age < 20) return THREE.MathUtils.lerp(recoilFrom, 1, THREE.MathUtils.smoothstep(age, 0, 20))
    return 1 - THREE.MathUtils.smoothstep(age, 20, 155)
  }

  function loadArcher() {
    if (archer || loadingArcher || archerUnavailable || disposed) return
    loadingArcher = true
    void loadRangedArcher(renderer).then(model => {
      if (disposed) {
        model.dispose()
        return
      }
      archer = model
      group.add(model.frame)
      setPositions(currentTuning)
      if (lab.visible && group.visible) onTargetReady?.()
    }).catch(error => {
      archerUnavailable = true
      console.warn('Could not load MS and the Alliance Bow; using the tube.', error)
    }).finally(() => { loadingArcher = false })
  }
  const labBounds = new THREE.Box3()
  const courtyardBounds = new THREE.Box3()
  let labRaycast = createRangedTargetRaycast(hull)
  let courtyardRaycast: ReturnType<typeof createRangedTargetRaycast> | undefined

  function updateTargetTransform() {
    board.updateMatrixWorld(true)
    labBounds.setFromObject(sv ?? hull)
    labRaycast.invalidate()
  }

  function loadSV() {
    if (sv || loadingSV || disposed) return
    loadingSV = true
    void loadPracticeModel(svModelUrl)
      .then(({ scene, animations }) => {
        if (disposed) {
          disposePracticeEnemy(scene)
          return
        }
        svClip = animations.find((clip) => clip.duration > 0)
        if (svClip) {
          svMixer = new THREE.AnimationMixer(scene)
          svMixer.clipAction(svClip).play()
          svMixer.setTime(0)
        }
        sv = fitPracticeEnemy(scene, 1.7)
        sv.position.y = -DEFAULT_ARROW_TUNING.targetY
        board.add(sv)
        updateTargetTransform()
        hitReaction = createRangedHitReaction(sv)
        // The imported pose is static by default; leave room for brief torso and shoulder motion.
        sv.traverse((node) => {
          if (!(node instanceof THREE.SkinnedMesh)) return
          node.computeBoundingSphere()
          if (node.boundingSphere) node.boundingSphere.radius *= 1.3
          if (node.boundingBox)
            node.boundingBox.expandByScalar(node.boundingSphere ? node.boundingSphere.radius * 0.19 : 0)
        })
        labRaycast = createRangedTargetRaycast(sv)
        fallback.visible = false
        if (!courtyard) hitMarks.clear()
        updateTargetTransform()
        if (lab.visible && group.visible) onTargetReady?.()
      })
      .catch((error) => {
        console.warn('Could not load SV; using the practice block.', error)
      })
      .finally(() => {
        loadingSV = false
      })
  }

  function setPositions(tuning: ArrowTuning) {
    if (tuning.hitMarkSize <= 0 || tuning.hitMarkLife <= 0) hitMarks.clear()
    if (currentTuning.metalChips && !tuning.metalChips) hitChips.clear()
    if (currentTuning.blood && !tuning.blood) {
      hitBlood.clear()
      bloodSplats.clear()
    }
    currentTuning = tuning
    if (!tuning.useArcher) {
      lastArcherShot = -Infinity
      recoil = 0
      bowShotAge = Infinity
    }
    if (group.visible && !courtyard && tuning.useArcher) loadArcher()
    launcher.position.set(tuning.launchX, tuning.launchY, tuning.launchZ)
    board.position.set(tuning.targetX, tuning.targetY, tuning.targetZ)
    board.rotation.y = THREE.MathUtils.degToRad(tuning.targetRotation)
    barrelAxis.subVectors(board.position, launcher.position).y += 4 * tuning.arcHeight
    if (barrelAxis.lengthSq() < 1e-8) barrelAxis.copy(barrelForward)
    launcher.quaternion.setFromUnitVectors(barrelForward, barrelAxis.normalize())
    archerOrigin.copy(launcher.position).y += ARCHER_RELEASE_LIFT
    archerAxis.subVectors(board.position, archerOrigin).y += 4 * tuning.arcHeight
    if (archerAxis.lengthSq() < 1e-8) archerAxis.copy(barrelForward)
    archerAxis.normalize()
    launcher.visible = !archer || !tuning.useArcher
    if (archer) {
      archer.frame.visible = tuning.useArcher
      if (tuning.useArcher) archer.pose(archerOrigin, archerAxis, recoil, bowShotAge)
    }
    const height = Math.max(0.04, tuning.targetY - 0.2)
    for (const rail of rails) {
      rail.scale.y = height
      rail.position.y = height * 0.5 - tuning.targetY
    }
    foot.position.y = 0.036 - tuning.targetY
    updateTargetTransform()
    hitMarks.update(visualTime)
  }
  setPositions(DEFAULT_ARROW_TUNING)

  const cast = new THREE.Raycaster()
  const prev = new THREE.Vector3(),
    next = new THREE.Vector3(),
    segment = new THREE.Vector3()
  const hitNormal = new THREE.Vector3(),
    boundsHit = new THREE.Vector3(),
    contactPoint = new THREE.Vector3()
  const towardsViewer = camera.getWorldDirection(new THREE.Vector3()).negate()
  const cameraFront = towardsViewer.clone().multiplyScalar(0.014)
  const hitNormalMatrix = new THREE.Matrix3()
  const impactFan = new THREE.Vector3()
  const splinterContact = { point: contactPoint, normal: hitNormal }

  function findContact(
    from: THREE.Vector3,
    to: THREE.Vector3,
    height: number,
    start: number,
    end: number,
    flash?: THREE.Vector3,
    anchor?: TrailAnchor
  ) {
    const targetRaycast = courtyard ? courtyardRaycast : labRaycast
    if (!targetRaycast) return
    const targetBounds = courtyard ? courtyardBounds : labBounds
    const subdivisions = Math.ceil((end - start) * 32)
    positionAt(start, height, from, to, prev)
    for (let i = 1; i <= subdivisions; i++) {
      const t = THREE.MathUtils.lerp(start, end, i / subdivisions)
      positionAt(t, height, from, to, next)
      segment.subVectors(next, prev)
      const distance = segment.length()
      if (distance > 1e-7) {
        cast.set(prev, segment.multiplyScalar(1 / distance))
        cast.far = distance
        if (!targetBounds.containsPoint(prev)) {
          const broadHit = cast.ray.intersectBox(targetBounds, boundsHit)
          if (!broadHit || broadHit.distanceToSquared(prev) > distance * distance + 1e-9) {
            prev.copy(next)
            continue
          }
        }
        const hit = targetRaycast.intersect(cast, next)
        if (hit) {
          if (anchor) {
            anchor.point.copy(hit.point)
            anchor.mesh = undefined
            if (hit.object instanceof THREE.Mesh && hit.face && hit.barycoord) {
              anchor.mesh = hit.object
              anchor.vertices.set(hit.face.a, hit.face.b, hit.face.c)
              anchor.barycentric.copy(hit.barycoord)
            }
          }
          if (flash) {
            contactPoint.copy(hit.point)
            flash.copy(hit.point).add(cameraFront)
            if (hit.face) {
              hitNormal.copy(hit.face.normal).applyNormalMatrix(hitNormalMatrix.getNormalMatrix(hit.object.matrixWorld))
              flash.addScaledVector(hitNormal, 0.035)
            } else {
              hitNormal.copy(cast.ray.direction).negate()
            }
            if (hitNormal.dot(cast.ray.direction) > 0) hitNormal.negate()
          }
          return THREE.MathUtils.lerp(start, end, (i - 1 + hit.distance / distance) / subdivisions)
        }
      }
      prev.copy(next)
    }
    return undefined
  }

  function missLimit(from: THREE.Vector3, to: THREE.Vector3, height: number) {
    // Let a miss pass the aim point, but clear it when it reaches the floor.
    const floor = 0.025
    const a = 4 * height
    const b = to.y - from.y + a
    const c = from.y - floor
    const floorProgress = a > 1e-7 ? (b + Math.sqrt(b * b + 4 * a * c)) / (2 * a) : b < 0 ? -c / b : Infinity
    return Math.min(1.5, floorProgress)
  }

  const contactRing = new THREE.RingGeometry(0.67, 1, 32)
  const indices: number[] = []
  for (let i = 0; i < TRAIL_SAMPLES - 1; i++) indices.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)

  function createShot() {
    const bolt = new THREE.Group()
    const palette = [flightCore, flightAccent, crossMaterial, bulletMaterial] as const
    const core = flightCore.clone(),
      accent = flightAccent.clone(),
      cross = crossMaterial.clone(),
      warm = bulletMaterial.clone()
    const materials = [core, accent, cross, warm] as const
    function at(geometry: THREE.BufferGeometry, material: THREE.Material, y: number) {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.y = y
      return mesh
    }
    const arrowShape = new THREE.Group()
    arrowShape.add(at(shaft, accent, -0.19), at(tip, core, -0.045))
    const crossShape = new THREE.Group()
    const crossSecond = at(crossBlade, cross, 0)
    crossSecond.rotateY(Math.PI / 2)
    crossShape.add(at(shaft, accent, -0.19), at(crossBlade, cross, 0), crossSecond)
    const dartShape = new THREE.Group()
    dartShape.add(at(dart, core, -0.21), at(dartTip, core, -0.045), at(dartCollar, accent, -0.28))
    const shapes: Record<Exclude<ProjectileShape, 'trail'>, THREE.Object3D> = {
      arrow: arrowShape,
      shaft: at(shaft, accent, -SHAFT_LENGTH / 2),
      cross: crossShape,
      bullet: at(bullet, warm, 0),
      dart: dartShape
    }
    bolt.add(...Object.values(shapes))
    const ribbon = new THREE.BufferGeometry()
    const positions = new THREE.BufferAttribute(new Float32Array(TRAIL_SAMPLES * 6), 3).setUsage(THREE.DynamicDrawUsage)
    ribbon.setAttribute('position', positions)
    const weights = new Float32Array(TRAIL_SAMPLES * 2)
    const edges = new Float32Array(TRAIL_SAMPLES * 2)
    for (let i = 0; i < TRAIL_SAMPLES; i++) {
      weights.fill(i / (TRAIL_SAMPLES - 1), i * 2, i * 2 + 2)
      edges[i * 2] = -1
      edges[i * 2 + 1] = 1
    }
    ribbon.setAttribute('weight', new THREE.BufferAttribute(weights, 1))
    ribbon.setAttribute('edge', new THREE.BufferAttribute(edges, 1))
    ribbon.setIndex(indices)
    const glow = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        opacity: { value: 0 },
        tint: { value: new THREE.Color(0.22, 0.9, 0.68) },
        noiseAmount: { value: 0 },
        flowTime: { value: 0 },
        dispersion: { value: 0 },
        impactCap: { value: 0 },
        seed: { value: 0 }
      },
      vertexShader: `
        attribute float weight;
        attribute float edge;
        varying float vWeight;
        varying float vEdge;
        varying vec3 vPoint;
        void main() {
          vWeight = weight;
          vEdge = edge;
          vPoint = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying float vWeight;
        varying float vEdge;
        varying vec3 vPoint;
        uniform float opacity;
        uniform vec3 tint;
        uniform float noiseAmount;
        uniform float flowTime;
        uniform float dispersion;
        uniform float impactCap;
        uniform float seed;

        float hash(vec3 p) {
          p = fract(p * .1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        float noise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3. - 2. * f);
          float a = mix(hash(i), hash(i + vec3(1,0,0)), f.x);
          float b = mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x);
          float c = mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x);
          float d = mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x);
          return mix(mix(a,b,f.y), mix(c,d,f.y), f.z);
        }

        void main() {
          float coverage = 1.;
          if (noiseAmount > 0.) {
            // Spatial noise stays pinned to the ribbon’s path, even as it grows.
            vec3 p = vPoint * 14. + vec3(seed, flowTime * .72, -flowTime * .37);
            float body = noise3(p);
            float wisps = noise3(p * 2.2 + vec3(vEdge * .45, 3., 7.));
            float ridge = abs(vEdge - (body - .5) * .31);
            float mask = 1. - smoothstep(mix(.28, .64, wisps), 1., ridge);
            coverage = mix(1., mask * mix(.32, 1., body), noiseAmount);
          }
          if (dispersion > 0.) {
            vec3 puffPoint = vPoint * 13. + vec3(seed, -flowTime * .3, 11.);
            float low = noise3(puffPoint);
            float fine = noise3(puffPoint * 2.15 + 7.);
            float density = smoothstep(.22, .69, low * .72 + fine * .28);
            float edge = 1. - smoothstep(.16, 1., abs(vEdge));
            // Spread light into a softer, patchy cloud as the ribbon loses cohesion.
            coverage *= mix(1., edge * mix(.12, 1., density), dispersion);
          }
          if (impactCap > 0. && vWeight > 1. - impactCap) {
            // Feather a half ellipse into the end of the ribbon, without extending past contact.
            float alongCap = (vWeight - (1. - impactCap)) / impactCap;
            float capDistance = length(vec2(vEdge, alongCap));
            coverage *= 1. - smoothstep(.9, 1.012, capDistance);
          }
          gl_FragColor = vec4(tint, opacity * vWeight * vWeight * coverage);
        }
      `
    })
    const trail = new THREE.Mesh(ribbon, glow)
    trail.frustumCulled = false
    trail.layers.set(AIR_WAVE_EXEMPT_LAYER)
    const burst = new THREE.Mesh(
      contactRing,
      new THREE.MeshBasicMaterial({
        color: 0xaaffed,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    )
    burst.quaternion.copy(camera.quaternion)
    bolt.traverse((part) => part.layers.set(AIR_WAVE_EXEMPT_LAYER))
    camera.layers.enable(AIR_WAVE_EXEMPT_LAYER)
    bolt.visible = trail.visible = burst.visible = false
    group.add(bolt, trail, burst)
    return {
      bolt,
      shapes,
      materials,
      palette,
      trail,
      positions,
      burst,
      start: -Infinity,
      tuning: DEFAULT_ARROW_TUNING,
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      aimProgress: 1,
      maxProgress: 1.5,
      progress: 0,
      endedAt: Infinity,
      hit: false,
      anchor: {
        point: new THREE.Vector3(),
        vertices: new THREE.Vector3(),
        barycentric: new THREE.Vector3()
      } as TrailAnchor
    }
  }

  const shots: ReturnType<typeof createShot>[] = []
  const sample = new THREE.Vector3(),
    tangent = new THREE.Vector3(),
    side = new THREE.Vector3()
  const deformed = new THREE.Vector3(), vertex = new THREE.Vector3(), anchorOffset = new THREE.Vector3()

  function getTrailAnchor(anchor: TrailAnchor, result: THREE.Vector3) {
    const { mesh, point, vertices, barycentric } = anchor
    if (!mesh) return result.copy(point)
    result.copy(mesh.getVertexPosition(vertices.x, vertex)).multiplyScalar(barycentric.x)
    result.addScaledVector(mesh.getVertexPosition(vertices.y, vertex), barycentric.y)
    result.addScaledVector(mesh.getVertexPosition(vertices.z, vertex), barycentric.z)
    return result.applyMatrix4(mesh.matrixWorld)
  }
  const up = new THREE.Vector3(0, 1, 0)
  const forward = new THREE.Vector3(),
    aimSide = new THREE.Vector3(),
    aimUp = new THREE.Vector3()
  const fallbackAxis = new THREE.Vector3(1, 0, 0)
  const white = new THREE.Color(0xffffff)
  const streakVelocity = new THREE.Vector3(),
    streakOrigin = new THREE.Vector3()

  function shedLaunchStreaks(
    from: THREE.Vector3,
    to: THREE.Vector3,
    tint: THREE.Color,
    now: number,
    tuning: ArrowTuning
  ) {
    const count = Math.round(tuning.launchStreakCount)
    if (count <= 0) return
    const axis = directionAt(0, tuning.arcHeight, from, to)
    aimSide.crossVectors(axis, Math.abs(axis.y) > 0.95 ? fallbackAxis : up).normalize()
    aimUp.crossVectors(aimSide, axis)
    const maxSpread = Math.tan(THREE.MathUtils.degToRad(tuning.launchStreakSpread))
    launchStreaks.begin(now)
    for (let i = 0; i < count; i++) {
      const angle = i * 2.399963 + now * 0.005
      const spread = maxSpread * Math.sqrt((i + 0.5) / count)
      const variety = 0.5 + 0.5 * Math.sin(i * 12.47 + now * 0.013)
      streakOrigin.copy(from).addScaledVector(axis, 0.012)
      streakVelocity
        .copy(axis)
        .addScaledVector(aimSide, spread * Math.cos(angle))
        .addScaledVector(aimUp, spread * Math.sin(angle))
        .normalize()
        .multiplyScalar(0.9 + 1.2 * variety)
      launchStreaks.add(
        streakOrigin,
        streakVelocity,
        now,
        tuning.launchStreakLife * (0.67 + 0.33 * variety),
        0.055 + 0.11 * variety,
        0.005 + 0.003 * variety,
        0.67 + 0.28 * variety,
        tint
      )
    }
    launchStreaks.flush()
  }

  function varyAim(from: THREE.Vector3, to: THREE.Vector3, spread: number) {
    if (spread <= 0) return
    forward.subVectors(to, from).normalize()
    if (forward.lengthSq() < 0.5) forward.set(0, 0, 1)
    aimSide.crossVectors(forward, Math.abs(forward.y) > 0.95 ? fallbackAxis : up).normalize()
    aimUp.crossVectors(aimSide, forward)
    const angle = Math.random() * 2 * Math.PI
    const radius = spread * Math.sqrt(Math.random())
    to.addScaledVector(aimSide, radius * Math.cos(angle)).addScaledVector(aimUp, radius * Math.sin(angle))
  }
  const view = camera.getWorldDirection(new THREE.Vector3())
  const plumeView = view.clone()
  const plumeSide = new THREE.Vector3()

  function directionAt(t: number, height: number, from: THREE.Vector3, to: THREE.Vector3) {
    tangent.subVectors(to, from).addScaledVector(up, 4 * height * (1 - 2 * t))
    return tangent.lengthSq() > 1e-12 ? tangent.normalize() : tangent.copy(up)
  }

  function fire(now: number, tuning: ArrowTuning) {
    let shot = shots.find(
      (candidate) =>
        candidate.start === -Infinity ||
        now - candidate.endedAt >=
          1_000 * Math.max(candidate.tuning.trailFade, candidate.hit ? candidate.tuning.hitLife : 0)
    )
    if (!shot) {
      if (shots.length >= 48) return false
      shot = createShot()
      shots.push(shot)
    }
    shot.start = now
    shot.tuning = { ...tuning }
    for (const [shape, object] of Object.entries(shot.shapes)) object.visible = shape === tuning.shape
    if (tuning.projectileColor === DEFAULT_ARROW_TUNING.projectileColor) {
      shot.materials.forEach((material, i) => material.color.copy(shot.palette[i].color))
    } else {
      shot.materials.forEach((material, i) => {
        material.color.setStyle(tuning.projectileColor)
        if (i === 0 || i === 2) material.color.lerp(white, 0.25)
      })
    }
    const trailUniforms = shot.trail.material.uniforms
    trailUniforms.noiseAmount.value = tuning.trailNoise / 100
    trailUniforms.seed.value = (now * 0.0071) % 13
    const tint: THREE.Color = trailUniforms.tint.value
    if (tuning.trailColor === DEFAULT_ARROW_TUNING.trailColor) tint.setRGB(0.22, 0.9, 0.68)
    else tint.setStyle(tuning.trailColor, THREE.LinearSRGBColorSpace)
    shot.from.set(tuning.launchX, tuning.launchY, tuning.launchZ)
    shot.to.set(tuning.targetX, tuning.targetY, tuning.targetZ)
    varyAim(shot.from, shot.to, tuning.shotSpread)
    shedLaunchStreaks(shot.from, shot.to, tint, now, tuning)
    // The launch pose only calibrates the speed. It does not reserve a hit.
    shot.aimProgress = Math.max(0.001, findContact(shot.from, shot.to, tuning.arcHeight, 0, 1) ?? 1)
    shot.maxProgress = missLimit(shot.from, shot.to, tuning.arcHeight)
    shot.progress = 0
    shot.endedAt = Infinity
    shot.hit = false
    shot.anchor.mesh = undefined
    return true
  }

  function updateTrail(shot: (typeof shots)[number], now: number) {
    const { trail, positions, tuning, from, to, start } = shot
    const head = shot.progress
    const endAge = Math.max(0, now - shot.endedAt)
    const trailMs = tuning.trailFade * 1000
    const flying = shot.endedAt === Infinity
    const lead = trailHeadAt(head, (shot.hit ? 0 : BODY_LENGTH[tuning.shape]) + tuning.trailGap, from, to, tuning.arcHeight)
    if (shot.hit) {
      positionAt(head, tuning.arcHeight, from, to, sample)
      anchorOffset.subVectors(getTrailAnchor(shot.anchor, deformed), sample)
    }
    const tail = Math.max(0, lead - tuning.trailLength / 100)
    const fadeProgress = flying || trailMs <= 0 ? 0 : Math.min(1, endAge / trailMs)
    // Begin the drift on the first post-contact frame, then keep moving through the fade.
    const dispersion = (tuning.trailDispersion / 100) * fadeProgress
    const trailUniforms = trail.material.uniforms
    const seed: number = trailUniforms.seed.value
    const span = lead - tail
    const plumeScale = Math.min(1, span * 8)
    // Keep the rounded part proportional to the width in world units.
    const endSpeed = shot.hit ? Math.hypot(
      to.x - from.x, to.y - from.y + 4 * tuning.arcHeight * (1 - 2 * lead), to.z - from.z,
    ) : 0
    trailUniforms.impactCap.value = shot.hit && span > 0
      ? Math.min(1, 1.15 * tuning.trailWidth / Math.max(1e-6, endSpeed * span)) : 0
    for (let i = 0; i < TRAIL_SAMPLES; i++) {
      const t = i / (TRAIL_SAMPLES - 1)
      const progress = THREE.MathUtils.lerp(tail, lead, t)
      positionAt(progress, tuning.arcHeight, from, to, sample)
      const heading = directionAt(progress, tuning.arcHeight, from, to)
      side.crossVectors(heading, view)
      if (side.lengthSq() < 1e-10) side.crossVectors(heading, Math.abs(heading.y) < 0.95 ? up : fallbackAxis)
      side.normalize()
      const pin = shot.hit ? THREE.MathUtils.smoothstep(t, 0.56, 1) : 0
      if (pin > 0) sample.addScaledVector(anchorOffset, pin)
      let width = tuning.trailWidth * t
      if (dispersion > 0) {
        // Each patch drifts on its own in a fixed direction, never oscillating.
        const patch = plumeVariation(progress * 10, seed)
        const drift = plumeVariation(progress * 5, seed + 19)
        const lift = plumeVariation(progress * 7, seed + 37)
        const amount = dispersion * plumeScale * (1.12 - 0.26 * t) * (1 - pin)
        plumeSide.crossVectors(heading, plumeView).normalize()
        sample.addScaledVector(plumeSide, (drift - 0.5) * 0.38 * amount)
        sample.y += (0.03 + 0.18 * lift) * amount
        width *= 1 + amount * (2.2 + 2.8 * patch)
      }
      side.multiplyScalar(width)
      positions.setXYZ(i * 2, sample.x - side.x, sample.y - side.y, sample.z - side.z)
      positions.setXYZ(i * 2 + 1, sample.x + side.x, sample.y + side.y, sample.z + side.z)
    }
    positions.needsUpdate = true
    // Keep the last ribbon in place when the body disappears. Ease its opacity
    // independently, so the first frame after impact doesn't look like a cut.
    const fade = flying ? 1 : 1 - THREE.MathUtils.smoothstep(endAge, 0, trailMs)
    trailUniforms.dispersion.value = dispersion
    trailUniforms.opacity.value = tuning.trailGlow * fade * (1 - dispersion * 0.42)
    trailUniforms.flowTime.value = (now - start) / 1_000
  }

  return {
    group,
    setEnabled(enabled: boolean, useCourtyard = false) {
      courtyard = enabled && useCourtyard
      group.visible = enabled
      lab.visible = enabled && !courtyard
      if (lab.visible) {
        loadSV()
        if (currentTuning.useArcher) loadArcher()
      } else animationStartedAt = undefined
    },
    setCourtyardTarget(target: THREE.Group | undefined) {
      if (target === courtyardTarget) return
      courtyardReaction?.reset()
      courtyardTarget = target
      courtyardBounds.makeEmpty()
      if (target) {
        target.updateWorldMatrix(true, false)
        target.updateMatrixWorld(true)
        target.traverse(node => {
          if (!(node instanceof THREE.SkinnedMesh) || node.userData.ignoreProjectileContact) return
          node.computeBoundingSphere()
          if (node.boundingSphere) node.boundingSphere.radius *= 1.3
          node.computeBoundingBox()
          node.boundingBox?.expandByScalar(.25 / Math.max(node.getWorldScale(new THREE.Vector3()).x, 1e-6))
        })
        courtyardBounds.setFromObject(target, true).expandByScalar(.25)
        courtyardRaycast = createRangedTargetRaycast(target)
        courtyardReaction = createRangedHitReaction(target)
      } else {
        courtyardRaycast = undefined
        courtyardReaction = undefined
      }
    },
    launchCourtyard(now: number, from: THREE.Vector3, to: THREE.Vector3) {
      if (!courtyard || !courtyardRaycast) return false
      return fire(now, {
        ...currentTuning,
        launchX: from.x, launchY: from.y, launchZ: from.z,
        targetX: to.x, targetY: to.y, targetZ: to.z,
      })
    },
    setPositions,
    launch(now: number, tuning = DEFAULT_ARROW_TUNING) {
      if (!archer || !tuning.useArcher) {
        fire(now, tuning)
        return
      }
      const { x: launchX, y: launchY, z: launchZ } = archerOrigin
      if (fire(now, { ...tuning, launchX, launchY, launchZ })) {
        recoilFrom = archerRecoilAt(now)
        lastArcherShot = now
      }
    },
    cameraChanged(redraw: boolean) {
      camera.getWorldDirection(view)
      towardsViewer.copy(view).negate()
      cameraFront.copy(towardsViewer).multiplyScalar(0.014)
      if (!redraw) return
      for (const shot of shots) {
        if (shot.burst.visible) shot.burst.quaternion.copy(camera.quaternion)
        if (shot.trail.visible) updateTrail(shot, visualTime)
      }
    },
    update(now: number) {
      visualTime = now
      airWave.begin(now)
      if (!group.visible) return false
      if (!courtyard && sv && svMixer && svClip) {
        hitReaction?.clearOverlay()
        animationStartedAt ??= now
        svMixer.setTime(((now - animationStartedAt) / 1_000) % svClip.duration)
        sv.updateMatrixWorld(true)
      }
      if (!courtyard && archer && currentTuning.useArcher && (lastArcherShot > -Infinity || recoil > 0)) {
        recoil = archerRecoilAt(now)
        bowShotAge = Math.max(0, now - lastArcherShot)
        archer.pose(archerOrigin, archerAxis, recoil, bowShotAge)
        if (now - lastArcherShot >= BOW_RELEASE_MS) lastArcherShot = -Infinity
      }
      const reaction = courtyard ? courtyardReaction : hitReaction
      const targetRaycast = courtyard ? courtyardRaycast : labRaycast
      let reactionAlive = reaction?.update(now) ?? false
      targetRaycast?.invalidate()
      let landed = false
      let live = launchStreaks.update(now)
      for (const shot of shots) {
        const { burst, start, tuning, from, to, aimProgress, maxProgress } = shot
        if (start === -Infinity || now < start || shot.endedAt !== Infinity) continue
        const msPerProgress = (tuning.flightTime * 1000) / aimProgress
        if (shot.endedAt === Infinity) {
          const nextProgress = Math.min(maxProgress, (now - start) / msPerProgress)
          const contact = findContact(from, to, tuning.arcHeight, shot.progress, nextProgress, burst.position, shot.anchor)
          shot.progress = contact ?? nextProgress
          if (contact !== undefined || nextProgress >= maxProgress) {
            shot.endedAt = start + shot.progress * msPerProgress
            shot.hit = contact !== undefined
            if (contact !== undefined) {
              const heading = directionAt(contact, tuning.arcHeight, from, to)
              hitMarks.add(shot.anchor, hitNormal, now, currentTuning.hitMarkSize, currentTuning.hitMarkLife)
              if (reaction) {
                reaction.trigger(shot.endedAt, contactPoint, heading)
                landed = true
              }
              if (currentTuning.metalChips || currentTuning.blood) {
                // Deflect the cosmetic particles outward along the struck surface.
                impactFan.copy(heading).addScaledVector(hitNormal, -heading.dot(hitNormal))
                if (impactFan.lengthSq() < 1e-6) impactFan.crossVectors(hitNormal, Math.abs(hitNormal.y) < 0.9 ? up : fallbackAxis)
                impactFan.normalize().addScaledVector(hitNormal, 0.35).normalize()
                if (currentTuning.metalChips) hitChips.burst(splinterContact, towardsViewer, now, impactFan, currentTuning)
                if (currentTuning.blood) hitBlood.burst(splinterContact, towardsViewer, now, impactFan, currentTuning)
              }
            }
          }
        }

      }
      if (landed) {
        reactionAlive = reaction?.update(now) ?? false
        targetRaycast?.invalidate()
      }
      for (const shot of shots) {
        const { bolt, burst, trail, start, tuning, from, to } = shot
        if (start === -Infinity || now < start) continue
        const endAge = Math.max(0, now - shot.endedAt)
        const hitMs = tuning.hitLife * 1000
        const trailMs = tuning.trailFade * 1000
        const flying = shot.endedAt === Infinity
        bolt.visible = flying && tuning.shape !== 'trail'
        burst.visible = shot.hit && endAge < hitMs && tuning.hitGlow > 0 && tuning.hitSize > 0
        trail.visible =
          (flying || endAge < trailMs) && tuning.trailLength > 0 && tuning.trailWidth > 0 && tuning.trailGlow > 0
        live ||= flying || burst.visible || trail.visible
        const head = shot.progress
        if (flying) {
          positionAt(head, tuning.arcHeight, from, to, bolt.position)
          const heading = directionAt(head, tuning.arcHeight, from, to)
          bolt.quaternion.setFromUnitVectors(up, heading)
          if (tuning.airShockwave) airWave.add(bolt.position, heading)
        }
        if (burst.visible) {
          burst.quaternion.copy(camera.quaternion)
          const fade = endAge / hitMs
          burst.scale.setScalar(tuning.hitSize * (0.125 + 0.875 * fade))
          burst.material.opacity = (1 - fade) ** 2 * tuning.hitGlow
        }
        if (!trail.visible) continue
        updateTrail(shot, now)
      }
      const chipsAlive = hitChips.update(now)
      const bloodAlive = hitBlood.update(now)
      const splatsAlive = bloodSplats.update(now)
      const marksAlive = hitMarks.update(now)
      return live || reactionAlive || chipsAlive || bloodAlive || splatsAlive || marksAlive || (!courtyard && (Boolean(svMixer) || lastArcherShot > -Infinity))
    },
    render(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
      airWave.render(renderer, scene, camera)
    },
    clear() {
      airWave.begin(0)
      lastArcherShot = -Infinity
      recoil = 0
      bowShotAge = Infinity
      if (archer && currentTuning.useArcher) archer.pose(archerOrigin, archerAxis)
      hitReaction?.reset()
      labRaycast.invalidate()
      courtyardReaction?.reset()
      courtyardRaycast?.invalidate()
      launchStreaks.clear()
      hitChips.clear()
      hitBlood.clear()
      bloodSplats.clear()
      hitMarks.clear()
      for (const shot of shots) {
        shot.start = -Infinity
        shot.anchor.mesh = undefined
        shot.bolt.visible = shot.trail.visible = shot.burst.visible = false
      }
    },
    dispose() {
      disposed = true
      if (svMixer) {
        svMixer.stopAllAction()
        svMixer.uncacheRoot(svMixer.getRoot())
      }
      if (sv) disposePracticeEnemy(sv)
      archer?.dispose()
      launchStreaks.dispose()
      hitChips.dispose()
      hitBlood.dispose()
      bloodSplats.dispose()
      hitMarks.dispose()
      airWave.dispose()
      for (const { trail, burst, materials } of shots) {
        trail.geometry.dispose()
        trail.material.dispose()
        burst.material.dispose()
        materials.forEach((material) => material.dispose())
      }
      for (const geometry of [
        shaft,
        tip,
        crossBlade,
        bullet,
        dart,
        dartTip,
        dartCollar,
        targetBody,
        targetRing,
        bullseye,
        contactRing,
        railGeometry,
        footGeometry,
        tubeGeometry
      ])
        geometry.dispose()
      for (const material of [
        flightCore,
        flightAccent,
        crossMaterial,
        bulletMaterial,
        fixture,
        face,
        sides,
        marking,
        tubeMaterial
      ])
        material.dispose()
    }
  }
}
