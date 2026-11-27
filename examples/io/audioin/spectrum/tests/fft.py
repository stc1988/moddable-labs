"""Run with python3 examples/io/audioin/spectrum/tests/fft.py (requires cc)."""
import ctypes
import math
from pathlib import Path
import subprocess
import tempfile

with tempfile.TemporaryDirectory() as directory:
    library = str(Path(directory) / "spectrum.so")
    source = Path(__file__).resolve().parents[5] / "modules/audio-spectrum/portable/spectrum.c"
    subprocess.run([
        "cc", "-std=c99", "-Wall", "-Wextra", "-Werror", "-shared", "-fPIC",
        str(source), "-lm", "-o", library,
    ], check=True)
    analyze = ctypes.CDLL(library).spectrumAnalyze
    analyze.argtypes = [ctypes.POINTER(ctypes.c_int16), ctypes.POINTER(ctypes.c_float)]
    analyze.restype = ctypes.c_int32
    samples = (ctypes.c_int16 * 512)()
    levels = (ctypes.c_float * 32)()
    for constant in (0, 10000):
        for i in range(512):
            samples[i] = constant
        assert analyze(samples, levels) == 0
        assert all(value == -80 for value in levels), list(levels)
    edges = [1]
    for i in range(1, 32):
        edges.append(max(edges[-1] + 1, math.floor(170 ** (i / 32) + 0.5)))
    edges.append(171)
    for frequency_bin in (4, 16, 64, 128, 169):
        for i in range(512):
            samples[i] = round(16384 * math.sin(2 * math.pi * frequency_bin * i / 512))
        assert analyze(samples, levels) == 0
        peak = max(range(32), key=lambda band: levels[band])
        assert edges[peak] <= frequency_bin < edges[peak + 1], (frequency_bin, peak)
        assert abs(levels[peak] + 6.0206) < 0.02, levels[peak]
    # A tone above the display range should not reappear in a visible band.
    for i in range(512):
        samples[i] = round(16384 * math.sin(2 * math.pi * 220 * i / 512))
    assert analyze(samples, levels) == 0
    assert max(levels) < -70, list(levels)
    print("PASS: silence, DC rejection, five known-frequency -6 dBFS tones")
