# Bring Them Down

Game for Good 2026, track PS01 (Rebuild India). A three-floor clinic is flooding. Five people are still upstairs. Walk each one down the yellow stairs to the green street door before the water covers their floor.

The ceiling scanner runs on this PC with Intel OpenVINO. It was trained on survey frames, and it can call a room empty while a person is standing in it. If you can see them, take them.

## How to submit

This is a browser game. Submit the GitHub repository, this setup, and a gameplay video. The game is hosted by the local server below. The model has to run on an Intel Windows PC, so a static web host cannot replace that server. Shortlisted projects are re-run on Intel AI PCs.

## Setup

Windows, Python 3.12 or newer, Intel CPU. Double-click `play.bat`.

That script creates `.venv`, installs `requirements.txt`, trains `model/scanner.onnx` once if it is missing, and starts the game. Leave the console open. The browser opens at http://127.0.0.1:8755 . Close the console to stop it.

Same thing from a terminal:

```bat
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m engine.model
.venv\Scripts\python.exe -u rescue\server.py
```

Skip the `engine.model` line when `model/scanner.onnx` is already in the repo. It is included.

## How to play

The title screen states the goal before the round starts.

- **W A S D** walks.
- **Arrow up** and **arrow down** look up and down. Click the picture once and the mouse does that too.
- Walk up to a person and press **E**. They follow you. One person at a time.
- The yellow floor is the stairs. **Q** goes up. **E** goes down.
- The green floor is the street door, ground floor only. Walk them onto it.
- The blue bar under the goal is the water. It climbs the street, then floor 1, then floor 2. You can see it on the floor. Anyone still standing there when it covers them is trapped.

The bottom line shows the OpenVINO runtime, version, execution device, and that inference is offline.

## What is in the repo

- `rescue/` is the game: the page, the clinic, and the local host (`rescue/server.py`).
- `engine/model.py` trains the scanner and exports ONNX. `engine/generator.py` draws the frames it sees.
- `model/scanner.onnx` is that network. OpenVINO compiles it on this machine with `AUTO`. On this PC that lands on CPU. On a Core Ultra machine, AUTO can place it on NPU, GPU, or CPU.
- `requirements.txt` pins numpy, Pillow, onnx, and OpenVINO 2026.5.0.

The graph takes a 64×64 frame, slices the lower half, average-pools it, and classifies clear / wet asphalt / standing water / garbage / blocked drain. A person in the room is not one of those classes, which is why the scanner can be wrong while you are looking at them.

## Gameplay video

A video is required. Record about one minute on this PC (Win+Alt+R, or Xbox Game Bar):

1. The title screen, with the goal and the controls.
2. Devi in the hall. Press E so she follows.
3. The yellow stairs, then E to go down, with the blue water on the floor and the rising bar.
4. The bottom line that names OpenVINO, the device, and offline.
5. The green street door, and the safe count changing.
