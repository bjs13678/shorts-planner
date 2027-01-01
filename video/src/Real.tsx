// 실제 자료 장면: 사진(photo)·영상(clip)은 3D 위·글자 아래 층(MediaLayer)에, 기사 인용(source)·발언(quote)·데이터 그래프(chart)는 글자 층(RealText)에 그린다.
// 사진·영상은 scripts/video/assets.py가 이용 조건을 확인하고 내려받은 것만 쓴다 (media). 출처는 화면 구석에 늘 적는다.
import React from "react";
import {AbsoluteFill, Img, interpolate, Loop, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig} from "remotion";
import {back, clamp, easeInOut, easeOut, emWidth, prog, sceneRange, settled} from "./anim";
import {FONT} from "./fonts";
import {Theme, trendColor} from "./theme";
import {MARK_LOW, MarkView, markTimes, marksOf, points} from "./Marks";
import {ScreenCard, screenKind, screenMoves} from "./Screens";
import type {Media, Scene, ShortProps, Visual} from "./types";

const W = 1080;
const base: React.CSSProperties = {fontFamily: FONT, position: "absolute", letterSpacing: "-0.02em", wordBreak: "keep-all"};
export const MEDIA_SCENES = ["photo", "clip"];
// 글자·숫자·카드 뒤에 실제 사진을 깔 수 있는 장면 (발언은 말한 사람 얼굴이 화면을 채운다)
export const BG_SCENES = ["source", "quote", "stat", "headline", "message", "hook"];
export const hasMedia = (v: Visual) => !!v.media && (MEDIA_SCENES.includes(v.type) || BG_SCENES.includes(v.type));
export const REAL_SCENES = ["photo", "clip", "source", "quote", "chart", "screen"];

// ---------- 사진·영상 층 ----------
// 큰 제목 띠(맨 위) 바로 아래부터 화면 폭을 가득 채운다. 세로 자료는 화면 끝까지, 가로·정사각 자료는 창(HEAD_END~WIN_END)을 채우고 그 아래는 검은 바탕.

export const HEAD_END = 404; // 제목 띠가 끝나고 그림이 시작하는 곳
const WIN_END = 1500;

const Frame: React.FC<{m: Media; style: React.CSSProperties; rate?: number; from?: number}> = ({m, style, rate = 1, from = 0}) =>
  m.kind === "video" ? (
    <OffthreadVideo src={staticFile(m.file)} muted playbackRate={rate} startFrom={from} style={{...style, objectFit: "cover"}} />
  ) : (
    <Img src={staticFile(m.file)} style={{...style, objectFit: "cover"}} />
  );

// 그림의 움직임: 장면마다 다르게 (다가가기, 물러나기, 옆으로 훑기). 짧은 장면에서도 눈에 띄게
const MOVES: Array<(k: number) => [number, number]> = [
  (k) => [1.03 + 0.11 * k, 0],
  (k) => [1.1, 34 - 68 * k],
  (k) => [1.15 - 0.11 * k, 0],
  (k) => [1.1, -34 + 68 * k],
];

// 우리 3D 영상은 장면 길이에 맞춰 빠르기를 조금 바꾼다. 짧은 장면이면 사건이 일어나는 때(hit)가 들어오게 앞을 건너뛴다
export function cinePlay(m: Media, dur: number) {
  if (!m.cine) return {rate: 1, skip: 0};
  const full = Math.max(0.5, (m.duration ?? 6) - 0.07);
  const rate = clamp(full / Math.max(0.5, dur), 0.5, m.hit !== undefined ? 1 : 1.35);
  return {rate, skip: clamp((m.hit ?? 0) - 0.42 * dur * rate, 0, Math.max(0, full - dur * rate))};
}

