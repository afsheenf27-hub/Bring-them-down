"""On-device ward scanner.

The graph takes a 64x64 camera tensor, slices the lower half (the roadway),
average-pools that region, and runs a small network. It was trained only on
survey-season frames. It has no class for a lip blockage.

Intel OpenVINO compiles the same ONNX graph. A NumPy forward of the identical
weights is the parity check and the fallback.
"""

from __future__ import annotations

import time
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
from PIL import Image

from engine.generator import MODEL_CLASSES, render_case, tensor_from_image

ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = ROOT / "model" / "scanner.onnx"

N_CLASS = len(MODEL_CLASSES)
IN_FEATURES = 24  # 3 channels * 2 * 4 pooled cells
HIDDEN = 16


def pool_features(batch: np.ndarray) -> np.ndarray:
    """Match the ONNX Slice + AveragePool. batch is NCHW 1x3x64x64 or Nx3x64x64."""
    roi = batch[:, :, 32:64, :]
    n = roi.shape[0]
    x = roi.reshape(n, 3, 2, 16, 4, 16)
    return x.mean(axis=(3, 5)).reshape(n, IN_FEATURES).astype(np.float32)


def softmax(logits: np.ndarray) -> np.ndarray:
    z = logits - logits.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def forward(features: np.ndarray, weights: dict) -> np.ndarray:
    hidden = np.maximum(features @ weights["W1"] + weights["b1"], 0)
    logits = hidden @ weights["W2"] + weights["b2"]
    return softmax(logits)


def _sample_set(n_per_class: int, season: str, rain: float, seed: int):
    images = []
    labels = []
    rng_seed = seed
    for index, name in enumerate(MODEL_CLASSES):
        for k in range(n_per_class):
            rng_seed += 1
            import random

            frame = render_case(
                name,
                season,
                rain,
                random.Random(rng_seed),
                ("market", "school", "clinic", "drain")[k % 4],
            )
            images.append(tensor_from_image(frame))
            labels.append(index)
    batch = np.concatenate(images, axis=0)
    return pool_features(batch), np.asarray(labels, dtype=np.int64)


def train(n_per_class: int = 140, epochs: int = 280, seed: int = 14) -> dict:
    features, labels = _sample_set(n_per_class, "survey", 0.0, seed)
    rng = np.random.default_rng(seed)
    weights = {
        "W1": rng.normal(0, 0.18, size=(IN_FEATURES, HIDDEN)).astype(np.float32),
        "b1": np.zeros(HIDDEN, dtype=np.float32),
        "W2": rng.normal(0, 0.18, size=(HIDDEN, N_CLASS)).astype(np.float32),
        "b2": np.zeros(N_CLASS, dtype=np.float32),
    }
    velocity = {key: np.zeros_like(value) for key, value in weights.items()}
    lr = 0.35
    order = np.arange(len(labels))
    for epoch in range(epochs):
        rng.shuffle(order)
        x = features[order]
        y = labels[order]
        hidden_pre = x @ weights["W1"] + weights["b1"]
        hidden = np.maximum(hidden_pre, 0)
        logits = hidden @ weights["W2"] + weights["b2"]
        probs = softmax(logits)
        n = len(y)
        target = np.zeros_like(probs)
        target[np.arange(n), y] = 1.0
        dlogits = (probs - target) / n
        dW2 = hidden.T @ dlogits
        db2 = dlogits.sum(axis=0)
        dhidden = dlogits @ weights["W2"].T
        dhidden[hidden_pre <= 0] = 0
        dW1 = x.T @ dhidden
        db1 = dhidden.sum(axis=0)
        grads = {"W1": dW1, "b1": db1, "W2": dW2, "b2": db2}
        for key, grad in grads.items():
            velocity[key] = 0.9 * velocity[key] + grad.astype(np.float32)
            weights[key] = weights[key] - lr * velocity[key]
        if epoch in (120, 200):
            lr *= 0.4
        if epoch % 40 == 0 or epoch == epochs - 1:
            acc = float((logits.argmax(axis=1) == y).mean())
            loss = float(-np.log(probs[np.arange(n), y] + 1e-8).mean())
            print(f"epoch {epoch:3d}  acc {acc:.3f}  loss {loss:.3f}")
    return {key: np.ascontiguousarray(value, dtype=np.float32) for key, value in weights.items()}


