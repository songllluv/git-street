import { useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import {
  Bloom,
  ChromaticAberration,
  EffectComposer,
  Noise,
  Vignette,
} from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import * as THREE from 'three'
import type { Developer } from '../types'
import { Building } from './Building'
import { Street } from './Street'
import { Sky } from './Sky'
import { Props } from './Props'
import { Atmosphere } from './Atmosphere'
import { CameraRig } from './CameraRig'
import { CityBuildings } from './CityBuildings'
import { CityInteraction } from './CityInteraction'
import { SCENE_FOG_COLOR, SCENE_FOG_DENSITY } from './cityConfig'

interface StreetLight {
  position: [number, number, number]
  color: string
  intensity: number
  distance: number
}

const STREET_LIGHTS: StreetLight[] = [
  { position: [0, 8.6, 72], color: '#ffb066', intensity: 560, distance: 46 },
  { position: [2.4, 8.2, 44], color: '#ff4d9e', intensity: 430, distance: 42 },
  { position: [-2.4, 8.6, 14], color: '#3fdcff', intensity: 460, distance: 42 },
  { position: [2.4, 8.6, -18], color: '#ffb066', intensity: 520, distance: 46 },
  { position: [-2.4, 9.0, -48], color: '#b06cff', intensity: 500, distance: 44 },
  { position: [0, 10.2, -74], color: '#c8ff3d', intensity: 640, distance: 52 },
]

function Lights() {
  return (
    <group>
      <ambientLight intensity={0.42} color="#8b90d8" />
      <hemisphereLight args={['#4a55b8', '#140b24', 0.62]} />
      <directionalLight position={[-34, 64, 30]} intensity={0.85} color="#7d8dff" />
      <directionalLight position={[36, 30, -40]} intensity={0.28} color="#ff4fa3" />
      {STREET_LIGHTS.map((light) => (
        <pointLight
          key={`${light.position[2]}-${light.color}`}
          position={light.position}
          color={light.color}
          intensity={light.intensity}
          distance={light.distance}
          decay={2}
        />
      ))}
    </group>
  )
}

export function StreetScene({ devs }: { devs: Developer[] }) {
  const caOffset = useMemo(() => new THREE.Vector2(0.00055, 0.00035), [])

  return (
    <Canvas
      className="street-canvas"
      dpr={[1, 1.75]}
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 46, near: 0.1, far: 760, position: [0, 21.2, 122] }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.08
        gl.outputColorSpace = THREE.SRGBColorSpace
      }}
    >
      <color attach="background" args={['#05040f']} />
      <fogExp2 attach="fog" args={[SCENE_FOG_COLOR, SCENE_FOG_DENSITY]} />

      <Lights />
      <Sky />
      <CityBuildings />
      <Street devs={devs} />
      <Props devs={devs} />

      {devs.map((dev) => (
        <Building key={dev.id} dev={dev} />
      ))}

      <Atmosphere />
      <CityInteraction />
      <CameraRig />

      <EffectComposer multisampling={4}>
        <Bloom
          intensity={0.72}
          luminanceThreshold={0.62}
          luminanceSmoothing={0.3}
          mipmapBlur
          radius={0.72}
        />
        <ChromaticAberration offset={caOffset} />
        <Noise opacity={0.032} blendFunction={BlendFunction.SCREEN} />
        <Vignette offset={0.2} darkness={0.66} eskil={false} />
      </EffectComposer>
    </Canvas>
  )
}
