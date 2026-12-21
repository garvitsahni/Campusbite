import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";

/**
 * Illustration palette. Food tones are decorative 3D material colours; UI
 * tokens stay in index.css. The plate uses the warm cream/orange family from
 * DESIGN_SYSTEM.md without copying any third-party brand assets.
 */
const C = {
  plate: "#f4e4d2",
  plateRim: "#dfc5aa",
  plateInner: "#fff7ec",
  steel: "#e9d8c8",
  bowl: "#f6ede2",
  bowlShadow: "#dfcdbc",
  rice: "#fff8e8",
  riceShadow: "#ecdcc4",
  curry: "#d95d1c",
  dal: "#e2a12f",
  cream: "#fff4df",
  roti: "#d99a50",
  rotiDark: "#b87634",
  toast: "#8d4e20",
  paneer: "#fff0d2",
  greens: "#4f9a4a",
  tomato: "#df4a2f",
  lemon: "#f0c24f",
  ring: "#f25c0a",
  chili: "#c7352b",
} as const;

interface BowlProps {
  position: [number, number, number];
  radius?: number;
  content: string;
  swirl?: boolean;
  swirlRotation?: number;
  children?: ReactNode;
}

function Bowl({
  position,
  radius = 0.62,
  content,
  swirl = true,
  swirlRotation = 0,
  children,
}: BowlProps) {
  return (
    <group position={position}>
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[radius, radius * 0.72, 0.32, 56, 1, true]} />
        <meshStandardMaterial
          color={C.bowl}
          roughness={0.28}
          metalness={0.32}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.025, 0]}>
        <cylinderGeometry args={[radius * 0.72, radius * 0.72, 0.05, 48]} />
        <meshStandardMaterial color={C.bowlShadow} roughness={0.45} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.07, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius, 0.045, 12, 64]} />
        <meshStandardMaterial color={C.steel} roughness={0.24} metalness={0.45} />
      </mesh>
      <mesh position={[0, 0.272, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius * 0.9, 48]} />
        <meshStandardMaterial color={content} roughness={0.55} />
      </mesh>
      {swirl && (
        <mesh
          position={[0, 0.286, 0]}
          rotation={[-Math.PI / 2, 0, swirlRotation]}
        >
          <torusGeometry args={[radius * 0.43, radius * 0.045, 10, 40, Math.PI * 1.35]} />
          <meshStandardMaterial color={C.cream} roughness={0.45} />
        </mesh>
      )}
      {children}
    </group>
  );
}

function PaneerCube({
  position,
  rotation = [0, 0, 0],
  size = 0.19,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  size?: number;
}) {
  return (
    <mesh position={position} rotation={rotation}>
      <boxGeometry args={[size, size * 0.82, size]} />
      <meshStandardMaterial color={C.paneer} roughness={0.6} />
    </mesh>
  );
}

function Cilantro({ position }: { position: [number, number, number] }) {
  return (
    <mesh position={position} scale={[1.3, 0.55, 1]}>
      <sphereGeometry args={[0.055, 12, 10]} />
      <meshStandardMaterial color={C.greens} roughness={0.7} />
    </mesh>
  );
}

