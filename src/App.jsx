import { useMemo, useRef, useState } from 'react'

import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'

import '../styles/App.css'

function App() {
  const [quantumNumbers, setQuantumNumbers] = useState({
    n: 3,
    l: 2,
    m: 0
  })

  const [renderMode, setRenderMode] = useState('lab')

  function updateN(nextN) {
    setQuantumNumbers(previous => {
      const n = Number(nextN)

      const l = Math.min(previous.l, n - 1)
      const m = clamp(previous.m, -l, l)

      return {
        n,
        l,
        m
      }
    })
  }

  function updateL(nextL) {
    setQuantumNumbers(previous => {
      const l = Number(nextL)
      const m = clamp(previous.m, -l, l)

      return {
        ...previous,
        l,
        m
      }
    })
  }

  function updateM(nextM) {
    setQuantumNumbers(previous => {
      return {
        ...previous,
        m: Number(nextM)
      }
    })
  }

  const { n, l, m } = quantumNumbers

  return (
    <div className="space-page">
      <OrbitalHUD
        n={n}
        l={l}
        m={m}
        renderMode={renderMode}
      />

      <OrbitalControls
        n={n}
        l={l}
        m={m}
        renderMode={renderMode}
        onNChange={updateN}
        onLChange={updateL}
        onMChange={updateM}
        onRenderModeChange={setRenderMode}
      />

      <div className="signature">
        made by soham
      </div>

      <Canvas
        camera={{
          position: [0, 0, renderMode === 'cinematic' ? 7 : 9],
          fov: renderMode === 'cinematic' ? 45 : 60
        }}
      >
        <color attach="background" args={['#000000']} />

        <SceneGuides renderMode={renderMode} />

        <Orbital
          key={`${n}-${l}-${m}-${renderMode}`}
          n={n}
          l={l}
          m={m}
          renderMode={renderMode}
        />

        <OrbitControls
          enableDamping
          dampingFactor={0.05}
          minDistance={renderMode === 'cinematic' ? 3.5 : 2}
          maxDistance={renderMode === 'cinematic' ? 16 : 30}
        />
      </Canvas>
    </div>
  )
}

function OrbitalHUD({ n, l, m, renderMode }) {
  return (
    <div className="orbital-hud">
      <div>n = {n}</div>
      <div>l = {l}</div>
      <div>m = {m}</div>
      <div>phase flow = {m === 0 ? 'none' : `m=${m}`}</div>
      <div>render mode = {renderMode}</div>

      {renderMode === 'lab' && (
        <>
          <div className="hud-gap" />

          <div>
            <span className="axis-dot x-axis" />
            x axis
          </div>

          <div>
            <span className="axis-dot y-axis" />
            y axis
          </div>

          <div>
            <span className="axis-dot z-axis" />
            z axis
          </div>
        </>
      )}
    </div>
  )
}

function OrbitalControls({
  n,
  l,
  m,
  renderMode,
  onNChange,
  onLChange,
  onMChange,
  onRenderModeChange
}) {
  return (
    <div className="orbital-controls">
      <label>
        <span>n</span>
        <input
          type="range"
          min="1"
          max="6"
          step="1"
          value={n}
          onChange={event => onNChange(event.target.value)}
        />
        <strong>{n}</strong>
      </label>

      <label>
        <span>l</span>
        <input
          type="range"
          min="0"
          max={n - 1}
          step="1"
          value={l}
          onChange={event => onLChange(event.target.value)}
        />
        <strong>{l}</strong>
      </label>

      <label>
        <span>m</span>
        <input
          type="range"
          min={-l}
          max={l}
          step="1"
          value={m}
          onChange={event => onMChange(event.target.value)}
        />
        <strong>{m}</strong>
      </label>

      <div className="mode-buttons">
        <button
          className={renderMode === 'lab' ? 'active' : ''}
          onClick={() => onRenderModeChange('lab')}
        >
          lab
        </button>

        <button
          className={renderMode === 'cinematic' ? 'active' : ''}
          onClick={() => onRenderModeChange('cinematic')}
        >
          cinematic
        </button>
      </div>
    </div>
  )
}

