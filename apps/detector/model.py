import cv2
import numpy as np
import onnxruntime as ort
from pathlib import Path

MODEL_PATH = Path(__file__).parent / "yolov8n.onnx"
INPUT_SIZE = 640
CONF_THRESHOLD = 0.25
NMS_THRESHOLD = 0.45
PERSON_CLASS_IDX = 0  # COCO class 0 = person

_detector: "YOLOv8PersonDetector | None" = None


class YOLOv8PersonDetector:
    def __init__(self, model_path: str = str(MODEL_PATH)) -> None:
        self.session = ort.InferenceSession(
            model_path,
            providers=["CUDAExecutionProvider", "CPUExecutionProvider"],
        )
        self.input_name = self.session.get_inputs()[0].name

    def detect(self, frame: np.ndarray) -> list[dict]:
        """Run person detection. Returns list of {x, y, width, height, confidence}."""
        orig_h, orig_w = frame.shape[:2]
        blob, scale, (pad_w, pad_h) = self._preprocess(frame)

        raw = self.session.run(None, {self.input_name: blob})[0]  # (1, 84, 8400)
        return self._postprocess(raw, orig_w, orig_h, scale, pad_w, pad_h)

    def _preprocess(self, frame: np.ndarray) -> tuple[np.ndarray, float, tuple[int, int]]:
        h, w = frame.shape[:2]
        scale = min(INPUT_SIZE / h, INPUT_SIZE / w)
        new_h, new_w = int(h * scale), int(w * scale)
        resized = cv2.resize(frame, (new_w, new_h))

        pad_w = (INPUT_SIZE - new_w) // 2
        pad_h = (INPUT_SIZE - new_h) // 2
        padded = cv2.copyMakeBorder(
            resized,
            pad_h, INPUT_SIZE - new_h - pad_h,
            pad_w, INPUT_SIZE - new_w - pad_w,
            cv2.BORDER_CONSTANT,
            value=(114, 114, 114),
        )

        # BGR → RGB, HWC → NCHW, normalize 0-1
        blob = np.transpose(padded[:, :, ::-1].astype(np.float32) / 255.0, (2, 0, 1))[np.newaxis]
        return blob, scale, (pad_w, pad_h)

    def _postprocess(
        self,
        raw: np.ndarray,
        orig_w: int,
        orig_h: int,
        scale: float,
        pad_w: int,
        pad_h: int,
    ) -> list[dict]:
        preds = raw[0].T  # (8400, 84)
        person_scores = preds[:, 4 + PERSON_CLASS_IDX]
        mask = person_scores > CONF_THRESHOLD

        if not mask.any():
            return []

        boxes_raw = preds[mask, :4]  # cx, cy, w, h in 640-space
        scores = person_scores[mask]

        # cx,cy,w,h → x1,y1,x2,y2 → unpad → unscale → clip to original dims
        x1 = ((boxes_raw[:, 0] - boxes_raw[:, 2] / 2 - pad_w) / scale).clip(0, orig_w)
        y1 = ((boxes_raw[:, 1] - boxes_raw[:, 3] / 2 - pad_h) / scale).clip(0, orig_h)
        x2 = ((boxes_raw[:, 0] + boxes_raw[:, 2] / 2 - pad_w) / scale).clip(0, orig_w)
        y2 = ((boxes_raw[:, 1] + boxes_raw[:, 3] / 2 - pad_h) / scale).clip(0, orig_h)

        boxes_xywh = np.stack([x1, y1, x2 - x1, y2 - y1], axis=1).tolist()
        indices = cv2.dnn.NMSBoxes(boxes_xywh, scores.tolist(), CONF_THRESHOLD, NMS_THRESHOLD)

        result = []
        for i in (indices.flatten() if len(indices) > 0 else []):
            result.append({
                "x": int(x1[i]),
                "y": int(y1[i]),
                "width": int(x2[i] - x1[i]),
                "height": int(y2[i] - y1[i]),
                "confidence": float(scores[i]),
            })
        return result


def load_model(path: str = str(MODEL_PATH)) -> YOLOv8PersonDetector:
    global _detector
    if _detector is None:
        _detector = YOLOv8PersonDetector(path)
    return _detector
