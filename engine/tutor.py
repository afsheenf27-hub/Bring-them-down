"""On-device tutor for Clear the Ward (PS01 Rebuild India).

A small network reads how the ward is doing at five city systems and chooses
the next one to practice, at a difficulty that matches it. Intel OpenVINO
compiles the ONNX graph. A NumPy forward of the same weights is the parity check.
"""

from __future__ import annotations

import time
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = ROOT / "model" / "tutor.onnx"

SKILLS = ("flood", "traffic", "water", "drain", "waste")
N_SKILLS = len(SKILLS)
IN_FEATURES = N_SKILLS * 3 + 2
OUT = N_SKILLS + 1
HIDDEN = 48


def softmax(logits: np.ndarray) -> np.ndarray:
    z = logits - logits.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def sigmoid(logits: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(logits, -20, 20)))


def forward_raw(features: np.ndarray, weights: dict) -> np.ndarray:
    hidden = np.maximum(features @ weights["W1"] + weights["b1"], 0)
    return hidden @ weights["W2"] + weights["b2"]


def forward(features: np.ndarray, weights: dict) -> tuple[np.ndarray, np.ndarray]:
    raw = forward_raw(features, weights)
    return softmax(raw[:, :N_SKILLS]), sigmoid(raw[:, N_SKILLS:OUT])