function Orbital({ n, l, m, renderMode }) {
  const pointsRef = useRef()

  const renderSettings = useMemo(() => {
    return getUniversalRenderSettings(n, l, renderMode)
  }, [n, l, renderMode])

  const particleData = useMemo(() => {
    if (!isValidQuantumState(n, l, m)) {
      return emptyParticleData()
    }

    const samplingSettings = getModeSamplingSettings(renderMode)

    const candidates = []

    for (let i = 0; i < renderSettings.candidateCount; i++) {
      const spherical = randomSphericalPoint(renderSettings.maxRadius)

      const probability = orbitalProbability(
        n,
        l,
        m,
        spherical.r,
        spherical.theta,
        spherical.phi
      )

      if (!Number.isFinite(probability)) continue
      if (probability <= 0) continue

      candidates.push({
        spherical,
        probability
      })
    }

    if (candidates.length === 0) {
      return emptyParticleData()
    }

    const probabilities = candidates
      .map(candidate => candidate.probability)
      .filter(value => Number.isFinite(value) && value > 0)
      .sort((a, b) => a - b)

    if (probabilities.length === 0) {
      return emptyParticleData()
    }

    const exposureProbability = percentile(
      probabilities,
      samplingSettings.exposurePercentile
    )

    const thresholdProbability = percentile(
      probabilities,
      samplingSettings.thresholdPercentile
    )

    const normalizedCandidates = candidates
      .map(candidate => {
        const exposed =
          exposureProbability === 0
            ? 0
            : candidate.probability / exposureProbability

        const normalized = clamp(exposed, 0, 1)

        return {
          spherical: candidate.spherical,
          probability: candidate.probability,
          normalized
        }
      })
      .filter(candidate => {
        return candidate.probability >= thresholdProbability
      })

    shuffleArray(normalizedCandidates)

    const sphericalData = []
    const probabilityData = []
    const positionList = []

    for (let i = 0; i < normalizedCandidates.length; i++) {
      if (sphericalData.length >= renderSettings.targetParticleCount) {
        break
      }

      const candidate = normalizedCandidates[i]

      const acceptance = universalAcceptance(
        candidate.normalized,
        samplingSettings.acceptancePower
      )

      if (Math.random() > acceptance) {
        continue
      }

      sphericalData.push({
        r: candidate.spherical.r,
        theta: candidate.spherical.theta,
        phi: candidate.spherical.phi
      })

      probabilityData.push(candidate.normalized)

      const cartesian = sphericalToCartesian(
        candidate.spherical.r,
        candidate.spherical.theta,
        candidate.spherical.phi
      )

      positionList.push(
        cartesian.x * renderSettings.scale,
        cartesian.y * renderSettings.scale,
        cartesian.z * renderSettings.scale
      )
    }

    const positions = new Float32Array(positionList)

    return {
      sphericalData,
      probabilityData,
      positions,
      count: sphericalData.length
    }
  }, [n, l, m, renderSettings, renderMode])

  const colors = useMemo(() => {
    const array = new Float32Array(particleData.count * 3)

    for (let i = 0; i < particleData.count; i++) {
      const index = i * 3

      const probability = particleData.probabilityData[i]
      const color = probabilityToHeatColor(probability, renderMode)

      array[index] = color.r
      array[index + 1] = color.g
      array[index + 2] = color.b
    }

    return array
  }, [particleData, renderMode])

  const circleTexture = useMemo(() => {
    const canvas = document.createElement('canvas')

    canvas.width = renderMode === 'cinematic' ? 128 : 64
    canvas.height = renderMode === 'cinematic' ? 128 : 64

    const context = canvas.getContext('2d')

    const center = canvas.width / 2
    const radius = canvas.width / 2

    const gradient = context.createRadialGradient(
      center,
      center,
      0,
      center,
      center,
      radius
    )

    if (renderMode === 'cinematic') {
      gradient.addColorStop(0.0, 'rgba(255,255,255,1)')
      gradient.addColorStop(0.12, 'rgba(255,255,255,0.95)')
      gradient.addColorStop(0.32, 'rgba(255,255,255,0.38)')
      gradient.addColorStop(0.72, 'rgba(255,255,255,0.08)')
      gradient.addColorStop(1.0, 'rgba(255,255,255,0)')
    } else {
      gradient.addColorStop(0, 'rgba(255,255,255,1)')
      gradient.addColorStop(0.18, 'rgba(255,255,255,0.85)')
      gradient.addColorStop(1, 'rgba(255,255,255,0)')
    }

    context.fillStyle = gradient
    context.fillRect(0, 0, canvas.width, canvas.height)

    const texture = new THREE.CanvasTexture(canvas)
    texture.needsUpdate = true

    return texture
  }, [renderMode])

  useFrame(({ clock }) => {
    if (!pointsRef.current) return
    if (particleData.count === 0) return
    if (m === 0) return

    const elapsedTime = clock.getElapsedTime()

    const positions =
      pointsRef.current.geometry.attributes.position.array

    const flowStrength = renderMode === 'cinematic' ? 0.22 : 0.28
    const phaseDirection = m

    for (let i = 0; i < particleData.count; i++) {
      const particle = particleData.sphericalData[i]

      const flowingPhi =
        particle.phi + elapsedTime * flowStrength * phaseDirection

      const cartesian = sphericalToCartesian(
        particle.r,
        particle.theta,
        flowingPhi
      )

      const index = i * 3

      positions[index] = cartesian.x * renderSettings.scale
      positions[index + 1] = cartesian.y * renderSettings.scale
      positions[index + 2] = cartesian.z * renderSettings.scale
    }

    pointsRef.current.geometry.attributes.position.needsUpdate = true
  })

  if (particleData.count === 0) {
    return null
  }

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={particleData.count}
          array={particleData.positions}
          itemSize={3}
        />

        <bufferAttribute
          attach="attributes-color"
          count={particleData.count}
          array={colors}
          itemSize={3}
        />
      </bufferGeometry>

      <pointsMaterial
        size={renderSettings.pointSize}
        map={circleTexture}
        transparent
        opacity={renderSettings.opacity}
        vertexColors
        depthWrite={false}
        depthTest={true}
        blending={THREE.AdditiveBlending}
        sizeAttenuation={true}
      />
    </points>
  )
}