const MediaScene: React.FC<{s: Scene; v: Visual; theme: Theme; dur: number; index: number}> = ({s, v, theme, dur, index}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lt = frame / fps;
  const m = v.media!;
  const first = index === 0;
  const known = m.w > 0 && m.h > 0;
  const tall = !known || m.h / m.w >= 1.25;
  // 우리 3D 영상은 화면 전체(1080×1920)로 구도를 잡아 만들었으니 맨 위부터 그대로 깔고 제목 띠로 덮는다
  const top = m.cine ? 0 : HEAD_END;
  const H = (tall ? 1920 : WIN_END) - top;
  const [fx, fy] = v.focus ?? [0.5, tall ? 0.4 : 0.42];
  const k = prog(lt, 0, Math.max(1, dur));
  const [zoom, pan] = m.cine ? [1, 0] : MOVES[index % MOVES.length](k);
  const snap = 0.05 * (1 - easeOut(prog(lt, 0, 0.2))); // 바뀌는 순간 탁 다가왔다 멈춘다
  const {rate, skip} = cinePlay(m, dur);
  const dy = m.cine && m.shift ? interpolate(skip + lt * rate, m.shift.map((p) => p[0]), m.shift.map((p) => p[1]), {easing: easeInOut, extrapolateLeft: "clamp", extrapolateRight: "clamp"}) : 0;
  const loopFrames = m.kind === "video" && m.duration && !m.cine ? Math.max(30, Math.floor(m.duration * fps) - 2) : 0;
  // 자료를 창에 꽉 채운다 (넘치는 쪽은 focus를 중심으로 자름). 표시(mark)는 자료 안의 자리로 찍어 함께 움직인다
  // 옆으로 아주 긴 사진을 꽉 채우면 한 귀퉁이만 커다랗게 보여 무엇인지 모른다 → 덜 키우고 남는 위아래에는 같은 사진을 흐리게 깐다
  const wide = known && m.kind !== "video" && m.w / m.h > 1.8;
  const sc = wide ? W / (0.66 * m.w) : known ? Math.max(W / m.w, H / m.h) : 1;
  const [dw, dh] = known ? [m.w * sc, m.h * sc] : [W, H];
  const up = dh < H ? (H - dh) * 0.4 : -(dh - H) * fy;
  // 동그라미·화살표가 짚는 자리가 잘려 나가면 그 자리가 보일 만큼만 옆으로 옮겨 자른다
  const spot = MEDIA_SCENES.includes(v.type) ? marksOf(v).find((mk) => points(mk) && mk.at) : undefined;
  const plain = -(dw - W) * fx;
  const left = spot ? clamp(clamp(plain, W * 0.2 - spot.at![0] * dw, W * 0.8 - spot.at![0] * dw), Math.min(0, W - dw), 0) : plain;
  // 다가가거나 옆으로 훑는 동안에도 창 안에 남는 범위 (표시가 가장자리에서 잘리지 않게)
  const ends = m.cine ? [[1, 0]] : [0, 1].map((q) => MOVES[index % MOVES.length](q));
  const keep = (d: number, pad: number) => d - (d - pad) / Math.max(...ends.map((e) => e[0]));
  const side = 16 + Math.max(...ends.map((e) => Math.abs(e[1])));
  const span: [number, number] = [keep(fx * W, side), W - keep((1 - fx) * W, side)];
  const high = fy * H - (fy * H - (HEAD_END - top) - 12) / Math.max(...ends.map((e) => e[0]));
  const style: React.CSSProperties = {position: "absolute", left, top: up, width: dw, height: dh, maxWidth: "none"};
  const times = markTimes(s, first);
  const tag = tagEnd(v);
  return (
    <AbsoluteFill style={{background: "#000"}}>
      <div style={{position: "absolute", left: 0, top, width: W, height: H, overflow: "hidden"}}>
        {wide && dh < H && <Img src={staticFile(m.file)} style={{position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "blur(38px) brightness(0.5)", transform: "scale(1.2)"}} />}
        <div style={{position: "absolute", inset: 0, transform: `translate(${pan}px, ${dy}px) scale(${zoom + snap})`, transformOrigin: `${fx * 100}% ${fy * 100}%`}}>
          {loopFrames && loopFrames < dur * fps ? (
            <Loop durationInFrames={loopFrames}>
              <Frame m={m} style={style} />
            </Loop>
          ) : (
            <Frame m={m} style={style} rate={rate} from={Math.round(skip * fps)} />
          )}
          {MEDIA_SCENES.includes(v.type) && marksOf(v).map((mk, i) => (
            <MarkView key={i} m={mk} x={left + (mk.at?.[0] ?? fx) * dw} y={up + (mk.at?.[1] ?? fy) * dh} w={W} lt={lt} at={times[i]} low={MARK_LOW - top} high={high} span={span} tag={tag && [tag[0], tag[1] - top]} />
          ))}
        </div>
      </div>
      {/* 글자 장면 뒤에 깔린 사진은 어둡게 눌러 글자가 먼저 보이게. 발언은 얼굴이 보이게 아래만 */}
      {!MEDIA_SCENES.includes(v.type) && (
        <div style={{position: "absolute", left: 0, top: HEAD_END, width: W, bottom: 0, background: v.type === "quote" ? "linear-gradient(180deg, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.1) 26%, rgba(0,0,0,0.78) 47%, #000 74%)" : "linear-gradient(180deg, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.6) 55%, #000 74%)"}} />
      )}
      {/* 자막이 읽히게 아래를 덮는 띠 */}
      <div style={{position: "absolute", left: 0, top: 1180, width: W, height: 740, background: tall ? "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.55) 24%, rgba(0,0,0,0.78) 48%, #000 100%)" : "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.6) 24%, #000 43%, #000 100%)"}} />
    </AbsoluteFill>
  );
};

