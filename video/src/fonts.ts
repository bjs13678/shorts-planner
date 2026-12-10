import {loadFont} from "@remotion/fonts";
import {useEffect, useState} from "react";
import {continueRender, delayRender, staticFile} from "remotion";

export const FONT = "Pretendard";

const WEIGHTS: Array<[string, string]> = [
  ["Medium", "500"],
  ["Bold", "700"],
  ["ExtraBold", "800"],
  ["Black", "900"],
];

let READY = false;
export const fontsLoaded = Promise.all(
  WEIGHTS.map(([name, weight]) =>
    loadFont({family: FONT, url: staticFile(`fonts/Pretendard-${name}.otf`), weight}),
  ),
).then(() => {
  READY = true;
});

// 캔버스에 글자를 그리기 전에 글꼴이 다 올라왔는지 기다린다.
// 3D 장면은 글꼴이 준비된 뒤에만 그리므로, 안쪽 소품들은 처음부터 true를 받는다.
export function useFontsReady() {
  const [ready, setReady] = useState(READY);
  const [handle] = useState(() => (READY ? null : delayRender("Pretendard 글꼴")));
  useEffect(() => {
    if (handle === null) return;
    fontsLoaded.then(() => {
      setReady(true);
      continueRender(handle);
    });
  }, [handle]);
  return ready;
}