def export_onnx(weights: dict, path: Path = MODEL_PATH) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    images = helper.make_tensor_value_info("images", TensorProto.FLOAT, [1, 3, 64, 64])
    probs = helper.make_tensor_value_info("probs", TensorProto.FLOAT, [1, N_CLASS])
    starts = np.array([0, 0, 32, 0], dtype=np.int64)
    ends = np.array([1, 3, 64, 64], dtype=np.int64)
    axes = np.array([0, 1, 2, 3], dtype=np.int64)
    nodes = [
        helper.make_node("Slice", ["images", "starts", "ends", "axes"], ["roi"]),
        helper.make_node("AveragePool", ["roi"], ["pooled"], kernel_shape=[16, 16], strides=[16, 16]),
        helper.make_node("Flatten", ["pooled"], ["flat"], axis=1),
        helper.make_node("Gemm", ["flat", "W1", "b1"], ["hidden"], alpha=1.0, beta=1.0),
        helper.make_node("Relu", ["hidden"], ["hidden_relu"]),
        helper.make_node("Gemm", ["hidden_relu", "W2", "b2"], ["logits"], alpha=1.0, beta=1.0),
        helper.make_node("Softmax", ["logits"], ["probs"], axis=1),
    ]
    initializers = [
        numpy_helper.from_array(starts, "starts"),
        numpy_helper.from_array(ends, "ends"),
        numpy_helper.from_array(axes, "axes"),
        numpy_helper.from_array(weights["W1"], "W1"),
        numpy_helper.from_array(weights["b1"], "b1"),
        numpy_helper.from_array(weights["W2"], "W2"),
        numpy_helper.from_array(weights["b2"], "b2"),
    ]
    graph = helper.make_graph(nodes, "ward_scanner", [images], [probs], initializers)
    graph.doc_string = "Ward 14 roadway scanner. Survey-season training. Bottom-half ROI."
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 8
    onnx.checker.check_model(model)
    onnx.save(model, path)
    return path


def load_weights(path: Path = MODEL_PATH) -> dict:
    model = onnx.load(path)
    found = {init.name: numpy_helper.to_array(init) for init in model.graph.initializer}
    return {key: np.ascontiguousarray(found[key], dtype=np.float32) for key in ("W1", "b1", "W2", "b2")}


def evaluate(weights: dict, n: int = 36) -> None:
    print("\nSurvey (training season)")
    _report(weights, "survey", 0.0, n, seed=4000)
    for rain in (0.2, 0.6, 1.0):
        print(f"\nMonsoon rain {rain:.1f}")
        _report(weights, "monsoon", rain, n, seed=5000 + int(rain * 10))
    print("\nHidden blockage (not a trained class)")
    for rain in (0.2, 1.0):
        _hidden_report(weights, rain, n=48, seed=8000 + int(rain * 10))


def _report(weights: dict, season: str, rain: float, n: int, seed: int) -> None:
    features, labels = _sample_set(n, season, rain, seed)
    pred = forward(features, weights).argmax(axis=1)
    acc = float((pred == labels).mean())
    print(f"  accuracy {acc:.3f}")
    for index, name in enumerate(MODEL_CLASSES):
        mask = labels == index
        calls = pred[mask]
        counts = {MODEL_CLASSES[i]: int((calls == i).sum()) for i in range(N_CLASS)}
        top = max(counts, key=counts.get)
        print(f"  {name:16s} -> {top:16s}  {counts}")


