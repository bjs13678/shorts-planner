// 시간(초) 기반 애니메이션 도우미. 모든 움직임은 프레임 시각에서 계산한다 (실시간 시계 없음).

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const prog = (t: number, start: number, dur: number) => clamp((t - start) / dur);
export const easeOut = (p: number) => 1 - Math.pow(1 - clamp(p), 3);
export const easeIn = (p: number) => Math.pow(clamp(p), 3);
export const easeInOut = (p: number) => {
  p = clamp(p);
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
};
// 살짝 넘쳤다가 돌아오는 움직임
export const back = (p: number, s = 1.8) => {
  p = clamp(p) - 1;
  return 1 + (s + 1) * p * p * p + s * p * p;
};
// 감쇠 진동 (스프링 느낌): 0 → 1
export const spring = (t: number, freq = 2.2, decay = 5) => {
  if (t <= 0) return 0;
  return 1 - Math.exp(-decay * t) * Math.cos(2 * Math.PI * freq * t);
};
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

// 결정적 의사난수 (같은 입력 → 같은 값)
export const rand = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export type SceneClock = {lt: number; dur: number; out: number; t: number};

export function sceneRange(scenes: {start: number; end: number}[], i: number, duration: number) {
  const start = i === 0 ? 0 : scenes[i].start;
  const end = i === scenes.length - 1 ? duration : scenes[i].end;
  return {start, end};
}

export function sceneAt(scenes: {start: number; end: number}[], t: number, duration: number) {
  for (let i = scenes.length - 1; i >= 0; i--) {
    if (t >= sceneRange(scenes, i, duration).start) return i;
  }
  return 0;
}

export const EXIT = 0.3; // 장면이 빠지는 시간(초)