function SceneGuides({ renderMode }) {
  if (renderMode === 'cinematic') {
    return null
  }

  return (
    <group>
      <AxisLine
        start={[-100, 0, 0]}
        end={[100, 0, 0]}
        color="#ff4444"
      />

      <AxisLine
        start={[0, -100, 0]}
        end={[0, 100, 0]}
        color="#44ff44"
      />

      <AxisLine
        start={[0, 0, -100]}
        end={[0, 0, 100]}
        color="#4488ff"
      />

      <gridHelper
        args={[
          200,
          200,
          '#202020',
          '#101010'
        ]}
      />
    </group>
  )
}

function AxisLine({ start, end, color }) {
  const points = useMemo(() => {
    return [
      new THREE.Vector3(...start),
      new THREE.Vector3(...end)
    ]
  }, [start, end])

  const geometry = useMemo(() => {
    return new THREE.BufferGeometry().setFromPoints(points)
  }, [points])

  return (
    <line geometry={geometry}>
      <lineBasicMaterial color={color} />
    </line>
  )
}

function getUniversalRenderSettings(n, l, renderMode) {
  const maxRadius = Math.max(18, n * n * 4.2)

  if (renderMode === 'cinematic') {
    const targetParticleCount = Math.min(
      350000,
      160000 + n * 35000 + l * 25000
    )

    const candidateCount = Math.min(
      1600000,
      targetParticleCount * 5
    )

    const scale = 5.2 / maxRadius

    const pointSize = clamp(
      0.13 - n * 0.006,
      0.075,
      0.12
    )

    const opacity = 0.78

    return {
      maxRadius,
      targetParticleCount,
      candidateCount,
      scale,
      pointSize,
      opacity
    }
  }

  const targetParticleCount = Math.min(
    150000,
    70000 + n * 18000 + l * 12000
  )

  const candidateCount = Math.min(
    650000,
    targetParticleCount * 4
  )

  const scale = 5.2 / maxRadius

  const pointSize = clamp(
    0.052 - n * 0.003,
    0.034,
    0.05
  )

  const opacity = 0.62

  return {
    maxRadius,
    targetParticleCount,
    candidateCount,
    scale,
    pointSize,
    opacity
  }
}

function getModeSamplingSettings(renderMode) {
  if (renderMode === 'cinematic') {
    return {
      exposurePercentile: 0.985,
      thresholdPercentile: 0.45,
      acceptancePower: 0.65
    }
  }

  return {
    exposurePercentile: 0.982,
    thresholdPercentile: 0.78,
    acceptancePower: 1.5
  }
}

function universalAcceptance(normalizedProbability, acceptancePower) {
  const p = clamp(normalizedProbability, 0, 1)

  return Math.pow(p, acceptancePower)
}

function randomSphericalPoint(maxRadius) {
  const r = maxRadius * Math.cbrt(Math.random())

  const theta = Math.acos(2 * Math.random() - 1)

  const phi = 2 * Math.PI * Math.random()

  return {
    r,
    theta,
    phi
  }
}

function sphericalToCartesian(r, theta, phi) {
  return {
    x: r * Math.sin(theta) * Math.cos(phi),
    y: r * Math.sin(theta) * Math.sin(phi),
    z: r * Math.cos(theta)
  }
}

function orbitalProbability(n, l, m, r, theta, phi) {
  if (!isValidQuantumState(n, l, m)) {
    return 0
  }

  const psi = hydrogenWavefunction(n, l, m, r, theta, phi)

  return psi.real * psi.real + psi.imag * psi.imag
}

function hydrogenWavefunction(n, l, m, r, theta, phi) {
  const radial = radialWavefunction(n, l, r)

  const angular = sphericalHarmonic(l, m, theta, phi)

  return {
    real: radial * angular.real,
    imag: radial * angular.imag
  }
}

