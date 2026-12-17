// map 장면: 나라 모양 3D 지도 위로 돈·물건·사람·데이터가 빛줄기로 오간다.
// 지도 데이터: Natural Earth 1:50m (퍼블릭 도메인) → scripts/video/make_map.py로 줄인 mapdata.json
import {useThree} from "@react-three/fiber";
import React, {useLayoutEffect, useMemo} from "react";
import * as THREE from "three";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {back, clamp, easeInOut, easeOut, lerp, prog} from "../anim";
import {Theme} from "../theme";
import type {GeoAt, MapFlow, Scene} from "../types";
import data from "./mapdata.json";
import {glowTexture, textTexture} from "./textures";

type Country = {c: string; n: string; e: string; l: [number, number]; p: number[][][]};
const COUNTRIES = (data as unknown as {countries: Country[]}).countries;
const BY_CODE = new Map(COUNTRIES.map((c) => [c.c, c]));

const ALIAS: Record<string, string> = {
  한국: "KOR", 남한: "KOR", 대한민국: "KOR", 북한: "PRK", 미국: "USA", 중국: "CHN", 일본: "JPN", 대만: "TWN", 영국: "GBR",
  러시아: "RUS", 독일: "DEU", 프랑스: "FRA", 인도: "IND", 베트남: "VNM", 사우디: "SAU", 사우디아라비아: "SAU", 홍콩: "HKG",
  유럽: "DEU", EU: "DEU", 튀르키예: "TUR", 터키: "TUR", 호주: "AUS", 캐나다: "CAN", 멕시코: "MEX", 브라질: "BRA",
};

export function findCountry(q: string): Country | undefined {
  const k = q.trim();
  const code = ALIAS[k] ?? k.toUpperCase();
  return BY_CODE.get(code) ?? COUNTRIES.find((c) => c.n === k || c.e.toLowerCase() === k.toLowerCase());
}

const REGIONS: Record<string, {c: [number, number]; span: number}> = {
  world: {c: [15, 22], span: 300},
  asia: {c: [110, 30], span: 75},
  east_asia: {c: [125, 34], span: 36},
  korea: {c: [127.6, 36.4], span: 11},
  europe: {c: [12, 50], span: 42},
  americas: {c: [-85, 15], span: 110},
  us: {c: [-97, 39], span: 58},
  middle_east: {c: [47, 27], span: 40},
};

const mercY = (lat: number) => (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (clamp(lat, -80, 84) * Math.PI) / 360));
const wrapLon = (lon: number, c: number) => lon - 360 * Math.round((lon - c) / 360);

type Geo = {lon: number; lat: number; name: string};
function geo(at: GeoAt | undefined, name?: string): Geo | null {
  if (!at) return null;
  if (Array.isArray(at)) return {lon: at[0], lat: at[1], name: name ?? ""};
  const c = findCountry(at);
  if (!c) return null;
  return {lon: c.l[0], lat: c.l[1], name: name ?? c.n};
}

export function mapFlowTimes(scene: Scene, n: number) {
  const span = scene.speech_end - scene.start;
  return Array.from({length: n}, (_, i) => 1.1 + (i * Math.max(0.8, span - 2.2)) / Math.max(1, n));
}

const FLOW_DRAW = 0.9;
const FIT_W = 2.5;
const FIT_D = 3.3;
const TOP = 0.07; // 나라 판 두께

// 지도 틀: 보여 줄 범위(가운데 경도·메르카토르 y, 축척)
function framing(v: Scene["visual"], pts: Geo[]) {
  const preset = v.region ? REGIONS[v.region] : undefined;
  let cLon: number;
  if (preset && !pts.length) cLon = preset.c[0];
  else if (pts.length) {
    // 경도는 원 위의 평균 (태평양 건너는 흐름)
    const a = pts.reduce((s, p) => s + Math.sin((p.lon * Math.PI) / 180), 0);
    const b = pts.reduce((s, p) => s + Math.cos((p.lon * Math.PI) / 180), 0);
    cLon = (Math.atan2(a, b) * 180) / Math.PI;
  } else cLon = REGIONS.world.c[0];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) {
    const x = wrapLon(p.lon, cLon);
    const y = mercY(p.lat);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  let cx: number, cy: number, w: number, h: number;
  if (preset) {
    cx = preset.c[0]; cy = mercY(preset.c[1]); w = preset.span; h = preset.span * 0.8;
    if (pts.length) {
      // 정해 둔 지역 안에 점이 다 들어오게 넓힌다
      cx = (Math.min(x0, cx - w / 2) + Math.max(x1, cx + w / 2)) / 2;
      w = Math.max(w, (x1 - x0) * 1.5);
      cy = (y0 + y1) / 2 || cy;
      h = Math.max(h, (y1 - y0) * 1.6);
    }
    cLon = cx;
  } else if (pts.length) {
    cx = (x0 + x1) / 2; cy = (y0 + y1) / 2;
    w = Math.max(12, (x1 - x0) * 1.35); h = Math.max(10, (y1 - y0) * 1.5);
  } else {
    cx = REGIONS.world.c[0]; cy = mercY(REGIONS.world.c[1]); w = REGIONS.world.span; h = 160;
  }
  // 세로 화면: 가로 2.5칸, 앞뒤 3.3칸 안에 다 들어오게
  const s = Math.min(FIT_W / w, FIT_D / h);
  return {cLon, cx, cy, s};
}

