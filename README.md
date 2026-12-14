# Clear the Ward

Game for Good 2026, Track 1, PS01 Rebuild India. A ward worker walks six rooms and keeps five city systems working: flood outlets, traffic lanes, drinking water, drains, and waste collection.

The next room is chosen on this PC by a small network compiled with Intel OpenVINO. It reads which system is behind and how the last room went, then picks that system and a difficulty. The circuit and the rule change with the choice. Inference stays on the machine.

## Setup

Windows, Python 3.12 or newer, Intel CPU. Double-click `play.bat`.

That creates `.venv`, installs `requirements.txt`, trains `model/tutor.onnx` once if it is missing, and opens the game. Leave the console open. The browser opens at http://127.0.0.1:8781 . Close the console to stop it.

```bat
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m engine.tutor
.venv\Scripts\python.exe -u mind-maze\server.py
```

Skip the `engine.tutor` line when `model/tutor.onnx` is already in the repo. It is included.

## How to play

- **W A S D** walks.
- Stand on a white floor tile and press **E**, or click the tile, to turn it.
- Blue is one city line (storm water, a lane, the supply, a drain, or dry waste). Red is the second line when the room has one.
- If the rule says the lines must not meet, a shared tile fails the room.
- A gem with a red cross is a leak or a false outlet. Lighting it does not clear the room.
- The panel names the system the tutor chose. The bars on the right show flood, traffic, water, drains, and waste.

The bottom line shows the OpenVINO runtime, version, execution device, and that inference is offline. On a cloud host without OpenVINO, the same network runs from its NumPy weights and the line says `on the server`.

Cleared rooms are written to a SQLite database at `mind-maze/data/ward.sqlite`. The title shows how many rooms are saved. That file is created on the host and is not committed.

## What is in the repo

- `mind-maze/` is the game and the local server.
- `engine/tutor.py` trains the tutor and exports ONNX. OpenVINO compiles it with `AUTO`. On this PC that lands on CPU. On a Core Ultra machine, AUTO can place it on NPU, GPU, or CPU.
- `model/tutor.onnx` is that network.
- `requirements.txt` pins numpy, Pillow, onnx, and OpenVINO 2026.5.0.

The graph takes 17 numbers about the five city systems and the last room, and outputs which system to practice and how hard to make it.

## Hosted link

Initial screening wants a public link, this GitHub repo, and a demo video. The hosted game does not have to run OpenVINO. The laptop round is where you show OpenVINO offline.

One way to host it is Render. Create a web service from this repo, set the start command to `python -u mind-maze/server.py`, and set the install command to `pip install -r requirements-host.txt`. Render sets `PORT`. The server listens on that port, serves the game, runs the tutor, and stores clears in SQLite.

`requirements.txt` is the Intel laptop install, including OpenVINO. `requirements-host.txt` is the smaller cloud install.

## Lantern Hall (Track 2)

A first-person 3D maze chase. Collect four lanterns and reach the green door. The warden does not patrol a fixed loop. A small network reads the halls you just walked, predicts the next one, and goes there. OpenVINO runs that network on this PC. Double-click `track2.bat`, or run `python -u track2/server.py`. The game opens at http://127.0.0.1:8791 . `model/warden.onnx` is included.

**W** and **S** move. **A** and **D** turn.

## Gameplay video

Record about one minute on this PC (Win+Alt+R):

1. The title, with the five city systems.
2. The tutor line naming the system and level for room 1.
3. Turning tiles until the line reaches its outlet.
4. A later room whose system changed because the first one went up.
5. The OpenVINO line at the bottom.