function Thali() {
  const group = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    const root = group.current;
    if (!root) return;
    const t = state.clock.elapsedTime;
    root.position.y = -0.08 + Math.sin(t * 0.85) * 0.07;
    const targetY = state.pointer.x * 0.42 + Math.sin(t * 0.28) * 0.06;
    const targetX = -state.pointer.y * 0.18 + 0.2;
    root.rotation.y = THREE.MathUtils.damp(root.rotation.y, targetY, 2.8, delta);
    root.rotation.x = THREE.MathUtils.damp(root.rotation.x, targetX, 2.8, delta);
  });

  return (
    <group ref={group} position={[0, -0.08, 0]}>
      {/* Plate */}
      <mesh>
        <cylinderGeometry args={[2.22, 2.04, 0.12, 80]} />
        <meshStandardMaterial color={C.plate} roughness={0.3} metalness={0.28} />
      </mesh>
      <mesh position={[0, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.12, 0.075, 20, 100]} />
        <meshStandardMaterial color={C.plateRim} roughness={0.26} metalness={0.42} />
      </mesh>
      <mesh position={[0, 0.072, 0]}>
        <cylinderGeometry args={[1.97, 1.97, 0.025, 80]} />
        <meshStandardMaterial color={C.plateInner} roughness={0.86} />
      </mesh>

      {/* Rice mound */}
      <group position={[-0.83, 0, 0.5]}>
        <mesh position={[0, 0.35, 0]} scale={[0.62, 0.29, 0.62]}>
          <sphereGeometry args={[1, 32, 24]} />
          <meshStandardMaterial color={C.rice} roughness={0.92} />
        </mesh>
        <mesh position={[0.2, 0.49, 0.2]} scale={[0.42, 0.16, 0.42]}>
          <sphereGeometry args={[1, 20, 14]} />
          <meshStandardMaterial color={C.riceShadow} roughness={0.95} />
        </mesh>
        {[
          [-0.26, 0.5, 0.16],
          [0.08, 0.6, 0.2],
          [0.34, 0.44, 0.1],
          [-0.06, 0.55, -0.16],
          [0.22, 0.47, -0.24],
          [-0.32, 0.43, -0.12],
          [-0.12, 0.64, 0.02],
          [0.42, 0.37, -0.06],
        ].map((position, index) => (
          <mesh
            key={index}
            position={position as [number, number, number]}
            rotation={[index * 0.6, index * 0.9, index * 0.3]}
            scale={[1.5, 0.55, 0.8]}
          >
            <sphereGeometry args={[0.048, 8, 6]} />
            <meshStandardMaterial color={C.rice} roughness={0.95} />
          </mesh>
        ))}
      </group>

      {/* Curry bowl with paneer */}
      <Bowl position={[0.56, 0.085, 0.46]} radius={0.68} content={C.curry} swirlRotation={0.4}>
        <PaneerCube position={[-0.25, 0.31, 0.12]} rotation={[0.25, 0.5, 0.1]} />
        <PaneerCube position={[0.16, 0.32, 0.28]} rotation={[-0.2, 0.9, 0.2]} />
        <PaneerCube position={[0.08, 0.31, -0.24]} rotation={[0.3, -0.3, 0.15]} />
        <PaneerCube position={[0.35, 0.3, -0.02]} rotation={[0.1, 0.2, -0.3]} size={0.17} />
        <PaneerCube position={[-0.02, 0.33, 0.02]} rotation={[0.2, 1.1, 0.2]} size={0.16} />
        <Cilantro position={[-0.2, 0.34, -0.22]} />
        <Cilantro position={[0.26, 0.35, 0.05]} />
        <Cilantro position={[0.02, 0.35, 0.36]} />
      </Bowl>

      {/* Dal bowl */}
      <Bowl position={[-0.2, 0.085, -0.82]} radius={0.54} content={C.dal} swirlRotation={-0.6}>
        <Cilantro position={[-0.16, 0.33, 0.08]} />
        <Cilantro position={[0.18, 0.33, -0.12]} />
      </Bowl>

      {/* Roti stack */}
      <group position={[0.93, 0.085, -0.74]}>
        {[
          { y: 0.028, rotation: 0.2, color: C.rotiDark },
          { y: 0.078, rotation: 1.05, color: C.roti },
          { y: 0.128, rotation: 0.5, color: C.roti },
        ].map((layer, index) => (
          <mesh key={index} position={[0, layer.y, 0]} rotation={[0, layer.rotation, 0]}>
            <cylinderGeometry args={[0.53, 0.53, 0.05, 48]} />
            <meshStandardMaterial color={layer.color} roughness={0.86} />
          </mesh>
        ))}
        <mesh position={[0, 0.102, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.525, 0.025, 10, 64]} />
          <meshStandardMaterial color={C.rotiDark} roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.156, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.525, 0.025, 10, 64]} />
          <meshStandardMaterial color={C.rotiDark} roughness={0.9} />
        </mesh>
        {[
          [-0.2, 0.5, 0.13],
          [0.16, 0.8, 0.1],
          [0.02, 0.2, 0.16],
          [0.26, 1.3, 0.1],
          [-0.1, 1.05, 0.09],
          [-0.3, 0.95, 0.11],
        ].map(([x, z, radius], index) => (
          <mesh
            key={index}
            position={[x, 0.157 + index * 0.0004, z]}
            rotation={[-Math.PI / 2, 0, index]}
          >
            <circleGeometry args={[radius * 0.55, 16]} />
            <meshStandardMaterial color={C.toast} roughness={0.95} />
          </mesh>
        ))}
      </group>

      {/* Salad bowl */}
      <Bowl position={[-1.2, 0.085, -0.72]} radius={0.37} content={C.greens} swirl={false}>
        {[
          [-0.14, 0.32, 0.08, C.tomato, 0.075],
          [0.1, 0.33, 0.12, C.lemon, 0.065],
          [0.12, 0.32, -0.1, C.greens, 0.08],
          [-0.08, 0.335, -0.15, C.tomato, 0.065],
          [0.0, 0.34, 0.0, C.paneer, 0.06],
        ].map(([x, y, z, color, radius], index) => (
          <mesh key={index} position={[x as number, y as number, z as number]}>
            <sphereGeometry args={[radius as number, 12, 10]} />
            <meshStandardMaterial color={color as string} roughness={0.65} />
          </mesh>
        ))}
      </Bowl>
    </group>
  );
}