def _samples(n: int, seed: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    mastery = rng.uniform(0.05, 0.95, size=(n, N_SKILLS)).astype(np.float32)
    attempts = rng.uniform(0.0, 1.0, size=(n, N_SKILLS)).astype(np.float32)
    last_skill = rng.integers(0, N_SKILLS, size=n)
    last_correct = rng.integers(0, 2, size=n).astype(np.float32)
    speed = rng.uniform(0.2, 1.0, size=n).astype(np.float32)
    one_hot = np.zeros((n, N_SKILLS), dtype=np.float32)
    one_hot[np.arange(n), last_skill] = 1.0
    features = np.concatenate(
        [mastery, attempts, last_correct[:, None], speed[:, None], one_hot],
        axis=1,
    ).astype(np.float32)

    skill = np.zeros(n, dtype=np.int64)
    level = np.zeros(n, dtype=np.float32)
    for i in range(n):
        if last_correct[i] < 0.5 and rng.random() < 0.7:
            chosen = int(last_skill[i])
        else:
            chosen = int(np.lexsort((attempts[i], mastery[i]))[0])
        skill[i] = chosen
        level[i] = np.float32(0.18 + 0.72 * mastery[i, chosen])
    return features, skill, level


def train(n: int = 8000, epochs: int = 240, seed: int = 7) -> dict:
    features, skill, level = _samples(n, seed)
    rng = np.random.default_rng(seed)
    weights = {
        "W1": rng.normal(0, 0.2, size=(IN_FEATURES, HIDDEN)).astype(np.float32),
        "b1": np.zeros(HIDDEN, dtype=np.float32),
        "W2": rng.normal(0, 0.2, size=(HIDDEN, OUT)).astype(np.float32),
        "b2": np.zeros(OUT, dtype=np.float32),
    }
    velocity = {key: np.zeros_like(value) for key, value in weights.items()}
    lr = 0.45
    order = np.arange(n)
    for epoch in range(epochs):
        rng.shuffle(order)
        x = features[order]
        y = skill[order]
        target_level = level[order]
        hidden_pre = x @ weights["W1"] + weights["b1"]
        hidden = np.maximum(hidden_pre, 0)
        raw = hidden @ weights["W2"] + weights["b2"]
        probs = softmax(raw[:, :N_SKILLS])
        pred_level = sigmoid(raw[:, N_SKILLS])
        count = len(y)
        target = np.zeros_like(probs)
        target[np.arange(count), y] = 1.0
        dlogits = (probs - target) / count
        dlevel = ((pred_level - target_level) * 0.4) / count
        draw = np.concatenate([dlogits, dlevel[:, None]], axis=1)
        dW2 = hidden.T @ draw
        db2 = draw.sum(axis=0)
        dhidden = draw @ weights["W2"].T
        dhidden[hidden_pre <= 0] = 0
        dW1 = x.T @ dhidden
        db1 = dhidden.sum(axis=0)
        grads = {"W1": dW1, "b1": db1, "W2": dW2, "b2": db2}
        for key, grad in grads.items():
            velocity[key] = 0.9 * velocity[key] + grad.astype(np.float32)
            weights[key] = weights[key] - lr * velocity[key]
        if epoch in (140, 200):
            lr *= 0.4
        if epoch % 40 == 0 or epoch == epochs - 1:
            acc = float((probs.argmax(axis=1) == y).mean())
            print(f"epoch {epoch:3d}  skill acc {acc:.3f}")
    return {key: np.ascontiguousarray(value, dtype=np.float32) for key, value in weights.items()}


def export_onnx(weights: dict, path: Path = MODEL_PATH) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    play = helper.make_tensor_value_info("play", TensorProto.FLOAT, [1, IN_FEATURES])
    skill = helper.make_tensor_value_info("skill", TensorProto.FLOAT, [1, N_SKILLS])
    level = helper.make_tensor_value_info("level", TensorProto.FLOAT, [1, 1])
    starts_s = np.array([0], dtype=np.int64)
    ends_s = np.array([N_SKILLS], dtype=np.int64)
    starts_l = np.array([N_SKILLS], dtype=np.int64)
    ends_l = np.array([OUT], dtype=np.int64)
    axes = np.array([1], dtype=np.int64)
    nodes = [
        helper.make_node("Gemm", ["play", "W1", "b1"], ["hidden"], alpha=1.0, beta=1.0),
        helper.make_node("Relu", ["hidden"], ["hidden_relu"]),
        helper.make_node("Gemm", ["hidden_relu", "W2", "b2"], ["raw"], alpha=1.0, beta=1.0),
        helper.make_node("Slice", ["raw", "starts_s", "ends_s", "axes"], ["skill_logits"]),
        helper.make_node("Softmax", ["skill_logits"], ["skill"], axis=1),
        helper.make_node("Slice", ["raw", "starts_l", "ends_l", "axes"], ["level_logit"]),
        helper.make_node("Sigmoid", ["level_logit"], ["level"]),
    ]
    initializers = [
        numpy_helper.from_array(weights["W1"], "W1"),
        numpy_helper.from_array(weights["b1"], "b1"),
        numpy_helper.from_array(weights["W2"], "W2"),
        numpy_helper.from_array(weights["b2"], "b2"),
        numpy_helper.from_array(starts_s, "starts_s"),
        numpy_helper.from_array(ends_s, "ends_s"),
        numpy_helper.from_array(starts_l, "starts_l"),
        numpy_helper.from_array(ends_l, "ends_l"),
        numpy_helper.from_array(axes, "axes"),
    ]
    graph = helper.make_graph(nodes, "mind_tutor", [play], [skill, level], initializers)
    graph.doc_string = "Clear the Ward tutor. Picks the next city system and difficulty from play so far."
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 8
    onnx.checker.check_model(model)
    onnx.save(model, path)
    return path


def load_weights(path: Path = MODEL_PATH) -> dict:
    model = onnx.load(path)
    found = {init.name: numpy_helper.to_array(init) for init in model.graph.initializer}
    return {key: np.ascontiguousarray(found[key], dtype=np.float32) for key in ("W1", "b1", "W2", "b2")}


class Tutor:
    def __init__(self, path: Path = MODEL_PATH):
        self.path = path
        self.weights = load_weights(path)
        self.runtime = "OpenVINO"
        self.version = ""
        self.device = "CPU"
        self.hardware = {}
        self._compiled = None
        self._load_openvino()

    def _load_openvino(self) -> None:
        try:
            import openvino as ov
        except ImportError:
            print("OpenVINO is not installed. The hosted tutor uses the NumPy weights.")
            self.runtime = "NumPy"
            self.device = "server"
            self.version = ""
            return

        core = ov.Core()
        self.version = str(getattr(ov, "__version__", ""))
        for device in core.available_devices:
            try:
                self.hardware[device] = str(core.get_property(device, "FULL_DEVICE_NAME"))
            except Exception:
                self.hardware[device] = device
        named = ", ".join(f"{key} ({value})" for key, value in self.hardware.items())
        print("OpenVINO", self.version, "devices:", named or "none")
        model = core.read_model(str(self.path))
        last_error = None
        for device in ("AUTO", "CPU"):
            try:
                compiled = core.compile_model(model, device)
                self._compiled = compiled
                self.device = _execution_device(compiled)
                self.runtime = "OpenVINO"
                break
            except Exception as exc:
                last_error = exc
        if self._compiled is None:
            print("OpenVINO compile failed, using the NumPy weights.", last_error)
            self.runtime = "NumPy"
            self.device = "reference"
            return
        self.choose(np.full(N_SKILLS, 0.4, dtype=np.float32), np.zeros(N_SKILLS, dtype=np.float32), 0, 1, 0.5)

    def choose(self, mastery, attempts, last_skill: int, last_correct: int, speed: float):
        mastery = np.resize(np.asarray(mastery, dtype=np.float32).reshape(-1), N_SKILLS)
        attempts = np.resize(np.asarray(attempts, dtype=np.float32).reshape(-1), N_SKILLS)
        one_hot = np.zeros(N_SKILLS, dtype=np.float32)
        if 0 <= last_skill < N_SKILLS:
            one_hot[last_skill] = 1.0
        features = np.concatenate(
            [
                mastery,
                attempts,
                np.array([last_correct, speed], dtype=np.float32),
                one_hot,
            ]
        ).reshape(1, IN_FEATURES)
        started = time.perf_counter()
        skill_p, level = self._run(features)
        elapsed = (time.perf_counter() - started) * 1000
        numpy_p, numpy_level = forward(features, self.weights)
        if not np.isfinite(skill_p).all() or abs(float(skill_p.sum()) - 1.0) > 0.05:
            skill_p, level = numpy_p, numpy_level
        index = int(np.argmax(skill_p[0]))
        difficulty = int(np.clip(round(1 + 4 * float(level[0, 0])), 1, 5))
        return {
            "skill": SKILLS[index],
            "difficulty": difficulty,
            "probs": {SKILLS[i]: float(skill_p[0, i]) for i in range(N_SKILLS)},
            "ms": round(float(elapsed), 2),
        }

    def _run(self, features: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        batch = np.ascontiguousarray(features, dtype=np.float32)
        if self._compiled is None:
            return forward(batch, self.weights)
        result = self._compiled(batch)
        skill = np.asarray(result[self._compiled.output(0)], dtype=np.float32)
        level = np.asarray(result[self._compiled.output(1)], dtype=np.float32)
        return skill, level

    def info(self) -> dict:
        return {
            "runtime": self.runtime,
            "version": self.version.split("-")[0],
            "device": self.device,
            "hardware": self.hardware,
            "offline": self.runtime == "OpenVINO",
            "skills": list(SKILLS),
        }


def _execution_device(compiled) -> str:
    for key in ("EXECUTION_DEVICES", "AUTO_DEVICE_LIST"):
        try:
            value = compiled.get_property(key)
        except Exception:
            continue
        if not value:
            continue
        text = value if isinstance(value, str) else " ".join(str(item) for item in value)
        text = text.replace("(", "").replace(")", "").replace("'", "").replace("[", "").replace("]", "")
        text = " ".join(text.split())
        if text:
            return text
    return "AUTO"


_TUTOR: Tutor | None = None


def get_tutor() -> Tutor:
    global _TUTOR
    if _TUTOR is None:
        if not MODEL_PATH.exists():
            print("Training the tutor. This runs once.")
            weights = train()
            export_onnx(weights)
        _TUTOR = Tutor()
    return _TUTOR


def main() -> None:
    weights = train()
    path = export_onnx(weights)
    print("saved", path)
    features, skill, _level = _samples(400, seed=99)
    pred, _levels = forward(features, weights)
    acc = float((pred.argmax(axis=1) == skill).mean())
    print(f"held-out skill accuracy {acc:.3f}")
    if acc < 0.8:
        raise SystemExit("tutor did not learn the next-skill rule")
    tutor = Tutor(path)
    batch = features[:1]
    ov_skill, ov_level = tutor._run(batch)
    np_skill, np_level = forward(batch, weights)
    gap = max(float(np.max(np.abs(ov_skill - np_skill))), float(np.max(np.abs(ov_level - np_level))))
    print(f"OpenVINO vs NumPy max abs diff {gap:.6f} on {tutor.device}")
    if gap > 1e-3:
        raise SystemExit("OpenVINO graph does not match the trained weights")


if __name__ == "__main__":
    main()
