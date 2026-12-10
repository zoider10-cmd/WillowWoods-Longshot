// What hurts young Link at the Bottom of the Well's room 5 Gold Skulltula (scn_goto-flagged, 2026-12-09: a heart every
// two seconds there, nothing seen, dead in 10 s from 3 hearts). Put there, every actor within 12 m listed with its
// distance, twice, and his life read each second.
// within: 120
import { list } from "longshot/actors";
import { state } from "longshot/game";
import player from "longshot/player";
import { age, control, quiet, go, note, soft, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number] };
const c = ({{checks}} as Check[]).find((x) => x.folder === "BottomOfTheWell" && x.name === "Gold Skulltula, room 5")!;
const near = () => { const p = player.state()?.position; return p ? list({ near: { position: p, within: 12 }, nearest: true, limit: 60 }).filter((a) => a.position).map((a) => [a.file, +Math.hypot(a.position!.x - p.x, a.position!.y - p.y, a.position!.z - p.z).toFixed(1)]) : []; };
const life = () => player.state()?.life;
const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  soft(go(c.name, c.folder, c.at, c.ages)),
  note("near at once", near), note("life", life),
  wait(1), note("life 1 s", life), wait(1), note("life 2 s", life), note("near at 2 s", near), wait(1), note("life 3 s", life),
];
export default steps;