function project(lon: number, lat: number, f: ReturnType<typeof framing>) {
  return new THREE.Vector3((wrapLon(lon, f.cLon) - f.cx) * f.s, TOP, -(mercY(lat) - f.cy) * f.s);
}

// 나라 하나 → 두께 있는 판 + 윗면 테두리 점들
// split: 강조 나라에서 작은 섬(가장 큰 조각의 3% 미만)은 솟지 않게 small로 따로 돌려준다
function countryGeometry(c: Country, f: ReturnType<typeof framing>, keep: (x: number, y: number) => boolean, split = false) {
  const geos: THREE.BufferGeometry[] = [];
  const smalls: THREE.BufferGeometry[] = [];
  const edges: number[] = [];
  const area = (r: number[]) => {
    let a = 0;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      a += r[i] * mercY(r[j + 1]) - r[j] * mercY(r[i + 1]);
    }
    return Math.abs(a) / 2;
  };
  const areas = c.p.map((poly) => area(poly[0]));
  const big = Math.max(...areas, 0);
  c.p.forEach((poly, pi) => {
    const tiny = split && areas[pi] < big * 0.03;
    const outer = poly[0];
    // 다각형 무게중심 경도로 감싸기 (날짜변경선 건너편 조각)
    let mx = 0;
    for (let i = 0; i < outer.length; i += 2) mx += outer[i];
    mx /= outer.length / 2;
    const shift = wrapLon(mx, f.cLon) - mx;
    const toXY = (r: number[]) => {
      const out: THREE.Vector2[] = [];
      for (let i = 0; i < r.length; i += 2) out.push(new THREE.Vector2((r[i] + shift - f.cx) * f.s, (mercY(r[i + 1]) - f.cy) * f.s));
      return out;
    };
    const o = toXY(outer);
    let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
    for (const p of o) { bx0 = Math.min(bx0, p.x); bx1 = Math.max(bx1, p.x); by0 = Math.min(by0, p.y); by1 = Math.max(by1, p.y); }
    if (!keep(bx0, by0) && !keep(bx1, by1) && !keep(bx0, by1) && !keep(bx1, by0) && !(bx0 < -9 && bx1 > 9)) return;
    const shape = new THREE.Shape(o);
    for (const hole of poly.slice(1)) shape.holes.push(new THREE.Path(toXY(hole)));
    const g = new THREE.ExtrudeGeometry(shape, {depth: TOP, bevelEnabled: false, curveSegments: 1});
    g.rotateX(-Math.PI / 2);
    (tiny ? smalls : geos).push(g.toNonIndexed());
    g.dispose();
    if (split && !tiny) return;
    for (let i = 0; i < o.length; i++) {
      const a = o[i], b = o[(i + 1) % o.length];
      edges.push(a.x, TOP + 0.002, -a.y, b.x, TOP + 0.002, -b.y);
    }
  });
  return {geo: geos.length ? mergeGeometries(geos) : null, small: smalls.length ? mergeGeometries(smalls) : null, edges};
}

