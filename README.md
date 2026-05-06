# Hand ASCII HUD

Hand ASCII HUD is a browser-based, sci-fi hand tracking demo that renders an ASCII globe, particles, and HUD overlays on top of your camera feed. It uses MediaPipe Hands in the browser to detect gestures and drive the visual state machine.

## Features

- Real-time hand tracking via MediaPipe Hands (CDN)
- ASCII globe that resizes with hand distance
- Gesture-driven state machine with blast and butterfly sequence
- HUD overlay, scanlines, and embed code generator

## Getting started

1. Serve the folder with a local web server (camera access requires https or localhost).
   - Example: `python3 -m http.server`
2. Open `http://localhost:8000` in a browser.
3. Click **Initialize** and allow camera access.

## Gestures

- Both index fingers up: summon the globe
- Spread hands: resize the globe
- Left index + right palm: attach the globe to the left hand
- Both fists: blast (particle burst, then ASCII butterfly)

## Embed

Use the **Embed** button in the UI to copy an iframe snippet. The embedded page must be served over https and include `allow="camera"`.

## Tech

- HTML/CSS/JS
- Canvas 2D
- MediaPipe Hands (via CDN)
