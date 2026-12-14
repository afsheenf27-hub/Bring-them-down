"""On-device warden for Lantern Hall.

The network reads the last halls you walked and predicts the next one, plus how
sure that route is. Intel OpenVINO compiles the ONNX graph. NumPy is the fallback
when OpenVINO is not installed, which is the hosted screening path.
"""

from __future__ import annotations

import time
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = ROOT / "model" / "warden.onnx"

HALLS = ("northwest", "northeast", "southwest", "southeast")
NEI = {0: (1, 2), 1: (0, 3), 2: (0, 3), 3: (1, 2)}
N = 4
IN_FEATURES = 12
HIDDEN = 32
OUT = 5


def softmax(logits: np.ndarray) -> np.ndarray:
    z = logits - logits.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def sigmoid(logits: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(logits, -20, 20)))


def features_from_history(history: list[int]) -> np.ndarray:
    hist = [int(zone) % N for zone in history][-8:]
    if not hist:
        hist = [0]
    while len(hist) < 8:
        hist.insert(0, hist[0])
    prev_oh = np.zeros(N, dtype=np.float32)
    last_oh = np.zeros(N, dtype=np.float32)
    prev_oh[hist[-2]] = 1.0
    last_oh[hist[-1]] = 1.0
    counts = np.zeros(N, dtype=np.float32)
    for zone in hist:
        counts[zone] += 1.0
    counts /= 8.0
    return np.concatenate([prev_oh, last_oh, counts]).astype(np.float32)


def _walk(rng: np.random.Generator) -> tuple[np.ndarray, int, float]:
    style = int(rng.integers(0, 3))
    circle = (0, 1, 3, 2)
    zone = int(rng.integers(0, N))
    prev = zone
    seq = [zone]
    for _ in range(8):
        options = NEI[zone]
        if style == 1:
            nxt = circle[(circle.index(zone) + 1) % N]
        elif style == 0:
            forward = [item for item in options if item != prev]
            if forward and rng.random() < 0.85:
                nxt = int(forward[0])
            else:
                nxt = int(options[int(rng.integers(0, len(options)))])
        else:
            nxt = int(options[int(rng.integers(0, len(options)))])
        prev, zone = zone, nxt
        seq.append(zone)
    history, label = seq[:-1], seq[-1]
    feat = features_from_history(history)
    speed = float(0.2 + 0.75 * feat[8:].max())
    return feat, label, speed


