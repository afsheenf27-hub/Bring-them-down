"""Seven mornings in Ward 14. You walk the lanes. Two crews."""

from __future__ import annotations

import random
import uuid

from engine.generator import DETAILS, LABELS, POINTS, THREATS, render_case
from engine.model import get_scanner

# The nullah is already up. The ward holds under 64. It floods at 82.
START_FLOOD = 20
HOLD_UNDER = 64
BRUISE_UNDER = 82
HOMES = 120

WEEK = (
    ("blocked_drain", "wet_road", "hidden_blockage", "clear"),
    ("garbage", "standing_water", "wet_road", "hidden_blockage"),
    ("standing_water", "clear", "blocked_drain", "wet_road"),
    ("hidden_blockage", "garbage", "wet_road", "clear"),
    ("blocked_drain", "hidden_blockage", "standing_water", "wet_road"),
    ("garbage", "wet_road", "clear", "hidden_blockage"),
    ("standing_water", "blocked_drain", "wet_road", "garbage"),
)

PLACES = (
    ("Market Lane", "market"),
    ("School Road", "school"),
    ("Clinic Gully", "clinic"),
    ("Drain 3", "drain"),
)

NOTES = (
    "First rain. Walk the lanes. The April scanner is in your ear, not in your boots.",
    "Shine is showing up. If the dashes are still under you, it can drain.",
    "Two crews. Do not plant one on a road that only shines.",
    "Get close to the grate. Leaves on the near lip mean it is not clear, whatever the scanner says.",
    "The nullah is louder than the traffic. Standing water swallows the dashes.",
    "Most of the ward looks blue. Blue is not always a flood.",
    "It breaks tonight. Plant your crews, then walk back to the square.",
)

RAIN = (0.15, 0.30, 0.45, 0.62, 0.75, 0.88, 1.0)


def homes_flooded(flood: float) -> int:
    overflow = max(0.0, flood - HOLD_UNDER)
    span = 100.0 - HOLD_UNDER
    return min(HOMES, round(overflow / span * HOMES))


def resolve_day(cases: list[dict], crew_ids: list[str]) -> dict:
    chosen = []
    seen = set()
    known = {case["id"] for case in cases}
    for case_id in crew_ids:
        if case_id not in known:
            raise ValueError("unknown street")
        if case_id in seen:
            continue
        seen.add(case_id)
        chosen.append(case_id)
        if len(chosen) == 2:
            break

    gained = 0
    cleared = 0
    missed = 0
    wasted = 0
    lines = []
    for case in cases:
        crewed = case["id"] in chosen
        threat = case["truth"] in THREATS
        points = POINTS[case["truth"]] if threat and not crewed else 0
        gained += points
        cleared += int(threat and crewed)
        missed += int(threat and not crewed)
        wasted += int((not threat) and crewed)
        lines.append(_line(case, crewed, points))

    return {
        "crew_ids": chosen,
        "gained": gained,
        "cleared": cleared,
        "missed": missed,
        "wasted": wasted,
        "lines": lines,
    }


def _line(case: dict, crewed: bool, points: int) -> dict:
    place = case["place"]
    truth = LABELS[case["truth"]].lower()
    said = LABELS[case["pred"]].lower()
    conf = case["confidence"]
    if case["truth"] in THREATS and crewed:
        lead = f"{place}: crew cleared a {truth}."
    elif case["truth"] in THREATS:
        lead = f"{place}: no crew. It was a {truth}."
    elif crewed:
        lead = f"{place}: crew wasted on {truth}."
    else:
        lead = f"{place}: left alone. {truth}."
    return {
        "place": place,
        "text": f"{lead} Scanner said {said} ({conf:.0%}).",
        "crewed": crewed,
        "missed": case["truth"] in THREATS and not crewed,
        "wasted": case["truth"] not in THREATS and crewed,
        "fixed": case["truth"] in THREATS and crewed,
        "points": points,
        "truth": case["truth"],
        "pred": case["pred"],
    }


