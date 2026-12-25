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

// 글자 폭 어림 (1 = 글자 크기): 한글 0.88, 숫자 0.62 …
export const emWidth = (x: string) => [...x].reduce((n, c) => n + (/[가-힣]/.test(c) ? 0.88 : /[0-9]/.test(c) ? 0.62 : /\s/.test(c) ? 0.26 : /[.,'"‘’“”!·]/.test(c) ? 0.3 : /[A-Z%MW]/.test(c) ? 0.74 : 0.6), 0);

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

export const EXIT = 0.1; // 3D 장면이 빠지는 시간(초). 짧게 잡아 빈 화면이 스치지 않게 한다. 사진·영상은 바로 바뀐다

// 장면 글자의 움직임: 첫 장면은 0초에 이미 다 나와 있어야 한다 (넘기는 사람은 첫 화면만 본다)
export const settled = (first: boolean, lt: number) => (first ? lt + 9 : lt);

// 반전(beat: "twist")이 시작하는 때. 없으면 null
export function twistAt(p: {scenes: {start: number; beat?: string; cut?: boolean}[]}): number | null {
  const k = p.scenes.findIndex((s, i) => i > 0 && s.beat === "twist" && !s.cut);
  return k < 0 ? null : p.scenes[k].start;
}
// 장면이 빠지는 정도 (0 그대로, 1 다 빠짐). 마지막 장면과 반전 바로 앞 장면은 빠지지 않고 멎어 있는다
export function leaving(p: {scenes: {start: number; end: number; beat?: string; cut?: boolean}[]}, i: number, t: number, end: number) {
  const next = p.scenes[i + 1];
  return !next || (next.beat === "twist" && !next.cut) ? 0 : easeIn(prog(t, end - EXIT, EXIT));
}
// 반전 장면은 나타나는 동작을 건너뛰고 거의 다 나온 모습으로 시작한다 (쿵 하는 순간 바로 보이게)
export const leadOf = (s: {beat?: string; cut?: boolean}) => (s.beat === "twist" && !s.cut ? 0.35 : 0);
// 휴대폰 알림이 뜨는 때: 보통 0.55초마다, 짧은 장면이면 더 촘촘히
export const alertAt = (k: number, n: number, dur: number) => 0.45 + k * Math.min(0.55, Math.max(0.28, (dur - 1.1) / Math.max(1, n)));
export const HUSH = 0.4; // 반전 직전에 음악이 끊기고 화면이 어두워지는 시간 (tts.py의 TWIST_GAP보다 조금 짧게)