def _samples(n: int, seed: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    feats, labels, speeds = [], [], []
    for _ in range(n):
        feat, label, speed = _walk(rng)
        feats.append(feat)
        labels.append(label)
        speeds.append(speed)
    return (
        np.stack(feats).astype(np.float32),
        np.asarray(labels, dtype=np.int64),
        np.asarray(speeds, dtype=np.float32),
    )


def forward(features: np.ndarray, weights: dict) -> tuple[np.ndarray, np.ndarray]:
    hidden = np.maximum(features @ weights["W1"] + weights["b1"], 0)
    raw = hidden @ weights["W2"] + weights["b2"]
    return softmax(raw[:, :N]), sigmoid(raw[:, N:OUT])


def train(n: int = 8000, epochs: int = 200, seed: int = 5) -> dict:
    features, hall, speed = _samples(n, seed)
    rng = np.random.default_rng(seed)
    weights = {
        "W1": rng.normal(0, 0.25, size=(IN_FEATURES, HIDDEN)).astype(np.float32),
        "b1": np.zeros(HIDDEN, dtype=np.float32),
        "W2": rng.normal(0, 0.25, size=(HIDDEN, OUT)).astype(np.float32),
        "b2": np.zeros(OUT, dtype=np.float32),
    }
    velocity = {key: np.zeros_like(value) for key, value in weights.items()}
    lr = 0.4
    order = np.arange(n)
    for epoch in range(epochs):
        rng.shuffle(order)
        x = features[order]
        y = hall[order]
        target_speed = speed[order]
        hidden_pre = x @ weights["W1"] + weights["b1"]
        hidden = np.maximum(hidden_pre, 0)
        raw = hidden @ weights["W2"] + weights["b2"]
        probs = softmax(raw[:, :N])
        pred_speed = sigmoid(raw[:, N])
        count = len(y)
        target = np.zeros_like(probs)
        target[np.arange(count), y] = 1.0
        dlogits = (probs - target) / count
        dspeed = ((pred_speed - target_speed) * 0.35) / count
        draw = np.concatenate([dlogits, dspeed[:, None]], axis=1)
        dhidden = draw @ weights["W2"].T
        dhidden[hidden_pre <= 0] = 0
        grads = {
            "W1": x.T @ dhidden,
            "b1": dhidden.sum(axis=0),
            "W2": hidden.T @ draw,
            "b2": draw.sum(axis=0),
        }
        for key, grad in grads.items():
            velocity[key] = 0.9 * velocity[key] + grad.astype(np.float32)
            weights[key] = weights[key] - lr * velocity[key]
        if epoch in (120, 170):
            lr *= 0.4
        if epoch % 40 == 0 or epoch == epochs - 1:
            acc = float((probs.argmax(axis=1) == y).mean())
            print(f"epoch {epoch:3d}  hall acc {acc:.3f}")
    return {key: np.ascontiguousarray(value, dtype=np.float32) for key, value in weights.items()}


def export_onnx(weights: dict, path: Path = MODEL_PATH) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    play = helper.make_tensor_value_info("play", TensorProto.FLOAT, [1, IN_FEATURES])
    hall = helper.make_tensor_value_info("hall", TensorProto.FLOAT, [1, N])
    speed = helper.make_tensor_value_info("speed", TensorProto.FLOAT, [1, 1])
    starts_h = np.array([0], dtype=np.int64)
    ends_h = np.array([N], dtype=np.int64)
    starts_s = np.array([N], dtype=np.int64)
    ends_s = np.array([OUT], dtype=np.int64)
    axes = np.array([1], dtype=np.int64)
    nodes = [
        helper.make_node("Gemm", ["play", "W1", "b1"], ["hidden"], alpha=1.0, beta=1.0),
        helper.make_node("Relu", ["hidden"], ["hidden_relu"]),
        helper.make_node("Gemm", ["hidden_relu", "W2", "b2"], ["raw"], alpha=1.0, beta=1.0),
        helper.make_node("Slice", ["raw", "starts_h", "ends_h", "axes"], ["hall_logits"]),
        helper.make_node("Softmax", ["hall_logits"], ["hall"], axis=1),
        helper.make_node("Slice", ["raw", "starts_s", "ends_s", "axes"], ["speed_logit"]),
        helper.make_node("Sigmoid", ["speed_logit"], ["speed"]),
    ]
    initializers = [
        numpy_helper.from_array(weights["W1"], "W1"),
        numpy_helper.from_array(weights["b1"], "b1"),
        numpy_helper.from_array(weights["W2"], "W2"),
        numpy_helper.from_array(weights["b2"], "b2"),
        numpy_helper.from_array(starts_h, "starts_h"),
        numpy_helper.from_array(ends_h, "ends_h"),
        numpy_helper.from_array(starts_s, "starts_s"),
        numpy_helper.from_array(ends_s, "ends_s"),
        numpy_helper.from_array(axes, "axes"),
    ]
    graph = helper.make_graph(nodes, "lantern_warden", [play], [hall, speed], initializers)
    graph.doc_string = "Lantern Hall warden. Predicts the player's next hall."
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 8
    onnx.checker.check_model(model)
    onnx.save(model, path)
    return path


def load_weights(path: Path = MODEL_PATH) -> dict:
    model = onnx.load(path)
    found = {init.name: numpy_helper.to_array(init) for init in model.graph.initializer}
    return {key: np.ascontiguousarray(found[key], dtype=np.float32) for key in ("W1", "b1", "W2", "b2")}


class Warden:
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
            print("OpenVINO is not installed. The hosted warden uses the NumPy weights.")
            self.runtime = "NumPy"
            self.device = "server"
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
        self.predict([0, 1])

    def predict(self, history: list[int]) -> dict:
        feat = features_from_history(history).reshape(1, IN_FEATURES)
        started = time.perf_counter()
        halls, speed = self._run(feat)
        elapsed = (time.perf_counter() - started) * 1000
        numpy_h, numpy_s = forward(feat, self.weights)
        if not np.isfinite(halls).all() or abs(float(halls.sum()) - 1.0) > 0.05:
            halls, speed = numpy_h, numpy_s
        index = int(np.argmax(halls[0]))
        return {
            "hall": HALLS[index],
            "index": index,
            "probs": {HALLS[i]: float(halls[0, i]) for i in range(N)},
            "speed": float(speed[0, 0]),
            "ms": round(float(elapsed), 2),
        }

    def _run(self, features: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        batch = np.ascontiguousarray(features, dtype=np.float32)
        if self._compiled is None:
            return forward(batch, self.weights)
        result = self._compiled(batch)
        halls = np.asarray(result[self._compiled.output(0)], dtype=np.float32)
        speed = np.asarray(result[self._compiled.output(1)], dtype=np.float32)
        return halls, speed

    def info(self) -> dict:
        return {
            "runtime": self.runtime,
            "version": self.version.split("-")[0],
            "device": self.device,
            "hardware": self.hardware,
            "offline": self.runtime == "OpenVINO",
            "halls": list(HALLS),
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


_WARDEN: Warden | None = None


def get_warden() -> Warden:
    global _WARDEN
    if _WARDEN is None:
        if not MODEL_PATH.exists():
            print("Training the warden. This runs once.")
            export_onnx(train())
        _WARDEN = Warden()
    return _WARDEN


def main() -> None:
    weights = train()
    path = export_onnx(weights)
    print("saved", path)
    features, hall, _speed = _samples(400, seed=99)
    pred, _speeds = forward(features, weights)
    acc = float((pred.argmax(axis=1) == hall).mean())
    print(f"held-out hall accuracy {acc:.3f}")
    if acc < 0.7:
        raise SystemExit("warden did not learn the next-hall rule")
    warden = Warden(path)
    ov_h, ov_s = warden._run(features[:1])
    np_h, np_s = forward(features[:1], weights)
    gap = max(float(np.max(np.abs(ov_h - np_h))), float(np.max(np.abs(ov_s - np_s))))
    print(f"OpenVINO vs NumPy max abs diff {gap:.6f} on {warden.device}")
    if gap > 1e-3:
        raise SystemExit("OpenVINO graph does not match the trained weights")


if __name__ == "__main__":
    main()