function OrbitRings() {
  const group = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (group.current) group.current.rotation.z += delta * 0.07;
  });

  return (
    <group ref={group} position={[0, 0.05, 0]} rotation={[0.42, 0.18, 0.12]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.58, 0.011, 8, 140]} />
        <meshBasicMaterial color={C.ring} transparent opacity={0.5} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, Math.PI / 2.6]}>
        <torusGeometry args={[2.78, 0.007, 8, 140]} />
        <meshBasicMaterial color={C.ring} transparent opacity={0.28} />
      </mesh>
      <mesh position={[2.58, 0, 0]}>
        <sphereGeometry args={[0.07, 16, 12]} />
        <meshStandardMaterial color={C.ring} emissive={C.ring} emissiveIntensity={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[-2.58, 0, 0]}>
        <sphereGeometry args={[0.055, 16, 12]} />
        <meshStandardMaterial color={C.cream} roughness={0.4} />
      </mesh>
    </group>
  );
}

type BitKind = "tomato" | "lemon" | "paneer" | "leaf" | "chili";

interface FloatingBit {
  kind: BitKind;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
}

const BITS: FloatingBit[] = [
  { kind: "tomato", position: [2.25, 1.2, 0.4], rotation: [0.2, 0.4, 0], scale: 1 },
  { kind: "paneer", position: [-2.15, 0.95, 0.5], rotation: [0.4, 0.6, 0.2], scale: 0.95 },
  { kind: "leaf", position: [1.65, 1.85, -0.5], rotation: [0.3, 0.8, 0.2], scale: 1.2 },
  { kind: "lemon", position: [-1.55, 1.8, 0.2], rotation: [0.1, 0.3, 0.2], scale: 1.1 },
  { kind: "tomato", position: [0.55, 2.15, 0.1], rotation: [0.4, 0.2, 0.1], scale: 0.8 },
  { kind: "chili", position: [-2.45, 0.35, -0.1], rotation: [0.2, 0.5, 0.7], scale: 0.9 },
  { kind: "paneer", position: [2.05, 0.2, -0.3], rotation: [0.2, 0.9, 0.3], scale: 0.85 },
  { kind: "leaf", position: [-1.05, 2.2, -0.2], rotation: [0.5, 0.2, 0.2], scale: 1 },
  { kind: "lemon", position: [2.55, 1.75, 0.1], rotation: [0.3, 0.4, 0.1], scale: 0.8 },
  { kind: "tomato", position: [-2.3, 1.55, -0.35], rotation: [0.1, 0.7, 0.1], scale: 0.72 },
];

