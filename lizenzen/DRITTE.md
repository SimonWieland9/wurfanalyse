# Mitgelieferte Software und Modelle

| Dateien | Herkunft | Lizenz |
|---|---|---|
| `modell/koerper.wasm` | MediaPipe Pose Landmarker (heavy), `pose_landmarks_detector.tflite`, Google. Unverändert, nur umbenannt | Apache-2.0 |
| `modell/person.wasm` | MediaPipe Pose, Personenerkennung, Google. Für LiteRT.js aufbereitet und umbenannt | Apache-2.0 |
| `rt/` | [LiteRT.js](https://www.npmjs.com/package/@litertjs/core) 2.6.0, Google | Apache-2.0 |
| `rtm/m26a.wasm`, `rtm/m26b.wasm` | [RTMPose-m](https://huggingface.co/Tau-J/RTMPose) Halpe26 256x192, OpenMMLab. Gewichte als float16 gespeichert, in zwei Teile zerlegt und umbenannt | Apache-2.0 |
| `rtm/ort.js`, `rtm/ort-wasm.js`, `rtm/ort-wasm.wasm` | [ONNX Runtime Web](https://www.npmjs.com/package/onnxruntime-web), Microsoft. Umbenannt | MIT |

Die Lizenztexte stehen in [Apache-2.0.txt](Apache-2.0.txt) und [MIT-onnxruntime.txt](MIT-onnxruntime.txt).
