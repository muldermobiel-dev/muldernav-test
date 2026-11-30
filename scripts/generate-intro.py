"""Recreate MulderNav's original noise sweep and sub-bass impact as a local WAV."""
from pathlib import Path
import math
import random
import struct
import wave

rate = 32000
seconds = 3.25
rng = random.Random(24)
samples = []
x1 = x2 = y1 = y2 = phase = 0.0
def ramp(t, a, b, va, vb):
    return va * (vb / va) ** max(0, min(1, (t-a)/(b-a)))
for i in range(round(rate*seconds)):
    t = i/rate
    freq = ramp(t,0,1.35,180,4200) if t <= 1.35 else ramp(t,1.35,2.6,4200,350)
    omega = 2*math.pi*freq/rate
    alpha = math.sin(omega)/(2*.7)
    a0 = 1+alpha
    # RBJ constant-peak-gain bandpass, equivalent to the original Web Audio sweep.
    x = rng.random()*2-1
    filtered = (alpha*x-alpha*x2+2*math.cos(omega)*y1-(1-alpha)*y2)/a0
    x2,x1,y2,y1 = x1,x,y1,filtered
    noise_gain = ramp(t,0,1.3,.001,.28) if t <= 1.3 else ramp(t,1.3,2.8,.28,.001)
    noise = filtered*noise_gain if t < 3 else 0
    bass = hit = 0
    if 1.35 <= t < 2.9:
        bass_freq = ramp(t,1.35,2.4,95,32)
        phase += 2*math.pi*bass_freq/rate
        gain = .001+(.75-.001)*(t-1.35)/.04 if t < 1.39 else ramp(t,1.39,2.8,.75,.001)
        bass = math.sin(phase)*gain
    if 1.35 <= t < 1.75:
        hit = x*ramp(t,1.35,1.65,.3,.001)
    value = max(-.95,min(.95,(noise+bass+hit)*.45))
    samples.append(round(value*32767))
target = Path(__file__).resolve().parents[1]/'android/app/src/main/res/raw/intro.wav'
target.parent.mkdir(parents=True,exist_ok=True)
with wave.open(str(target),'wb') as out:
    out.setnchannels(1)
    out.setsampwidth(2)
    out.setframerate(rate)
    out.writeframes(struct.pack('<'+'h'*len(samples),*samples))
print(f'{target.name}: {seconds:.2f}s, peak {max(abs(x) for x in samples)/32767:.3f}')