export const MediaLayer: React.FC<{p: ShortProps; theme: Theme}> = ({p, theme}) => {
  const {fps} = useVideoConfig();
  return (
    <>
      {p.scenes.map((s, i) => {
        if (!hasMedia(s.visual)) return null;
        const {start, end} = sceneRange(p.scenes, i, p.duration);
        const from = Math.round(start * fps);
        const len = Math.max(1, Math.round(end * fps) - from);
        return (
          <Sequence key={i} from={from} durationInFrames={len} layout="none">
            <MediaScene s={s} v={s.visual} theme={theme} dur={end - start} index={i} />
          </Sequence>
        );
      })}
    </>
  );
};

// ---------- 출처·꼬리표 ----------

// 자막 아래 작은 한 줄: [자료사진] 사진: 작가 / CC BY 4.0 / 위키미디어 공용
export const Credit: React.FC<{text: string; theme: Theme; a: number; tag?: string}> = ({text, theme, a, tag}) => (
  <div style={{...base, left: 50, width: W - 100, top: 1556, display: "flex", justifyContent: "center", alignItems: "center", gap: 10, opacity: a * 0.92}}>
    {tag && <span style={{fontWeight: 800, fontSize: 22, padding: "2px 10px", borderRadius: 6, background: "rgba(0,0,0,0.5)", color: "#fff", border: "1.5px solid rgba(255,255,255,0.35)", flex: "none"}}>{tag}</span>}
    {text && <span style={{fontWeight: 600, fontSize: 22, color: theme.dark || tag !== "화면 재현" ? "rgba(255,255,255,0.86)" : theme.sub, maxWidth: 800, textShadow: theme.dark || tag !== "화면 재현" ? "0 2px 8px rgba(0,0,0,0.8)" : "none"}}>{text}</span>}
  </div>
);

