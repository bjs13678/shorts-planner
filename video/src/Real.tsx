// 실제 자료 장면: 사진(photo)·영상(clip)은 3D 위·글자 아래 층(MediaLayer)에, 기사 인용(source)·발언(quote)·데이터 그래프(chart)는 글자 층(RealText)에 그린다.
// 사진·영상은 scripts/video/assets.py가 이용 조건을 확인하고 내려받은 것만 쓴다 (media). 출처는 화면 구석에 늘 적는다.
import React from "react";
import {AbsoluteFill, Img, Loop, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig} from "remotion";
import {back, clamp, easeIn, easeInOut, easeOut, EXIT, prog, sceneRange} from "./anim";
import {FONT} from "./fonts";
import {Theme, trendColor} from "./theme";
import {ScreenCard, screenKind} from "./Screens";
import type {Media, Scene, ShortProps, Visual} from "./types";

const W = 1080;
const base: React.CSSProperties = {fontFamily: FONT, position: "absolute", letterSpacing: "-0.02em", wordBreak: "keep-all"};
export const MEDIA_SCENES = ["photo", "clip"];
export const REAL_SCENES = ["photo", "clip", "source", "quote", "chart", "screen"];

// ---------- 사진·영상 층 ----------

const Frame: React.FC<{m: Media; style: React.CSSProperties; rate?: number}> = ({m, style, rate = 1}) =>
  m.kind === "video" ? (
    <OffthreadVideo src={staticFile(m.file)} muted playbackRate={rate} style={{...style, objectFit: "cover"}} />
  ) : (
    <Img src={staticFile(m.file)} style={{...style, objectFit: "cover"}} />
  );

const MediaScene: React.FC<{v: Visual; theme: Theme; dur: number; last: boolean}> = ({v, theme, dur, last}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lt = frame / fps;
  const m = v.media!;
  const fadeIn = easeOut(prog(lt, 0, 0.25));
  const fadeOut = last ? 0 : easeIn(prog(lt, dur - EXIT, EXIT));
  const alpha = fadeIn * (1 - fadeOut);
  // 영상은 가로여도 화면 가득 (가운데를 잘라 씀), 사진은 세로만 화면 가득이고 가로는 액자
  const portrait = m.kind === "video" || (m.h > 0 && m.w > 0 && m.h / m.w >= 1.15);
  const [fx, fy] = v.focus ?? [0.5, 0.42];
  const k = easeInOut(prog(lt, 0, Math.max(1, dur)));
  const zoom = m.cine ? 1 : 1.06 + 0.1 * k; // 천천히 다가가기 (켄 번스). 우리 3D 영상은 카메라가 이미 움직인다
  const pan = (0.5 - fx) * 60 * k;
  const scrimTop = theme.dark ? "rgba(5,6,12,0.82)" : "rgba(255,250,244,0.9)";
  const scrimBot = theme.dark ? "rgba(5,6,12,0.88)" : "rgba(255,250,244,0.92)";
  // 우리 3D 영상은 장면 길이에 맞춰 빠르기를 조금 바꿔, 처음부터 끝까지 한 번만 튼다
  const rate = m.cine && m.duration ? clamp((m.duration - 0.07) / Math.max(0.5, dur), 0.4, 1.4) : 1;
  const loopFrames = m.kind === "video" && m.duration && !m.cine ? Math.max(30, Math.floor(m.duration * fps) - 2) : 0;
  const body = (style: React.CSSProperties) =>
    loopFrames && loopFrames < dur * fps ? (
      <Loop durationInFrames={loopFrames}>
        <Frame m={m} style={style} />
      </Loop>
    ) : (
      <Frame m={m} style={style} rate={rate} />
    );
  return (
    <AbsoluteFill style={{opacity: alpha}}>
      {portrait ? (
        <AbsoluteFill style={{overflow: "hidden"}}>
          {body({width: "100%", height: "100%", objectPosition: `${fx * 100}% ${fy * 100}%`, transform: `scale(${zoom}) translateX(${pan}px)`})}
        </AbsoluteFill>
      ) : (
        <>
          {/* 가로 사진: 뒤에 흐린 같은 사진, 앞에 사진 액자 */}
          <AbsoluteFill style={{overflow: "hidden", background: theme.dark ? "#05060C" : "#F4EEE6"}}>
            {m.kind === "photo" && <Img src={staticFile(m.file)} style={{width: "100%", height: "100%", objectFit: "cover", filter: `blur(38px) brightness(${theme.dark ? 0.5 : 1.05}) saturate(1.2)`, transform: "scale(1.25)"}} />}
          </AbsoluteFill>
          <div
            style={{
              position: "absolute",
              left: 40,
              width: W - 80,
              top: 470,
              height: Math.min(840, ((W - 80) * m.h) / Math.max(1, m.w)),
              borderRadius: 30,
              overflow: "hidden",
              boxShadow: "0 30px 80px rgba(0,0,0,0.45)",
              transform: `translateY(${(1 - easeOut(prog(lt, 0, 0.5))) * 50}px) rotate(${(1 - back(prog(lt, 0, 0.6), 1.2)) * -2}deg)`,
            }}
          >
            {body({width: "100%", height: "100%", objectPosition: `${fx * 100}% ${fy * 100}%`, transform: `scale(${1 + 0.08 * k}) translateX(${pan * 0.6}px)`})}
          </div>
        </>
      )}
      {/* 머리말·자막이 읽히게 위아래를 덮는 띠 */}
      <AbsoluteFill style={{background: `linear-gradient(180deg, ${scrimTop} 0%, transparent 25%, transparent 60%, ${scrimBot} 84%)`}} />
    </AbsoluteFill>
  );
};

