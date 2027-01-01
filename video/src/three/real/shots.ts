// 실사풍 3D 창고 목록. 이름 = 만들어 둔 영상 파일 이름(video/public/cine/이름.mp4). 새로 만들면 여기에 넣고 cine.json에 설명을 적는다.
import React from "react";
import {BallShot} from "./BallShot";
import {ChipShot} from "./ChipShot";
import {CoinShot} from "./CoinShot";
import {Apartments, Assembly, Barrels, Containers, Gavel, GoldBars, LedBoard, Mics, PowerLines} from "./ShotsEcon";
import {CoinsFall, Domino, LockBreak, PhoneCrack, Stamp} from "./ShotsEvent";
import {Balance, BatHit, Gate, Goal, Plug, Siren, Swish, Vote} from "./ShotsEvent2";
import {RimOut} from "./ShotsEvent3";
import {PingPong} from "./ShotsEvent4";
import {Baseball, Basketball, Battery, Earth, Phone, RobotArm, ServerRoom, Trophy, Vaccine} from "./ShotsTech";
import type {ShotProps} from "./kit";

export const SHOTS: Record<string, React.FC<ShotProps>> = {
  soccer: BallShot, coin: CoinShot, chip: ChipShot,
  gold: GoldBars, containers: Containers, oil: Barrels, power: PowerLines, apartments: Apartments, assembly: Assembly, gavel: Gavel, mics: Mics,
  market_up: LedBoard, market_down: (p) => React.createElement(LedBoard, {...p, down: true}),
  phone: Phone, battery: Battery, servers: ServerRoom, robot: RobotArm, earth: Earth, vaccine: Vaccine,
  baseball: Baseball, basketball: Basketball, trophy: Trophy,
  // 사건이 벌어지는 장면
  stamp: Stamp, blackout: (p) => React.createElement(ServerRoom, {...p, off: true}), lock: LockBreak, domino: Domino, coins_fall: CoinsFall, crack: PhoneCrack,
  siren: Siren, gate: Gate, plug: Plug, vote: Vote, balance: Balance, goal: Goal, swish: Swish, bat_hit: BatHit, rim_out: RimOut, pingpong: PingPong,
};