function dotTexture(color: string, bg: string | null) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, 64, 64);
  }
  g.fillStyle = color;
  g.beginPath();
  g.arc(32, 32, bg ? 2.4 : 3.2, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(150, 150);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const Label: React.FC<{text: string; pos: THREE.Vector3; theme: Theme; on: number; accent?: boolean; scale?: number}> = ({text, pos, theme, on, accent, scale = 1}) => {
  const w = Math.max(320, 70 + text.length * 62);
  const map = useMemo(
    () =>
      textTexture([text], {
        w, h: 128, size: 72, weight: 900,
        color: accent ? (theme.dark ? "#0B0D18" : "#FFFFFF") : theme.dark ? "#FFFFFF" : "#1F1A2E",
        bg: accent ? theme.accent : theme.dark ? "rgba(8,12,28,0.86)" : "rgba(255,255,255,0.94)",
        radius: 30, padX: 30,
      }),
    [text, theme, accent, w],
  );
  const s = 0.17 * scale * back(on, 1.6);
  if (on <= 0) return null;
  return (
    <sprite position={pos} scale={[(s * w) / 128, s, 1]} renderOrder={10}>
      <spriteMaterial map={map} transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
};

const Pulse: React.FC<{pos: THREE.Vector3; color: string; lt: number; on: number}> = ({pos, color, lt, on}) => {
  const rings = [0, 1].map((k) => {
    const ph = ((lt * 0.9 + k * 0.5) % 1 + 1) % 1;
    return (
      <mesh key={k} position={[pos.x, TOP + 0.01, pos.z]} rotation={[-Math.PI / 2, 0, 0]} scale={0.03 + ph * 0.2}>
        <ringGeometry args={[0.8, 1, 40]} />
        <meshBasicMaterial color={color} transparent opacity={(1 - ph) * 0.8 * on} depthWrite={false} toneMapped={false} />
      </mesh>
    );
  });
  return (
    <group>
      {rings}
      <mesh position={[pos.x, TOP + 0.05, pos.z]} scale={on}>
        <sphereGeometry args={[0.035, 20, 20]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
    </group>
  );
};

// 흐름 하나: 빛나는 호가 그려지고 그 위로 동전·상자·사람·빛 알갱이가 지나간다
const Flow: React.FC<{a: THREE.Vector3; b: THREE.Vector3; flow: MapFlow; theme: Theme; lt: number; at: number; label: THREE.Vector3 | null}> = ({a, b, flow, theme, lt, at, label}) => {
  const curve = useMemo(() => {
    const d = a.distanceTo(b);
    const mid = a.clone().lerp(b, 0.5);
    mid.y = TOP + clamp(0.18 + d * 0.32, 0.25, 1.1);
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  }, [a, b]);
  const seg = 80;
  const tube = useMemo(() => new THREE.TubeGeometry(curve, seg, 0.016, 8, false), [curve]);
  const halo = useMemo(() => new THREE.TubeGeometry(curve, seg, 0.045, 8, false), [curve]);
  const spark = useMemo(() => glowTexture(theme.accent), [theme.accent]);
  const p = easeInOut(prog(lt, at, FLOW_DRAW));
  const n = Math.floor(p * seg) * 8 * 6;
  tube.setDrawRange(0, n);
  halo.setDrawRange(0, n);
  const head = curve.getPoint(Math.max(0.001, p));
  const kind = flow.kind ?? "money";
  const travel = lt - at - FLOW_DRAW * 0.6;
  const items = [];
  if (travel > 0) {
    const N = 7;
    for (let k = 0; k < N; k++) {
      const u = (k / N + travel * 0.32) % 1;
      const pt = curve.getPoint(u);
      const s = Math.sin(u * Math.PI) ** 0.5 * clamp(travel * 2);
      const rot: [number, number, number] = [travel * 3 + k, travel * 2 + k * 2, 0];
      items.push(
        <group key={k} position={pt} scale={s} rotation={rot}>
          {kind === "money" ? (
            <mesh>
              <cylinderGeometry args={[0.05, 0.05, 0.015, 24]} />
              <meshStandardMaterial color="#F2B92B" metalness={0.8} roughness={0.25} emissive="#7A5200" emissiveIntensity={0.4} />
            </mesh>
          ) : kind === "goods" ? (
            <mesh>
              <boxGeometry args={[0.075, 0.055, 0.055]} />
              <meshStandardMaterial color="#C98B4A" roughness={0.6} />
            </mesh>
          ) : kind === "people" ? (
            <group rotation={[-rot[0], -rot[1], 0]}>
              <mesh position={[0, 0.02, 0]}>
                <capsuleGeometry args={[0.024, 0.04, 6, 12]} />
                <meshStandardMaterial color={theme.accent} roughness={0.4} />
              </mesh>
              <mesh position={[0, 0.075, 0]}>
                <sphereGeometry args={[0.024, 16, 16]} />
                <meshStandardMaterial color="#FFE0C2" roughness={0.5} />
              </mesh>
            </group>
          ) : (
            <sprite scale={[0.14, 0.14, 1]}>
              <spriteMaterial map={spark} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </sprite>
          )}
        </group>,
      );
    }
  }
  return (
    <group>
      <mesh geometry={halo}>
        <meshBasicMaterial color={theme.accent} transparent opacity={theme.dark ? 0.22 : 0.18} depthWrite={false} toneMapped={false} blending={theme.dark ? THREE.AdditiveBlending : THREE.NormalBlending} />
      </mesh>
      <mesh geometry={tube}>
        <meshBasicMaterial color={theme.dark ? "#FFFFFF" : theme.accent} toneMapped={false} />
      </mesh>
      {p > 0 && p < 1 && (
        <sprite position={head} scale={[0.3, 0.3, 1]}>
          <spriteMaterial map={spark} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </sprite>
      )}
      {items}
      {flow.text && label && <Label text={flow.text} pos={label} theme={theme} on={prog(lt, at + FLOW_DRAW * 0.7, 0.35)} accent scale={1.05} />}
    </group>
  );
};

export const MapStage: React.FC<{scene: Scene; theme: Theme; lt: number; t: number}> = ({scene, theme, lt}) => {
  const v = scene.visual;
  const {camera} = useThree();
  const flows = (v.flows ?? []).slice(0, 3);
  const places = (v.places ?? []).slice(0, 5);
  const hiCodes = (v.countries ?? []).slice(0, 6).map((q) => findCountry(q)?.c).filter((x): x is string => !!x);
  const key = JSON.stringify([v.region, flows, places, v.countries]);

  const built = useMemo(() => {
    const pts: Geo[] = [];
    for (const f of flows) for (const g of [geo(f.from), geo(f.to)]) if (g) pts.push(g);
    for (const pl of places) { const g = geo(pl.at, pl.name); if (g) pts.push(g); }
    for (const c of hiCodes) { const g = geo(c); if (g) pts.push(g); }
    const fr = framing(v, pts);
    const keep = (x: number, y: number) => Math.abs(x) < 9.5 && Math.abs(y) < 8;
    const baseGeos: THREE.BufferGeometry[] = [];
    const hi: {code: string; geo: THREE.BufferGeometry}[] = [];
    const edges: number[] = [];
    for (const c of COUNTRIES) {
      if (c.c === "ATA" && !hiCodes.includes("ATA")) continue; // 남극은 화면만 차지해서 뺀다
      const isHi = hiCodes.includes(c.c);
      const r = countryGeometry(c, fr, keep, isHi);
      if (r.small) baseGeos.push(r.small);
      for (const x of isHi ? r.edges : []) edges.push(x);
      if (!r.geo) continue;
      if (isHi) hi.push({code: c.c, geo: r.geo});
      else {
        baseGeos.push(r.geo);
        for (const x of r.edges) edges.push(x);
      }
    }
    const base = baseGeos.length ? mergeGeometries(baseGeos) : null;
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute("position", new THREE.Float32BufferAttribute(edges, 3));
    const flowPts = flows.map((f) => {
      const a = geo(f.from), b = geo(f.to);
      return a && b ? {a: project(a.lon, a.lat, fr), b: project(b.lon, b.lat, fr), f} : null;
    });
    const placePts = places.map((pl) => {
      const g = geo(pl.at, pl.name);
      return g ? {pos: project(g.lon, g.lat, fr), name: g.name} : null;
    });
    // 흐름 끝점에도 이름표 (따로 places가 없을 때)
    if (!places.length) {
      const seen = new Set<string>();
      for (const f of flows) for (const at of [f.from, f.to]) {
        const g = geo(at);
        if (g && !seen.has(g.name)) { seen.add(g.name); placePts.push({pos: project(g.lon, g.lat, fr), name: g.name}); }
      }
    }
    // 이름표 자리: 흐름 글자를 먼저 놓고, 나라 이름은 겹치지 않는 쪽으로
    const taken: THREE.Vector3[] = [];
    const free = (q: THREE.Vector3) => taken.every((o) => Math.abs(o.x - q.x) > 0.42 || Math.abs(o.y - q.y) + Math.abs(o.z - q.z) * 0.7 > 0.13);
    const flowLabels = flowPts.map((fp, i) => {
      if (!fp) return null;
      const d = fp.a.distanceTo(fp.b);
      const mid = fp.a.clone().lerp(fp.b, 0.5);
      mid.y = TOP + clamp(0.18 + d * 0.32, 0.25, 1.1);
      const curve = new THREE.QuadraticBezierCurve3(fp.a, mid, fp.b);
      let q = curve.getPoint([0.5, 0.62, 0.38][i] ?? 0.5).add(new THREE.Vector3(0, 0.12, 0));
      for (let k = 0; k < 6 && !free(q); k++) q = q.clone().add(new THREE.Vector3(0, 0.15, 0));
      taken.push(q);
      return q;
    });
    const placeLabels = placePts.map((pp) => {
      if (!pp) return null;
      const opts = [new THREE.Vector3(0, 0.17, 0), new THREE.Vector3(0, -0.02, 0.2), new THREE.Vector3(0.36, 0.1, 0), new THREE.Vector3(-0.36, 0.1, 0)];
      let q = pp.pos.clone().add(opts[0]);
      for (const o of opts) {
        const c = pp.pos.clone().add(o);
        if (free(c)) { q = c; break; }
      }
      taken.push(q);
      return q;
    });
    return {fr, base, hi, edgeGeo, flowPts, placePts, flowLabels, placeLabels};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const dots = useMemo(() => dotTexture(theme.dark ? theme.accent + "40" : "#B5CCF2", theme.dark ? null : "#D6E6FF"), [theme]);

  // 카메라: 높고 멀리서 비스듬히 → 지도 위로 내려앉으며 천천히 돈다
  const fly = easeInOut(prog(lt, 0, 1.9));
  useLayoutEffect(() => {
    const ang = lerp(-0.55, 0, fly) + Math.sin(lt * 0.25) * 0.06;
    const dist = lerp(15, 7.6, fly) - Math.min(lt, 8) * 0.06;
    const height = lerp(13, 6.3, fly);
    const target = new THREE.Vector3(0, 0, 0.55);
    camera.position.set(target.x + Math.sin(ang) * dist * 0.75, height, target.z + Math.cos(ang) * dist * 0.75);
    camera.lookAt(target);
  }, [camera, fly, lt]);

  const land = theme.dark ? "#1A2440" : "#FFF9F0";
  const edge = theme.dark ? theme.accent : "#8D9CC0";
  const flowTimes = mapFlowTimes(scene, built.flowPts.length);
  return (
    <group>
      {/* 바다: 점 무늬 판 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
        <planeGeometry args={[40, 40]} />
        <meshBasicMaterial map={dots} transparent={theme.dark} toneMapped={false} />
      </mesh>
      {built.base && (
        <mesh geometry={built.base} receiveShadow>
          <meshStandardMaterial color={land} roughness={theme.dark ? 0.55 : 0.8} metalness={theme.dark ? 0.3 : 0} />
        </mesh>
      )}
      <lineSegments geometry={built.edgeGeo}>
        <lineBasicMaterial color={edge} transparent opacity={theme.dark ? 0.55 : 0.8} toneMapped={false} />
      </lineSegments>
      {built.hi.map((h, i) => {
        const r = easeOut(prog(lt, 0.5 + i * 0.12, 0.7));
        return (
          <group key={h.code} position={[0, r * 0.16, 0]} scale={[1, 1 + r * 2.2, 1]}>
            <mesh geometry={h.geo} castShadow>
              <meshStandardMaterial color={theme.accent} emissive={theme.accent} emissiveIntensity={theme.dark ? 0.55 * r : 0.3 * r} roughness={0.35} metalness={theme.dark ? 0.2 : 0} />
            </mesh>
          </group>
        );
      })}
      {built.placePts.map((pp, i) =>
        pp ? (
          <group key={i}>
            <Pulse pos={pp.pos} color={theme.dark ? "#FFFFFF" : theme.accent} lt={lt + i * 0.3} on={easeOut(prog(lt, 0.7 + i * 0.15, 0.4))} />
            <Label text={pp.name} pos={built.placeLabels[i] ?? pp.pos} theme={theme} on={prog(lt, 0.75 + i * 0.15, 0.35)} scale={0.85} />
          </group>
        ) : null,
      )}
      {built.flowPts.map((fp, i) => (fp ? <Flow key={i} a={fp.a} b={fp.b} flow={fp.f} theme={theme} lt={lt} at={flowTimes[i]} label={built.flowLabels[i]} /> : null))}
      <directionalLight position={[2, 6, 4]} intensity={theme.dark ? 1.2 : 1.6} />
    </group>
  );
};
