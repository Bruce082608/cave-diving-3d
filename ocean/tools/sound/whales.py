"""把两段水下实录剪成游戏里用的鲸声，写进 ocean/assets/sound。需要 numpy 和 ffmpeg。
python ocean/tools/sound/whales.py 录音目录      （目录里没有原始录音时会给出下载地址）
原始录音：NOAA Fisheries, Northeast Fisheries Science Center, Passive Acoustics Branch（文件名里的 NOAA-PAGroup 表示由该机构自己录制）。
美国联邦政府雇员职务作品，按 17 U.S.C. § 105 不受版权保护，可用于收费游戏；录音库页面请求注明出处，已写进「音乐与署名」。
  座头鲸歌声  https://www.fisheries.noaa.gov/s3/2023-04/Meno-song-NOAA-PAGroup-13-humpback-clip.mp3
  抹香鲸嗒声  https://www.fisheries.noaa.gov/s3/2023-04/Phma-clicks-NOAA-PAGroup-01-sperm-clip.mp3
"""
import sys, subprocess, pathlib
import numpy as np
SRC, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[2] / 'assets/sound'
OUT.mkdir(parents=True, exist_ok=True)


def load(name, sr):
    f = SRC / name
    if not f.exists(): sys.exit(f'缺少 {name}，请从 https://www.fisheries.noaa.gov/s3/2023-04/{name} 下载')
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)


def band(x, sr, lo, hi):
    X, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / sr)
    return np.fft.irfft(X / (1 + (lo / np.maximum(f, 1)) ** 6) / (1 + (f / hi) ** 8), len(x))


def save(name, x, sr, rate, peak=.8):
    x = x / np.abs(x).max() * peak
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-b:a', rate, str(OUT / f'{name}.mp3')], input=x.astype(np.float32).tobytes(), check=True)
    print(name, f'{len(x) / sr:.1f}s', (OUT / f'{name}.mp3').stat().st_size // 1024, 'KB')


# 座头鲸：按乐句切成五段，轻的音节提一提，首尾渐隐。原录音只到 4 千赫
sr = 16000
x = band(load('Meno-song-NOAA-PAGroup-13-humpback-clip.mp3', sr), sr, 95, 3900)
for i, (a, b) in enumerate([(.8, 11.4), (12.2, 20.0), (20.2, 33.1), (33.7, 41.2), (43.3, 54.3)], 1):
    y = x[int(a * sr):int(b * sr)].copy(); w = int(.12 * sr)
    e = np.sqrt(np.convolve(y ** 2, np.ones(w) / w, 'same')); top = e.max()
    y *= np.minimum((np.maximum(e, 1e-6) / top) ** -.4, 4) * np.clip((e / top - .004) / .02, 0, 1) ** .5        # 静处不抬底噪
    n = int(.35 * sr); y[:n] *= np.linspace(0, 1, n) ** 2; y[-n:] *= np.linspace(1, 0, n) ** 2
    save(f'song{i}', y, sr, '56k')

# 抹香鲸：找出每一下嗒声，只留下它和身后二十几毫秒，其余底噪去掉。click 是六下单独的，coda 是一串，creak 是逼近猎物时的急促连击
sr = 48000
x = band(load('Phma-clicks-NOAA-PAGroup-01-sperm-clip.mp3', sr), sr, 1100, 20000); hp = np.abs(band(x, sr, 2500, 20000)); w = 96
m = hp[:len(hp) // w * w].reshape(-1, w).max(1); md = np.median(m)
hit = [i * w for i in range(1, len(m) - 1) if m[i] > md * 5 and m[i] == m[max(0, i - 5):i + 6].max()]
pre, post = int(.0025 * sr), int(.026 * sr)
gate = np.zeros(len(x))
for h in hit: gate[h - pre:h + post] = np.maximum(gate[h - pre:h + post], np.r_[np.linspace(0, 1, pre), np.exp(-np.arange(post) / (.008 * sr))])
g = x * gate; print('嗒声', len(hit), '下')
cut = lambda a, b: g[int(a * sr):int(b * sr)]
save('creak', cut(.18, .92), sr, '96k'); save('coda', cut(2.08, 3.02), sr, '96k')
solo = [h for h in hit if 2.08 * sr < h < 2.7 * sr or .6 * sr < h < .9 * sr][:6]; slot = int(.1 * sr); y = np.zeros(slot * len(solo))
for k, h in enumerate(solo): c = g[h - pre:h + post]; y[k * slot + 480:k * slot + 480 + len(c)] = c / np.abs(c).max()
save('click', y, sr, '96k'); print('click 每下占 0.1 秒，共', len(solo), '下')