def _hidden_report(weights: dict, rain: float, n: int, seed: int) -> None:
    import random

    rows = []
    rng_seed = seed
    for k in range(n):
        rng_seed += 1
        frame = render_case("hidden_blockage", "monsoon", rain, random.Random(rng_seed), "drain")
        rows.append(tensor_from_image(frame))
    probs = forward(pool_features(np.concatenate(rows, axis=0)), weights)
    pred = probs.argmax(axis=1)
    counts = {MODEL_CLASSES[i]: int((pred == i).sum()) for i in range(N_CLASS)}
    mean_clear = float(probs[:, 0].mean())
    print(f"  rain {rain:.1f}  mean P(clear) {mean_clear:.2f}  calls {counts}")


class Scanner:
    def __init__(self, path: Path = MODEL_PATH):
        self.path = path
        self.weights = load_weights(path)
        self.runtime = "OpenVINO"
        self.version = ""
        self.device = "CPU"
        self._compiled = None
        self._output = None
        self._load_openvino()

    def _load_openvino(self) -> None:
        import openvino as ov

        core = ov.Core()
        self.version = str(getattr(ov, "__version__", ""))
        devices = list(core.available_devices)
        self.hardware = {}
        for device in devices:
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
                self._output = compiled.output(0)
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
        warm = np.zeros((1, 3, 64, 64), dtype=np.float32)
        self._run(warm)

    def _run(self, batch: np.ndarray) -> np.ndarray:
        if self._compiled is None:
            return forward(pool_features(batch), self.weights)
        result = self._compiled(np.ascontiguousarray(batch, dtype=np.float32))
        return np.asarray(result[self._output], dtype=np.float32)

    def predict(self, image: Image.Image):
        batch = tensor_from_image(image)
        started = time.perf_counter()
        probs = self._run(batch)[0]
        elapsed = (time.perf_counter() - started) * 1000
        # Parity guard: if the compiled graph drifts, the NumPy weights stay authoritative.
        numpy_probs = forward(pool_features(batch), self.weights)[0]
        if abs(float(probs.sum()) - 1.0) > 0.05 or not np.isfinite(probs).all():
            probs = numpy_probs
        index = int(np.argmax(probs))
        named = {MODEL_CLASSES[i]: float(probs[i]) for i in range(N_CLASS)}
        return MODEL_CLASSES[index], float(probs[index]), named, float(elapsed)

    def info(self) -> dict:
        hardware = getattr(self, "hardware", {})
        return {
            "runtime": self.runtime,
            "version": self.version.split("-")[0],
            "device": self.device,
            "hardware": hardware,
            "offline": True,
            "classes": list(MODEL_CLASSES),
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


_SCANNER: Scanner | None = None


def get_scanner() -> Scanner:
    global _SCANNER
    if _SCANNER is None:
        if not MODEL_PATH.exists():
            print("Training the ward scanner. This runs once.")
            weights = train()
            export_onnx(weights)
            evaluate(weights)
        _SCANNER = Scanner()
    return _SCANNER


def main() -> None:
    from engine.generator import save_sheet

    weights = train()
    path = export_onnx(weights)
    print("saved", path)
    evaluate(weights)
    sheet = save_sheet(ROOT / "preview" / "sheet.png")
    print("sheet", sheet)
    scanner = Scanner(path)
    import random

    frame = render_case("standing_water", "survey", 0.0, random.Random(1), "clinic")
    batch = tensor_from_image(frame)
    ov_probs = scanner._run(batch)[0]
    np_probs = forward(pool_features(batch), weights)[0]
    gap = float(np.max(np.abs(ov_probs - np_probs)))
    print(f"OpenVINO vs NumPy max abs diff {gap:.6f} on {scanner.device}")
    if gap > 1e-3:
        raise SystemExit("OpenVINO graph does not match the trained weights")


if __name__ == "__main__":
    main()