export const MediaLayer: React.FC<{p: ShortProps; theme: Theme}> = ({p, theme}) => {
  const {fps} = useVideoConfig();
  return (
    <>
      {p.scenes.map((s, i) => {
        if (!MEDIA_SCENES.includes(s.visual.type) || !s.visual.media) return null;
        const {start, end} = sceneRange(p.scenes, i, p.duration);
        const from = Math.round(start * fps);
        const len = Math.max(1, Math.round((end - start) * fps));
        return (
          <Sequence key={i} from={from} durationInFrames={len} layout="none">
            <MediaScene v={s.visual} theme={theme} dur={end - start} last={i === p.scenes.length - 1} />
          </Sequence>
        );
      })}
    </>
  );
};

// ---------- 출처·꼬리표 ----------

const Credit: React.FC<{text: string; theme: Theme; a: number; tag?: string}> = ({text, theme, a, tag}) => (
  <div style={{...base, left: 40, width: W - 80, top: 1296, display: "flex", justifyContent: "space-between", alignItems: "center", opacity: a}}>
    <span>
      {tag && (
        <span style={{fontWeight: 800, fontSize: 26, padding: "4px 14px", borderRadius: 8, background: "rgba(0,0,0,0.55)", color: "#fff", border: "1.5px solid rgba(255,255,255,0.35)"}}>{tag}</span>
      )}
    </span>
    {text && <span style={{fontWeight: 600, fontSize: 23, color: "rgba(255,255,255,0.92)", background: "rgba(0,0,0,0.5)", padding: "3px 12px", borderRadius: 8, maxWidth: 760, textAlign: "right"}}>{text}</span>}
  </div>
);

const TitlePill: React.FC<{text: string; a: number; onMedia?: boolean; theme: Theme}> = ({text, a, onMedia, theme}) => (
  <div style={{...base, left: 0, width: W, top: 372, textAlign: "center", opacity: a, transform: `translateY(${(1 - a) * 20}px)`}}>
    <span
      style={{
        fontWeight: 900,
        fontSize: 50,
        padding: "8px 26px",
        borderRadius: 16,
        color: onMedia ? "#fff" : theme.text,
        background: onMedia ? "rgba(0,0,0,0.6)" : theme.dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.75)",
        border: `2px solid ${theme.accent}${onMedia ? "AA" : "55"}`,
      }}
    >
      {text}
    </span>
  </div>
);