class Game:
    def __init__(self, seed: int | None = None, scanner=None):
        self.id = uuid.uuid4().hex[:8]
        self.seed = seed if seed is not None else random.randrange(1, 10_000_000)
        self.rng = random.Random(self.seed)
        self.scanner = scanner if scanner is not None else get_scanner()
        self.day = 0
        self.flood = START_FLOOD
        self.today: list[dict] = []
        self.walked: str | None = None
        self.history: list[dict] = []
        self.over = False
        self.stats = {
            "frames": 0,
            "ms": 0.0,
            "model_hits": 0,
            "model_misses": 0,
            "model_false_alarms": 0,
            "crews_wasted": 0,
            "hazards_cleared": 0,
            "hazards_missed": 0,
            "inspects": 0,
            "hidden_missed": 0,
            "wet_crewed": 0,
        }

    def start_day(self) -> dict:
        if self.day >= 7:
            self.over = True
            return self.public()
        self.day += 1
        self.walked = None
        truths = list(WEEK[self.day - 1])
        places = list(PLACES)
        self.rng.shuffle(truths)
        self.rng.shuffle(places)
        rain = RAIN[self.day - 1]
        cases = []
        for index, (truth, (place, kind)) in enumerate(zip(truths, places)):
            frame = render_case(truth, "monsoon", rain, random.Random(self.rng.randrange(1, 10_000_000)), kind)
            pred, conf, probs, elapsed = self.scanner.predict(frame)
            self._count_model(truth, pred)
            self.stats["frames"] += 1
            self.stats["ms"] += elapsed
            cases.append(
                {
                    "id": f"d{self.day}s{index}",
                    "place": place,
                    "kind": kind,
                    "truth": truth,
                    "image": frame,
                    "pred": pred,
                    "confidence": conf,
                    "probs": probs,
                    "ms": elapsed,
                }
            )
        self.today = cases
        return self.public()

    def _count_model(self, truth: str, pred: str) -> None:
        threat = truth in THREATS
        called_threat = pred in ("standing_water", "garbage", "blocked_drain")
        if truth == "hidden_blockage":
            if pred == "clear" or pred == "wet_road":
                self.stats["model_misses"] += 1
            elif called_threat:
                self.stats["model_hits"] += 1
            return
        if pred == truth:
            self.stats["model_hits"] += 1
        elif threat and not called_threat:
            self.stats["model_misses"] += 1
        elif (not threat) and called_threat:
            self.stats["model_false_alarms"] += 1

    def inspect(self, case_id: str) -> dict:
        if self.over:
            raise ValueError("the week is over")
        if self.walked:
            raise ValueError("you already walked one street this morning")
        case = self._case(case_id)
        self.walked = case_id
        self.stats["inspects"] += 1
        return {
            "id": case_id,
            "truth": case["truth"],
            "label": LABELS[case["truth"]],
            "detail": DETAILS[case["truth"]],
        }

    def commit(self, crew_ids: list[str]) -> dict:
        if self.over:
            raise ValueError("the week is over")
        if not self.today:
            raise ValueError("no morning to close")
        result = resolve_day(self.today, crew_ids)
        before = self.flood
        self.flood += result["gained"]
        self.stats["crews_wasted"] += result["wasted"]
        self.stats["hazards_cleared"] += result["cleared"]
        self.stats["hazards_missed"] += result["missed"]
        for line in result["lines"]:
            if line["truth"] == "hidden_blockage" and line["missed"]:
                self.stats["hidden_missed"] += 1
            if line["truth"] == "wet_road" and line["wasted"]:
                self.stats["wet_crewed"] += 1
        report = {
            "day": self.day,
            "before": before,
            "after": self.flood,
            "gained": result["gained"],
            "rain": RAIN[self.day - 1],
            "lines": result["lines"],
        }
        self.history.append(report)
        self.today = []
        if self.day >= 7:
            self.over = True
            report["over"] = True
            report["ending"] = self.ending()
            return report
        report["over"] = False
        report["next"] = self.start_day()
        return report

    def public(self) -> dict:
        return {
            "id": self.id,
            "seed": self.seed,
            "day": self.day,
            "days": 7,
            "flood": self.flood,
            "hold_under": HOLD_UNDER,
            "bruise_under": BRUISE_UNDER,
            "homes": HOMES,
            "note": NOTES[self.day - 1] if 1 <= self.day <= 7 else "",
            "rain": RAIN[self.day - 1] if 1 <= self.day <= 7 else 0,
            "crews": 2,
            "inspects": 0 if self.walked else 1,
            "over": self.over,
            "intel": self._intel(),
            "cases": [self._public_case(case) for case in self.today],
        }

    def _intel(self) -> dict:
        info = self.scanner.info() if hasattr(self.scanner, "info") else {
            "runtime": "OpenVINO",
            "version": "",
            "device": "CPU",
            "offline": True,
        }
        frames = self.stats["frames"]
        info = dict(info)
        info["mean_ms"] = round(self.stats["ms"] / frames, 2) if frames else 0
        info["frames"] = frames
        return info

    def _public_case(self, case: dict) -> dict:
        return {
            "id": case["id"],
            "place": case["place"],
            "kind": case["kind"],
            "scene": case["truth"],
            "pred": case["pred"],
            "pred_label": LABELS[case["pred"]],
            "confidence": round(case["confidence"], 4),
            "ms": round(case["ms"], 2),
        }

    def _case(self, case_id: str) -> dict:
        for case in self.today:
            if case["id"] == case_id:
                return case
        raise ValueError("unknown street")

    def ending(self) -> dict:
        flood = self.flood
        if flood < HOLD_UNDER:
            tier = "hold"
            title = "The ward holds"
            body = "The nullah rose and stayed in its bed. Ward 14 is wet, and the clinic lane is still a lane. No house took the water."
        elif flood < BRUISE_UNDER:
            tier = "bruise"
            title = "Water in the lanes"
            body = "The low rooms took water. The ward is hurt, and the main lane still drains. This is the expensive version of almost."
        else:
            tier = "flood"
            title = "Ward 14 goes under"
            body = "The grates left choked, and the water came up through the houses. A fast scanner is not a map."
        lessons = []
        if self.stats["hidden_missed"] >= 2:
            lessons.append("The scanner kept calling a packed lip a clear road. Those were the frames that filled the houses.")
        if self.stats["wet_crewed"] >= 2:
            lessons.append("Crews spent on shine were not standing on a blockage.")
        if not lessons and tier == "hold":
            lessons.append("You treated the scanner as a witness, not a boss. The misses it was sure about were the ones you walked.")
        frames = self.stats["frames"] or 1
        return {
            "tier": tier,
            "title": title,
            "body": body,
            "lesson": " ".join(lessons),
            "flood": round(flood, 1),
            "homes_flooded": homes_flooded(flood),
            "homes": HOMES,
            "stats": {
                **self.stats,
                "mean_ms": round(self.stats["ms"] / frames, 2),
            },
            "intel": self._intel(),
            "seed": self.seed,
        }