export const PILL_TOP = 428;
const TitlePill: React.FC<{text: string; a: number; theme: Theme}> = ({text, a, theme}) => (
  <div style={{...base, left: 0, width: W, top: PILL_TOP, textAlign: "center", opacity: a, transform: `translateY(${(1 - a) * 20}px)`}}>
    <span style={{fontWeight: 900, fontSize: 46, padding: "8px 26px", borderRadius: 16, color: theme.text, background: theme.dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.75)", border: `2px solid ${theme.accent}55`}}>{text}</span>
  </div>
);

// 사진·영상 속 사람·물건의 이름표 (자막 바로 위 왼쪽)
// 왼쪽 아래 설명표가 차지하는 자리 [오른쪽 끝, 위 끝] (설명표가 없는 장면이면 없음)
const TAG_TOP = 1236;
const tagEnd = (v: Visual): [number, number] | undefined => (v.title && !v.lines?.length ? [44 + 52 + emWidth(v.title) * 40, TAG_TOP] : undefined);
const NameTag: React.FC<{text: string; a: number; theme: Theme}> = ({text, a, theme}) => (
  <div style={{...base, left: 44, top: TAG_TOP, maxWidth: W - 88, opacity: a, transform: `translateX(${(1 - a) * -30}px)`, display: "flex", alignItems: "stretch"}}>
    <span style={{width: 12, background: theme.accent, borderRadius: "6px 0 0 6px"}} />
    <span style={{fontWeight: 900, fontSize: 40, color: "#fff", background: "rgba(0,0,0,0.78)", padding: "6px 22px 8px 18px", borderRadius: "0 10px 10px 0", whiteSpace: "nowrap"}}>{text}</span>
  </div>
);

// 맨 위 제목과 거의 같은 말이면 가운데에 또 쓰지 않는다
export function sameAsTitle(lines: string[] | undefined, title: string) {
  const f = (x: string) => x.replace(/[^가-힣A-Za-z0-9%]/g, "");
  const a = f((lines ?? []).join(""));
  const b = f(title);
  if (a.length < 2) return a.length === 0;
  let hit = 0;
  for (let i = 0; i < a.length - 1; i++) if (b.includes(a.slice(i, i + 2))) hit++;
  return hit / (a.length - 1) >= 0.45;
}

// 사진·영상 위의 큰 글자 (제목에 없는 숫자·한마디만)
const MediaLines: React.FC<{v: Visual; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const lines = (v.lines ?? []).slice(0, 2);
  if (!lines.length) return null;
  const big = Math.min(124, ...lines.map((l) => 960 / Math.max(1, l.length * 0.86)));
  return (
    <div style={{...base, left: 0, width: W, top: 1210 - lines.length * big * 1.12, textAlign: "center"}}>
      {lines.map((l, i) => {
        const p = prog(lt, 0.1 + i * 0.2, 0.3);
        const hl = v.highlight && l.includes(v.highlight);
        const [a, b] = hl ? l.split(v.highlight!) : [l, ""];
        return (
          <div key={i} style={{fontWeight: 900, fontSize: big, lineHeight: 1.12, color: "#fff", opacity: clamp(p * 3), transform: `scale(${1.4 - 0.4 * back(p, 2)})`, textShadow: "0 6px 26px rgba(0,0,0,0.85), 0 0 3px rgba(0,0,0,0.9)", WebkitTextStroke: "2px rgba(0,0,0,0.35)"}}>
            {hl ? (
              <>
                {a}
                <span style={{color: theme.accent}}>{v.highlight}</span>
                {b}
              </>
            ) : (
              l
            )}
          </div>
        );
      })}
    </div>
  );
};

// ---------- 기사 인용 카드 ----------

export const SOURCE_HL_AT = 0.6;

const SourceCard: React.FC<{v: Visual; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const a = easeOut(prog(lt, 0, 0.28));
  const hl = easeOut(prog(lt, SOURCE_HL_AT, 0.4));
  const head = v.headline ?? "";
  const big = head.length > 40 ? 62 : head.length > 28 ? 70 : 80;
  const parts = v.highlight && head.includes(v.highlight) ? head.split(v.highlight) : [head];
  return (
    <div style={{position: "absolute", left: 0, top: HEAD_END + 40, width: W, height: 800, display: "flex", alignItems: "center", justifyContent: "center"}}>
      <div
        style={{
          ...base,
          position: "relative",
          width: W - 96,
          background: "#FFFFFF",
          borderRadius: 18,
          padding: "38px 44px 46px",
          boxShadow: "0 40px 100px rgba(0,0,0,0.6)",
          opacity: a,
          transform: `translateY(${(1 - a) * 120}px) rotate(${-1.6 + 0.5 * prog(lt, 0, 5)}deg) scale(${1.0 + 0.045 * prog(lt, 0, 5)})`,
        }}
      >
        <div style={{display: "flex", alignItems: "center", gap: 16}}>
          <span style={{fontWeight: 900, fontSize: 44, color: "#111"}}>{v.outlet}</span>
          {v.date && <span style={{fontWeight: 600, fontSize: 32, color: "#6B6B78"}}>{v.date}</span>}
          <span style={{marginLeft: "auto", fontWeight: 800, fontSize: 26, color: "#fff", background: "#111", padding: "5px 14px", borderRadius: 6}}>{v.official ? "공식 안내" : "기사 인용"}</span>
        </div>
        <div style={{height: 4, background: "#111", margin: "20px 0 28px"}} />
        <div style={{fontWeight: 900, fontSize: big, lineHeight: 1.24, color: "#111"}}>
          “
          {parts.length === 2 ? (
            <>
              {parts[0]}
              <span style={{backgroundImage: "linear-gradient(transparent 8%, #FFE234 8%, #FFE234 94%, transparent 94%)", backgroundSize: `${hl * 100}% 100%`, backgroundRepeat: "no-repeat", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone"}}>{v.highlight}</span>
              {parts[1]}
            </>
          ) : (
            head
          )}
          ”
        </div>
        {v.quote && <div style={{marginTop: 28, paddingLeft: 22, borderLeft: "7px solid #C9C9D2", fontWeight: 600, fontSize: 38, lineHeight: 1.4, color: "#3A3A46", opacity: easeOut(prog(lt, 1.1, 0.4))}}>{v.quote}</div>}
      </div>
    </div>
  );
};

// ---------- 발언·SNS 글 카드 ----------

const QuoteCard: React.FC<{v: Visual; theme: Theme; lt: number; dur: number}> = ({v, theme, lt, dur}) => {
  const a = easeOut(prog(lt, 0.05, 0.45));
  const text = v.text ?? "";
  const typed = Math.round(text.length * clamp(prog(lt, 0.5, Math.min(2.2, Math.max(0.8, dur * 0.45)))));
  if (v.media) {
    const size = text.length > 44 ? 62 : text.length > 26 ? 74 : 88;
    return (
      <div style={{...base, left: 56, width: W - 112, bottom: 1920 - 1322}}>
        <div style={{display: "flex", alignItems: "stretch", marginBottom: 20, opacity: easeOut(prog(lt, 0, 0.2))}}>
          <span style={{width: 12, background: theme.accent, borderRadius: "6px 0 0 6px"}} />
          <span style={{fontWeight: 900, fontSize: 42, color: "#fff", background: "rgba(0,0,0,0.8)", padding: "6px 20px 8px 18px", borderRadius: "0 10px 10px 0"}}>
            {v.speaker}
            <span style={{fontWeight: 700, fontSize: 30, color: "rgba(255,255,255,0.78)", marginLeft: 14}}>{[v.role, v.platform, v.date].filter(Boolean).join(" · ")}</span>
          </span>
        </div>
        <div style={{fontWeight: 900, fontSize: size, lineHeight: 1.22, color: "#fff", textShadow: "0 4px 20px rgba(0,0,0,0.95), 0 0 4px rgba(0,0,0,0.9)"}}>
          <span style={{color: "#FFE234"}}>“</span>
          {text.split(" ").map((w, i, all) => {
            const from = all.slice(0, i).join(" ").length / Math.max(1, text.length);
            return <span key={i} style={{opacity: 0.25 + 0.75 * easeOut(prog(lt, 0.1 + from * Math.min(2.4, dur * 0.55), 0.18))}}>{w}{i < all.length - 1 ? " " : ""}</span>;
          })}
          <span style={{color: "#FFE234"}}>”</span>
        </div>
        {v.translated && <div style={{marginTop: 8, fontWeight: 700, fontSize: 26, color: "rgba(255,255,255,0.7)"}}>원문을 우리말로 옮김</div>}
      </div>
    );
  }
  const m = v.media as Media | undefined;
  const initial = (v.speaker ?? "?").slice(0, 1);
  const big = text.length > 60 ? 44 : text.length > 36 ? 50 : 58;
  return (
    <div style={{...base, left: 64, width: W - 128, top: 520, opacity: a, transform: `translateY(${(1 - a) * 50}px)`}}>
      <div style={{display: "flex", alignItems: "center", gap: 24}}>
        <div style={{width: 132, height: 132, borderRadius: 999, overflow: "hidden", flex: "none", border: `5px solid ${theme.accent}`, background: theme.accent, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${back(prog(lt, 0.05, 0.5), 1.8)})`}}>
          {m ? <Img src={staticFile(m.file)} style={{width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 25%"}} /> : <span style={{fontWeight: 900, fontSize: 64, color: "#fff"}}>{initial}</span>}
        </div>
        <div>
          <div style={{fontWeight: 900, fontSize: 48, color: theme.dark ? "#fff" : "#1F1A2E", textShadow: theme.dark ? "0 4px 18px rgba(0,0,0,0.6)" : "none"}}>{v.speaker}</div>
          <div style={{display: "flex", gap: 12, alignItems: "center", marginTop: 6}}>
            {v.role && <span style={{fontWeight: 700, fontSize: 30, color: theme.sub}}>{v.role}</span>}
            {v.platform && <span style={{fontWeight: 800, fontSize: 24, color: theme.dark ? "#0B0D18" : "#fff", background: theme.accent, padding: "3px 12px", borderRadius: 8}}>{v.platform}</span>}
            {v.date && <span style={{fontWeight: 600, fontSize: 26, color: theme.sub}}>{v.date}</span>}
          </div>
        </div>
      </div>
      <div style={{position: "relative", marginTop: 34, background: "#FFFFFF", borderRadius: 34, padding: "46px 48px 48px", boxShadow: theme.dark ? "0 30px 80px rgba(0,0,0,0.5)" : "0 26px 60px rgba(60,40,120,0.2)"}}>
        <div style={{position: "absolute", left: 70, top: -22, width: 44, height: 44, background: "#fff", transform: "rotate(45deg)", borderRadius: 6}} />
        <div style={{position: "absolute", right: 34, top: -30, fontWeight: 900, fontSize: 150, lineHeight: 1, color: theme.accent, opacity: 0.25}}>”</div>
        <div style={{fontWeight: 800, fontSize: big, lineHeight: 1.35, color: "#16141F", minHeight: big * 1.35 * 2}}>
          {text.slice(0, typed)}
          <span style={{opacity: typed < text.length ? 1 : 0, color: theme.accent}}>|</span>
        </div>
        {v.translated && <div style={{marginTop: 18, fontWeight: 700, fontSize: 26, color: "#8A8798"}}>원문을 우리말로 옮김</div>}
      </div>
    </div>
  );
};

// ---------- 실제 숫자 그래프 ----------

export const CHART_DRAW = {at: 0.3, dur: 1.7};

function fmt(x: number, digits: number) {
  const s = x.toFixed(digits);
  const [i, d] = s.split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d ? "." + d : "");
}

const Chart: React.FC<{v: Visual; theme: Theme; lt: number; niche: string}> = ({v, theme, lt, niche}) => {
  const pts = (v.series ?? []).filter((p) => Number.isFinite(p.value));
  if (pts.length < 2) return null;
  const a = easeOut(prog(lt, 0.05, 0.4));
  const cw = W - 128;
  const ch = 700;
  const pad = {l: 30, r: 170, t: 70, b: 80};
  const vals = pts.map((p) => p.value);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const span = hi - lo || Math.abs(hi) || 1;
  lo -= span * 0.12;
  hi += span * 0.12;
  const X = (i: number) => pad.l + (i * (cw - pad.l - pad.r)) / (pts.length - 1);
  const Y = (val: number) => pad.t + (1 - (val - lo) / (hi - lo)) * (ch - pad.t - pad.b);
  const first = pts[0].value;
  const lastV = pts[pts.length - 1].value;
  const trend = v.trend ?? (lastV > first ? "up" : lastV < first ? "down" : undefined);
  const col = niche === "market" || niche === "tech" ? trendColor(trend, theme) : theme.accent;
  const p = easeInOut(prog(lt, CHART_DRAW.at, CHART_DRAW.dur));
  const upto = p * (pts.length - 1);
  const n = Math.floor(upto);
  const frac = upto - n;
  const head = n >= pts.length - 1 ? {x: X(pts.length - 1), y: Y(lastV)} : {x: X(n) + (X(n + 1) - X(n)) * frac, y: Y(pts[n].value) + (Y(pts[n + 1].value) - Y(pts[n].value)) * frac};
  const line = [...pts.slice(0, n + 1).map((q, i) => `${X(i)},${Y(q.value)}`), `${head.x},${head.y}`].join(" ");
  const area = `${pad.l},${ch - pad.b} ${line} ${head.x},${ch - pad.b}`;
  const digits = Math.max(...vals.map((x) => (String(x).split(".")[1] ?? "").length));
  const cur = n >= pts.length - 1 ? lastV : pts[n].value + (pts[Math.min(n + 1, pts.length - 1)].value - pts[n].value) * frac;
  const done = easeOut(prog(lt, CHART_DRAW.at + CHART_DRAW.dur, 0.4));
  const change = first !== 0 ? ((lastV - first) / Math.abs(first)) * 100 : 0;
  const ink = theme.dark ? "#FFFFFF" : "#1F1A2E";
  const grid = theme.dark ? "rgba(255,255,255,0.10)" : "rgba(40,30,80,0.10)";
  const labelIdx = [0, Math.floor((pts.length - 1) / 2), pts.length - 1].filter((x, i, arr) => arr.indexOf(x) === i);
  return (
    <div style={{...base, left: 64, top: 470, width: cw, height: ch + 10, opacity: a, transform: `translateY(${(1 - a) * 40}px)`}}>
      <div style={{position: "absolute", inset: 0, borderRadius: 30, background: theme.dark ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.8)", border: `2px solid ${theme.dark ? "rgba(255,255,255,0.1)" : "rgba(120,100,180,0.15)"}`}} />
      <svg width={cw} height={ch} style={{position: "absolute", left: 0, top: 0, overflow: "visible"}}>
        <defs>
          <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={col} stopOpacity={0.38} />
            <stop offset="100%" stopColor={col} stopOpacity={0} />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1={pad.l} x2={cw - pad.r + 40} y1={pad.t + g * (ch - pad.t - pad.b)} y2={pad.t + g * (ch - pad.t - pad.b)} stroke={grid} strokeWidth={2} strokeDasharray="6 10" />
        ))}
        <polygon points={area} fill="url(#chartFill)" />
        <polyline points={line} fill="none" stroke={col} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" style={{filter: theme.dark ? `drop-shadow(0 0 14px ${col})` : "none"}} />
        {(v.marks ?? []).slice(0, 2).map((mk, k) => {
          const i = Math.max(0, Math.min(pts.length - 1, mk.i));
          // 선이 그 점에 닿기 직전부터 나타남 (마지막 점에 단 표시도 보이게)
          const on = easeOut(prog(upto, i - 0.5, 0.5));
          if (on <= 0) return null;
          // 떨어지는 그래프는 오른쪽 위에 등락률이 있어, 오른쪽 끝 표시 글자는 그 아래로
          const ty = lastV < first && X(i) > cw - pad.r - 200 ? pad.t + 44 : pad.t - 22;
          return (
            <g key={k} opacity={on}>
              <line x1={X(i)} x2={X(i)} y1={pad.t - 10} y2={ch - pad.b} stroke={ink} strokeOpacity={0.45} strokeWidth={3} strokeDasharray="8 8" />
              <circle cx={X(i)} cy={Y(pts[i].value)} r={12} fill="#fff" stroke={col} strokeWidth={6} />
              <text x={X(i)} y={ty} textAnchor={X(i) > cw - pad.r - 120 ? "end" : "middle"} stroke={theme.dark ? "#0B0B14" : "#FFFFFF"} strokeWidth={8} paintOrder="stroke" fontFamily={FONT} fontWeight={800} fontSize={30} fill={ink}>{mk.text}</text>
            </g>
          );
        })}
        <circle cx={head.x} cy={head.y} r={16 + 6 * Math.sin(lt * 8) * (1 - done)} fill={col} stroke="#fff" strokeWidth={6} />
        {labelIdx.map((i) => (
          <text key={i} x={X(i)} y={ch - pad.b + 50} textAnchor={i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle"} fontFamily={FONT} fontWeight={700} fontSize={30} fill={theme.sub}>
            {pts[i].label}
          </text>
        ))}
      </svg>
      {/* 지금 값 꼬리표: 선을 따라 움직이다 끝에서 멈춤 */}
      <div style={{position: "absolute", left: Math.min(head.x + 24, cw - 190), top: head.y - 44, background: col, color: "#fff", fontWeight: 900, fontSize: 40, padding: "6px 16px", borderRadius: 12, boxShadow: `0 10px 30px ${col}66`, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums"}}>
        {fmt(cur, digits)}
        {v.unit ?? ""}
      </div>
      {done > 0 && Math.abs(change) >= 0.05 && (
        <div style={{position: "absolute", right: 24, top: lastV >= first ? ch - pad.b - 64 : 18, fontWeight: 900, fontSize: 38, color: col, opacity: done, transform: `scale(${back(done, 2)})`}}>
          {change > 0 ? "▲" : "▼"} {Math.abs(change).toFixed(Math.abs(change) >= 10 ? 0 : 1)}%
        </div>
      )}
    </div>
  );
};

// ---------- 글자 층에서 부르는 곳 ----------

export const RealText: React.FC<{scene: Scene; theme: Theme; lt: number; out: number; dur: number; niche: string; first: boolean; title: string}> = ({scene, theme, lt: clock, out, dur, niche, first, title}) => {
  const v = scene.visual;
  const fade = 1 - out;
  // 첫 장면의 카드·글자는 0초에 다 나와 있다 (그래프만은 선이 그려지는 것이 볼거리라 그대로 움직인다)
  const lt = v.type === "chart" ? clock + (first ? 0.8 : 0) : v.type === "screen" && screenMoves(v) ? clock : settled(first, clock);
  const a = easeOut(prog(lt, 0.05, 0.3)) * fade;
  if (v.type === "photo" || v.type === "clip") {
    if (!v.media) return null;
    const tag = v.media.cine ? "3D 그래픽" : v.live ? "현장" : v.type === "clip" ? "자료화면" : "자료사진";
    return (
      <>
        {!(first && sameAsTitle(v.lines, title)) && <MediaLines v={v} theme={theme} lt={lt} />}
        {v.title && !v.lines?.length && <NameTag text={v.title} a={a} theme={theme} />}
        <Credit text={v.media.credit} theme={theme} a={1} tag={tag} />
      </>
    );
  }
  if (v.type === "source") {
    return (
      <div style={{opacity: fade}}>
        <SourceCard v={v} theme={theme} lt={lt} />
        {v.media && <Credit text={v.media.credit} theme={theme} a={1} tag={v.media.cine ? "3D 그래픽" : "자료사진"} />}
      </div>
    );
  }
  if (v.type === "quote") {
    return (
      <div style={{opacity: fade}}>
        {v.title && !v.media && <TitlePill text={v.title} a={a} theme={theme} />}
        <QuoteCard v={v} theme={theme} lt={lt} dur={dur} />
        {v.media && <Credit text={v.media.credit} theme={theme} a={1} tag="자료사진" />}
      </div>
    );
  }
  if (v.type === "screen") {
    return (
      <div style={{opacity: fade}}>
        {v.title && <TitlePill text={v.title} a={a} theme={theme} />}
        <ScreenCard v={v} theme={theme} scene={scene} lt={lt} span={scene.speech_end - scene.start} dur={dur} first={first} />
        <Credit text={v.source ? `자료: ${v.source}` : screenKind(v) === "settings" ? v.note ?? "설정 순서를 다시 그린 화면 · 기기마다 다를 수 있음" : "실제 화면이 아니라 다시 그린 것"} theme={theme} a={easeOut(prog(lt, 0.4, 0.4)) * fade} tag="화면 재현" />
      </div>
    );
  }
  if (v.type === "chart") {
    return (
      <div style={{opacity: fade}}>
        {v.title && <TitlePill text={v.title} a={a} theme={theme} />}
        <Chart v={v} theme={theme} lt={lt} niche={niche} />
        {(v.note || v.source) && (
          <div style={{...base, left: 60, width: W - 120, top: 1218, textAlign: "center", fontWeight: 700, fontSize: 32, color: theme.sub, opacity: easeOut(prog(lt, 1.2, 0.5))}}>
            {[v.note, v.source ? `자료: ${v.source}` : ""].filter(Boolean).join(" · ")}
          </div>
        )}
      </div>
    );
  }
  return null;
};