function BitShape({ bit }: { bit: FloatingBit }) {
  const body = (() => {
    switch (bit.kind) {
      case "tomato":
        return (
          <>
            <mesh>
              <sphereGeometry args={[0.15, 20, 16]} />
              <meshStandardMaterial color={C.tomato} roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.14, 0]} rotation={[0.2, 0, 0.2]}>
              <coneGeometry args={[0.055, 0.1, 5]} />
              <meshStandardMaterial color={C.greens} roughness={0.7} />
            </mesh>
          </>
        );
      case "lemon":
        return (
          <mesh scale={[1.25, 0.9, 0.9]}>
            <sphereGeometry args={[0.13, 20, 16]} />
            <meshStandardMaterial color={C.lemon} roughness={0.55} />
          </mesh>
        );
      case "paneer":
        return (
          <mesh>
            <boxGeometry args={[0.22, 0.18, 0.22]} />
            <meshStandardMaterial color={C.paneer} roughness={0.6} />
          </mesh>
        );
      case "chili":
        return (
          <mesh scale={[0.7, 0.7, 2.2]}>
            <sphereGeometry args={[0.065, 14, 12]} />
            <meshStandardMaterial color={C.tomato} roughness={0.4} />
          </mesh>
        );
      case "leaf":
      default:
        return (
          <mesh scale={[1.25, 0.45, 0.85]}>
            <sphereGeometry args={[0.14, 18, 12]} />
            <meshStandardMaterial color={C.greens} roughness={0.65} />
          </mesh>
        );
    }
  })();

  return (
    <group position={bit.position} rotation={bit.rotation} scale={bit.scale}>
      {body}
    </group>
  );
}

function FloatingBits() {
  const group = useRef<THREE.Group>(null);
  const bitData = useMemo(() => BITS, []);

  useFrame((state, delta) => {
    const root = group.current;
    if (!root) return;
    root.rotation.y += delta * 0.12;
    root.position.y = Math.sin(state.clock.elapsedTime * 0.7) * 0.06 + 0.08;
  });

  return (
    <group ref={group} position={[0, 0.08, 0]}>
      {bitData.map((bit, index) => (
        <group key={index} rotation={[0, index * 0.25, 0]}>
          <BitShape bit={bit} />
        </group>
      ))}
    </group>
  );
}

/**
 * Pull the camera back on narrow/tall canvases so the whole plate and its
 * orbit rings stay inside the hero card at every viewport size.
 */
function FitCamera() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const fitAspect = 1.22;
    const pullback = aspect < fitAspect ? fitAspect / aspect : 1;
    camera.position.set(0, 0.18 + (3.05 - 0.18) * pullback, 7.5 * pullback);
    camera.lookAt(0, 0.18, 0);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);

  return null;
}

function SoftGlow() {
  return (
    <mesh position={[0, -0.17, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[2.65, 64]} />
      <meshBasicMaterial color={C.ring} transparent opacity={0.12} />
    </mesh>
  );
}

export interface ThaliSceneProps {
  reducedMotion?: boolean;
}

/**
 * Decorative interactive 3D thali: a levitating plate with stylised rice,
 * curry, dal, rotis and orbiting ingredients. It leans toward the pointer and
 * freezes to a single frame when the visitor prefers reduced motion.
 */
export default function ThaliScene({ reducedMotion = false }: ThaliSceneProps) {
  return (
    <div
      role="img"
      aria-label="3D illustration of a levitating Indian thali with rice, paneer curry, dal, rotis and fresh salad, surrounded by orbiting ingredients."
      className="absolute inset-0"
    >
      <Canvas
        frameloop={reducedMotion ? "demand" : "always"}
        dpr={[1, 1.75]}
        camera={{ position: [0, 3.05, 7.5], fov: 36 }}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
        onCreated={({ camera, gl }) => {
          camera.lookAt(0, 0.18, 0);
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.08;
        }}
        style={{ width: "100%", height: "100%" }}
      >
        <FitCamera />
        <ambientLight intensity={0.85} />
        <hemisphereLight args={["#fff6ea", "#9a4a1f", 1.1]} />
        <directionalLight position={[4.5, 6.5, 5]} intensity={2.5} color="#fff2df" />
        <directionalLight position={[-4, 3, 4]} intensity={0.8} color="#ffd3ad" />
        <pointLight position={[2, 1.4, 3]} intensity={22} distance={9} color="#ff9c54" />
        <SoftGlow />
        <OrbitRings />
        <Thali />
        <FloatingBits />
      </Canvas>
    </div>
  );
}