// 사진·영상 위의 큰 글자 (훅으로 쓸 때)
const MediaLines: React.FC<{v: Visual; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const lines = (v.lines ?? []).slice(0, 3);
  if (!lines.length) return null;
  const big = lines.length >= 3 ? 100 : 116;
  return (
    <div style={{...base, left: 0, width: W, top: lines.length >= 3 ? 930 : 990, textAlign: "center"}}>
      {lines.map((l, i) => {
        const p = prog(lt, 0.15 + i * 0.3, 0.42);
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

export const SOURCE_HL_AT = 0.95;

const SourceCard: React.FC<{v: Visual; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const a = easeOut(prog(lt, 0.05, 0.5));
  const hl = easeOut(prog(lt, SOURCE_HL_AT, 0.45));
  const head = v.headline ?? "";
  const big = head.length > 34 ? 54 : head.length > 22 ? 60 : 68;
  const parts = v.highlight && head.includes(v.highlight) ? head.split(v.highlight) : [head];
  const reveal = easeOut(prog(lt, 0.3, 0.7));
  return (
    <div
      style={{
        ...base,
        left: 64,
        width: W - 128,
        top: 540,
        background: "#FFFFFF",
        borderRadius: 30,
        padding: "40px 46px 44px",
        boxShadow: theme.dark ? `0 40px 90px rgba(0,0,0,0.55), 0 0 0 2px ${theme.accent}55` : "0 30px 70px rgba(60,40,120,0.22)",
        opacity: a,
        transform: `translateY(${(1 - a) * 70}px) rotate(${(1 - back(prog(lt, 0.05, 0.6), 1.3)) * -3}deg) scale(${1 + 0.025 * easeInOut(prog(lt, 1, 4))})`,
      }}
    >
      <div style={{display: "flex", alignItems: "center", gap: 14}}>
        <span style={{fontWeight: 900, fontSize: 40, color: "#111"}}>{v.outlet}</span>
        {v.date && <span style={{fontWeight: 600, fontSize: 30, color: "#6B6B78"}}>{v.date}</span>}
        <span style={{marginLeft: "auto", fontWeight: 800, fontSize: 26, color: "#fff", background: theme.accent, padding: "5px 14px", borderRadius: 8}}>기사 인용</span>
      </div>
      <div style={{height: 2, background: "#E7E5EE", margin: "22px 0 26px"}} />
      <div style={{fontWeight: 900, fontSize: big, lineHeight: 1.22, color: "#111", clipPath: `inset(0 0 ${(1 - reveal) * 100}% 0)`}}>
        <span style={{color: theme.accent}}>“</span>
        {parts.length === 2 ? (
          <>
            {parts[0]}
            <span style={{backgroundImage: `linear-gradient(transparent 55%, ${theme.accent}66 55%)`, backgroundSize: `${hl * 100}% 100%`, backgroundRepeat: "no-repeat"}}>{v.highlight}</span>
            {parts[1]}
          </>
        ) : (
          head
        )}
        <span style={{color: theme.accent}}>”</span>
      </div>
      {v.quote && (
        <div style={{marginTop: 28, paddingLeft: 22, borderLeft: `7px solid ${theme.accent}`, fontWeight: 600, fontSize: 36, lineHeight: 1.4, color: "#3A3A46", opacity: easeOut(prog(lt, 1.3, 0.5))}}>
          {v.quote}
        </div>
      )}
    </div>
  );
};

// ---------- 발언·SNS 글 카드 ----------

const QuoteCard: React.FC<{v: Visual; theme: Theme; lt: number; dur: number}> = ({v, theme, lt, dur}) => {
  const a = easeOut(prog(lt, 0.05, 0.45));
  const text = v.text ?? "";
  const typed = Math.round(text.length * clamp(prog(lt, 0.5, Math.min(2.2, Math.max(0.8, dur * 0.45)))));
  const m = v.media;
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

export const RealText: React.FC<{scene: Scene; theme: Theme; lt: number; out: number; dur: number; niche: string}> = ({scene, theme, lt, out, dur, niche}) => {
  const v = scene.visual;
  const fade = 1 - out;
  const a = easeOut(prog(lt, 0.05, 0.4)) * fade;
  if (v.type === "photo" || v.type === "clip") {
    if (!v.media) return null;
    const tag = v.media.cine ? "3D 그래픽" : v.live ? "현장" : v.type === "clip" ? "자료화면" : "자료사진";
    return (
      <>
        {v.title && <TitlePill text={v.title} a={a} onMedia theme={theme} />}
        <div style={{opacity: fade}}>
          <MediaLines v={v} theme={theme} lt={lt} />
        </div>
        <Credit text={v.media.credit} theme={theme} a={easeOut(prog(lt, 0.3, 0.4)) * fade} tag={tag} />
      </>
    );
  }
  if (v.type === "source") {
    return (
      <div style={{opacity: fade}}>
        {v.title && <TitlePill text={v.title} a={a} theme={theme} />}
        <SourceCard v={v} theme={theme} lt={lt} />
      </div>
    );
  }
  if (v.type === "quote") {
    return (
      <div style={{opacity: fade}}>
        {v.title && <TitlePill text={v.title} a={a} theme={theme} />}
        <QuoteCard v={v} theme={theme} lt={lt} dur={dur} />
        {v.media && <Credit text={v.media.credit} theme={theme} a={a} />}
      </div>
    );
  }
  if (v.type === "screen") {
    return (
      <div style={{opacity: fade}}>
        {v.title && <TitlePill text={v.title} a={a} theme={theme} />}
        <ScreenCard v={v} theme={theme} lt={lt} span={scene.speech_end - scene.start} />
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
