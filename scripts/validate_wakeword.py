#!/usr/bin/env python3
"""
validate_wakeword.py — sanity-check a trained openWakeWord "Hey Chef" model
BEFORE bundling it into the app.

Why this exists:
  A wake-word classifier that has collapsed to "always positive" will load and
  run fine, but wake on ANY sound. The app cannot detect this at runtime — the
  numbers look like confident detections. This script catches it offline.

What it checks:
  1. Model I/O names/shapes match what WakeWordEngine.ts expects.
  2. The classifier is DISCRIMINATIVE: fed thousands of random embeddings, a
     healthy model produces a wide spread and plenty of LOW scores. A degenerate
     model never drops below threshold — that's the failure we hit before.
  3. (Optional) If you pass a real "Hey Chef" wav and a negative wav, it runs the
     full openWakeWord-correct feature pipeline and prints both scores so you can
     confirm real separation.

Usage:
  pip install onnxruntime numpy soundfile
  python scripts/validate_wakeword.py \
      --models assets/models \
      [--positive heychef.wav] [--negative noise.wav]

Notes:
  - Feature pipeline here mirrors the FIXED WakeWordEngine.ts exactly:
      * melspec input = raw int16 PCM as float32 (NOT normalised to [-1,1])
      * melspec output transform: x / 10 + 2   (openWakeWord default)
"""
import argparse, sys, os
import numpy as np

try:
    import onnxruntime as ort
except ImportError:
    sys.exit("Install deps first:  pip install onnxruntime numpy soundfile")

MEL_FRAMES, MEL_BINS, CHUNK, FPC = 76, 32, 1280, 5
THRESHOLD = 0.5

def load(models_dir):
    p = lambda n: os.path.join(models_dir, n)
    mel = ort.InferenceSession(p("melspectrogram.onnx"))
    emb = ort.InferenceSession(p("embedding_model.onnx"))
    ww  = ort.InferenceSession(p("hey_chef.onnx"))
    return mel, emb, ww

def check_io(mel, emb, ww):
    ok = True
    def names(s): return [i.name for i in s.get_inputs()], [o.name for o in s.get_outputs()]
    mi, mo = names(mel); ei, eo = names(emb); wi, wo = names(ww)
    expect = [("melspectrogram", mi, mo, "input", "output"),
              ("embedding",      ei, eo, "input_1", "conv2d_19"),
              ("hey_chef",       wi, wo, "embedding", "confidence")]
    for label, ins, outs, exp_in, exp_out in expect:
        if exp_in not in ins or exp_out not in outs:
            print(f"  [FAIL] {label}: expected in='{exp_in}' out='{exp_out}', got in={ins} out={outs}")
            ok = False
        else:
            print(f"  [ok]   {label}: in='{exp_in}' out='{exp_out}'")
    return ok

def discriminative_test(ww, n=20000, seed=123):
    rng = np.random.default_rng(seed)
    mn, lows = 1.0, 0
    for _ in range(n):
        scale = rng.choice([0.1, 0.5, 1, 2, 5, 10, 20, 50])
        center = rng.choice([-5, -2, 0, 2, 5])
        v = rng.normal(center, scale, (1, 16, 96)).astype(np.float32)
        o = float(np.array(ww.run(None, {"embedding": v})[0]).flatten()[0])
        mn = min(mn, o)
        lows += (o < THRESHOLD)
    pct = 100 * lows / n
    print(f"  random-input min score : {mn:.4f}")
    print(f"  fraction below {THRESHOLD}    : {pct:.2f}%  ({lows}/{n})")
    if lows == 0:
        print("  [FAIL] classifier NEVER scores below threshold → DEGENERATE (always-on).")
        print("         Retrain with sufficient NEGATIVE/background audio. Do not ship.")
        return False
    print("  [ok]   classifier can produce negatives — not collapsed.")
    return True

def features(mel, pcm_int16, transform=True):
    spec = mel.run(None, {"input": pcm_int16.astype(np.float32)[None, :]})[0]
    s = np.squeeze(spec)
    return (s / 10 + 2) if transform else s

def score_wav(mel, emb, ww, path):
    import soundfile as sf
    audio, sr = sf.read(path, dtype="int16")
    if audio.ndim > 1: audio = audio[:, 0]
    if sr != 16000:
        print(f"  [warn] {path} is {sr}Hz; resample to 16000 for accurate results.")
    mbuf = np.full((MEL_FRAMES, MEL_BINS), 2.0, np.float32)   # mel ring buffer
    ebuf = np.zeros((16, 96), np.float32)                     # embedding window
    mloaded = 0; eloaded = 0; best = 0.0
    n = len(audio) // CHUNK
    for c in range(n):
        chunk = audio[c*CHUNK:(c+1)*CHUNK]
        f = features(mel, chunk, transform=True).reshape(FPC, MEL_BINS)
        mbuf = np.roll(mbuf, -FPC, axis=0); mbuf[-FPC:] = f
        mloaded = min(mloaded + FPC, MEL_FRAMES)
        if mloaded < MEL_FRAMES: continue
        e = emb.run(None, {"input_1": mbuf[None, :, :, None]})[0]
        ebuf = np.roll(ebuf, -1, axis=0); ebuf[-1] = np.array(e).reshape(96)
        eloaded = min(eloaded + 1, 16)
        if eloaded < 16: continue
        conf = float(np.array(ww.run(None, {"embedding": ebuf[None, :, :]})[0]).flatten()[0])
        best = max(best, conf)
    return best

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", default="assets/models")
    ap.add_argument("--positive")
    ap.add_argument("--negative")
    a = ap.parse_args()

    mel, emb, ww = load(a.models)
    print("1) I/O contract"); ok_io = check_io(mel, emb, ww)
    print("\n2) Discriminative test"); ok_disc = discriminative_test(ww)

    if a.positive or a.negative:
        print("\n3) Real-audio check (full fixed pipeline)")
        if a.positive:
            print(f"  positive '{a.positive}' best score: {score_wav(mel, emb, ww, a.positive):.4f}  (want HIGH, >=0.5)")
        if a.negative:
            print(f"  negative '{a.negative}' best score: {score_wav(mel, emb, ww, a.negative):.4f}  (want LOW, <0.5)")

    print("\nRESULT:", "PASS" if (ok_io and ok_disc) else "FAIL — fix before bundling")
    sys.exit(0 if (ok_io and ok_disc) else 1)

if __name__ == "__main__":
    main()