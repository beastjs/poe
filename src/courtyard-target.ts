import * as THREE from 'three'
import { disposePracticeEnemy, fitPracticeEnemy, loadPracticeModel } from './practice-enemy'
import svUrl from './lib/models/sv.glb?url'

export function createCourtyardTarget(onReady: () => void) {
  const group = new THREE.Group()
  group.name = 'Courtyard Target: SV'
  group.position.set(4.6, 0, -3.4)
  group.rotation.y = Math.atan2(-group.position.x, -group.position.z)

  const ringGeometry = new THREE.RingGeometry(.55, .64, 48)
  ringGeometry.rotateX(-Math.PI / 2)
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: '#e88369', transparent: true, opacity: .78, depthWrite: false,
  })
  const ring = new THREE.Mesh(ringGeometry, ringMaterial)
  ring.position.y = .025
  group.add(ring)

  const pickBase = group.position.clone().setY(.16)
  const pickTop = group.position.clone().setY(1.65)
  const outlines: THREE.Mesh[] = []
  let hovered = false
  const outlineMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 viewPoint = modelViewMatrix * vec4(transformed, 1.);
        viewPoint.xyz += normalize(normalMatrix * objectNormal) * .013;
        gl_Position = projectionMatrix * viewPoint;
      }
    `,
    fragmentShader: `
      void main() { gl_FragColor = vec4(1., .58, .29, .96); }
    `,
  })
  const normalRing = ringMaterial.color.clone()
  const brightRing = new THREE.Color('#ffb077')
  function createOutlines(root: THREE.Group) {
    const bodies: THREE.Mesh[] = []
    root.traverse(node => { if (node instanceof THREE.Mesh) bodies.push(node) })
    for (const body of bodies) {
      const shell = body instanceof THREE.SkinnedMesh
        ? new THREE.SkinnedMesh(body.geometry, outlineMaterial)
        : new THREE.Mesh(body.geometry, outlineMaterial)
      shell.name = 'Target hover silhouette'
      shell.userData.ignoreProjectileContact = true
      shell.visible = hovered
      shell.frustumCulled = false
      shell.renderOrder = 8
      body.add(shell)
      if (shell instanceof THREE.SkinnedMesh && body instanceof THREE.SkinnedMesh) {
        shell.bindMode = body.bindMode
        shell.bind(body.skeleton, body.bindMatrix)
      }
      outlines.push(shell)
    }
  }

  const move = new THREE.Vector2()
  const offset = new THREE.Vector2()
  let model: THREE.Group | undefined
  let aimBone: THREE.Bone | undefined
  let environment: THREE.Texture | undefined
  let loading = false
  let disposed = false

  function lightModel() {
    model?.traverse(node => {
      if (node instanceof THREE.SkinnedMesh) node.frustumCulled = false
      if (!(node instanceof THREE.Mesh)) return
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue
        material.envMap = environment ?? null
        material.envMapIntensity = .95
        material.needsUpdate = true
      }
    })
  }

  return {
    group,
    getModel: () => model,
    aimAt(out: THREE.Vector3) {
      return aimBone ? aimBone.getWorldPosition(out) : out.copy(group.position).setY(1.03)
    },
    async load() {
      if (loading || model || disposed) return
      loading = true
      try {
        const { scene, animations } = await loadPracticeModel(svUrl)
        if (disposed) {
          disposePracticeEnemy(scene)
          return
        }
        const idleClip = animations.find(clip => clip.duration > 0)
        if (idleClip) {
          const mixer = new THREE.AnimationMixer(scene)
          mixer.clipAction(idleClip).play()
          mixer.setTime(Math.min(.2, idleClip.duration * .5))
        }
        model = fitPracticeEnemy(scene, 1.7)
        group.add(model)
        model.traverse(node => {
          if (node instanceof THREE.Bone && /Spine2(?:_|$)/i.test(node.name)) aimBone = node
        })
        lightModel()
        createOutlines(model)
      } catch (error) {
        console.warn('Could not load the courtyard target; leaving the target marker.', error)
      } finally {
        loading = false
        if (!disposed) onReady()
      }
    },
    setEnvironment(texture: THREE.Texture) {
      environment = texture
      lightModel()
    },
    setHovered(value: boolean) {
      if (value === hovered) return false
      hovered = value
      ringMaterial.color.copy(value ? brightRing : normalRing)
      ringMaterial.opacity = value ? 1 : .78
      for (const outline of outlines) outline.visible = value
      return true
    },
    hitTest(ray: THREE.Ray, floor: THREE.Vector3 | null) {
      return ray.distanceSqToSegment(pickBase, pickTop) <= .42 ** 2 ||
        (floor !== null && floor.distanceToSquared(group.position) <= .66 ** 2)
    },
    stopShort(origin: THREE.Vector3, destination: THREE.Vector3) {
      // Sweep the straight walk against one small exclusion radius, from any direction.
      move.set(destination.x - origin.x, destination.z - origin.z)
      offset.set(origin.x - group.position.x, origin.z - group.position.z)
      const a = move.lengthSq()
      const approach = offset.dot(move)
      if (a <= 1e-8 || approach >= 0) return
      const radius = .72
      const c = offset.lengthSq() - radius * radius
      const discriminant = approach * approach - a * c
      if (discriminant < 0) return
      const t = (-approach - Math.sqrt(discriminant)) / a
      if (t > 1) return
      destination.lerp(origin, 1 - Math.max(0, t - .015 / Math.sqrt(a)))
    },
    dispose() {
      disposed = true
      // Shells share the base mesh geometry and, for SV, its skeleton.
      for (const shell of outlines) shell.removeFromParent()
      if (model) disposePracticeEnemy(model)
      outlineMaterial.dispose()
      ringGeometry.dispose()
      ringMaterial.dispose()
    },
  }
}