function radialWavefunction(n, l, r) {
  const a0 = 1

  const rho = (2 * r) / (n * a0)

  const normalization =
    Math.sqrt(
      Math.pow(2 / (n * a0), 3) *
      factorial(n - l - 1) /
      (2 * n * factorial(n + l))
    )

  const exponential = Math.exp(-rho / 2)

  const power = Math.pow(rho, l)

  const laguerre = associatedLaguerre(
    n - l - 1,
    2 * l + 1,
    rho
  )

  return normalization * exponential * power * laguerre
}

function sphericalHarmonic(l, m, theta, phi) {
  const absM = Math.abs(m)

  const normalization =
    Math.sqrt(
      ((2 * l + 1) / (4 * Math.PI)) *
      factorial(l - absM) /
      factorial(l + absM)
    )

  const legendre = associatedLegendre(
    l,
    absM,
    Math.cos(theta)
  )

  const phase = absM * phi

  let real = normalization * legendre * Math.cos(phase)
  let imag = normalization * legendre * Math.sin(phase)

  if (m < 0) {
    const sign = absM % 2 === 0 ? 1 : -1

    real = sign * real
    imag = -sign * imag
  }

  return {
    real,
    imag
  }
}

function associatedLaguerre(k, alpha, x) {
  let sum = 0

  for (let i = 0; i <= k; i++) {
    const coefficient =
      Math.pow(-1, i) *
      factorial(k + alpha) /
      (
        factorial(k - i) *
        factorial(alpha + i) *
        factorial(i)
      )

    sum += coefficient * Math.pow(x, i)
  }

  return sum
}

function associatedLegendre(l, m, x) {
  let pmm = 1

  if (m > 0) {
    const sign = m % 2 === 0 ? 1 : -1

    pmm =
      sign *
      doubleFactorial(2 * m - 1) *
      Math.pow(1 - x * x, m / 2)
  }

  if (l === m) {
    return pmm
  }

  let pmmp1 = x * (2 * m + 1) * pmm

  if (l === m + 1) {
    return pmmp1
  }

  let pll = 0

  for (let currentL = m + 2; currentL <= l; currentL++) {
    pll =
      (
        (2 * currentL - 1) * x * pmmp1 -
        (currentL + m - 1) * pmm
      ) /
      (currentL - m)

    pmm = pmmp1
    pmmp1 = pll
  }

  return pll
}

function probabilityToHeatColor(probability, renderMode = 'lab') {
  const p = Math.pow(
    clamp(probability, 0, 1),
    renderMode === 'cinematic' ? 1.25 : 1.55
  )

  if (renderMode === 'cinematic') {
    if (p > 0.94) {
      return {
        r: 1.0,
        g: 1.0,
        b: 1.0
      }
    }

    if (p > 0.78) {
      return {
        r: 1.0,
        g: 0.95,
        b: 0.18
      }
    }

    if (p > 0.58) {
      return {
        r: 1.0,
        g: 0.35,
        b: 0.02
      }
    }

    if (p > 0.34) {
      return {
        r: 1.0,
        g: 0.0,
        b: 0.42
      }
    }

    if (p > 0.13) {
      return {
        r: 0.48,
        g: 0.0,
        b: 1.0
      }
    }

    return {
      r: 0.12,
      g: 0.0,
      b: 0.45
    }
  }

  if (p > 0.96) {
    return {
      r: 1.0,
      g: 1.0,
      b: 1.0
    }
  }

  if (p > 0.84) {
    return {
      r: 1.0,
      g: 0.9,
      b: 0.25
    }
  }

  if (p > 0.66) {
    return {
      r: 1.0,
      g: 0.48,
      b: 0.05
    }
  }

  if (p > 0.42) {
    return {
      r: 0.95,
      g: 0.08,
      b: 0.04
    }
  }

  if (p > 0.2) {
    return {
      r: 0.75,
      g: 0.0,
      b: 0.55
    }
  }

  return {
    r: 0.42,
    g: 0.0,
    b: 0.9
  }
}

function percentile(sortedArray, amount) {
  if (sortedArray.length === 0) return 0

  const index = Math.floor(
    clamp(amount, 0, 1) * (sortedArray.length - 1)
  )

  return sortedArray[index]
}

function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))

    const temp = array[i]
    array[i] = array[j]
    array[j] = temp
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function factorial(n) {
  if (n < 0) return 0

  let result = 1

  for (let i = 2; i <= n; i++) {
    result *= i
  }

  return result
}

function doubleFactorial(n) {
  if (n <= 0) return 1

  let result = 1

  for (let i = n; i >= 1; i -= 2) {
    result *= i
  }

  return result
}

function isValidQuantumState(n, l, m) {
  if (n < 1) return false

  if (l < 0 || l > n - 1) return false

  if (Math.abs(m) > l) return false

  return true
}

function emptyParticleData() {
  return {
    sphericalData: [],
    probabilityData: [],
    positions: new Float32Array([]),
    count: 0
  }
}

export default App