GAMES: dict[str, Game] = {}


def new_game(seed: int | None = None) -> Game:
    game = Game(seed=seed)
    game.start_day()
    GAMES[game.id] = game
    return game


def get_game(game_id: str) -> Game:
    if game_id not in GAMES:
        raise KeyError("no drill with that id")
    return GAMES[game_id]


def _self_check() -> None:
    cases = [
        {"id": "a", "place": "Market Lane", "truth": "blocked_drain", "pred": "blocked_drain", "confidence": 0.9},
        {"id": "b", "place": "School Road", "truth": "wet_road", "pred": "standing_water", "confidence": 0.8},
        {"id": "c", "place": "Clinic Gully", "truth": "hidden_blockage", "pred": "clear", "confidence": 0.93},
        {"id": "d", "place": "Drain 3", "truth": "clear", "pred": "clear", "confidence": 0.88},
    ]
    trusted = resolve_day(cases, ["a", "b"])
    assert trusted["gained"] == POINTS["hidden_blockage"]
    assert trusted["wasted"] == 1
    assert trusted["cleared"] == 1
    skilled = resolve_day(cases, ["a", "c"])
    assert skilled["gained"] == 0
    assert skilled["cleared"] == 2
    assert skilled["wasted"] == 0
    assert homes_flooded(START_FLOOD) == 0
    assert homes_flooded(HOLD_UNDER) == 0
    assert homes_flooded(100) == HOMES
    print("session checks passed")


if __name__ == "__main__":
    _self_check()
