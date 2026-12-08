# PalmPay — Palm Payment Prototype

A college demo of palm enrollment, identity verification and simulated wallet payments using Flask, OpenCV, MediaPipe and ResNet18. This is not a production biometric or real-money payment system.

## Setup (local demonstration)

1. Install Python and PostgreSQL, and create an empty local database.
2. Install requirements: `python -m pip install -r requirements.txt`.
3. Copy `.env.example` to `.env`; set your own database URL, a random secret key and a unique admin password. Never commit `.env`.
4. Obtain the official MediaPipe Hand Landmarker model from https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task and save as `hand_landmarker.task` beside `app.py`.
5. Create an administrator locally with `python create_admin.py` if needed.
6. Run `python main.py` and open http://127.0.0.1:5000.

Original MIT license and copyright: Pallavi G A (2025); see LICENSE. Original SVG illustrations were not included in the source archive and may need to be restored from the original project before running the demo. ResNet18 weights may be downloaded on first use. No real biometric data or real payment credentials should be entered. The application has not been security-audited; matching thresholds and wallet/PIN storage are demo-only.

The public copy removes hardcoded demo passwords and disables automatic administrator creation, self-registration as an administrator, and Flask debug mode. These changes were syntax-checked but not runtime-tested.
