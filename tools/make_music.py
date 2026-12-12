"""重新生成游戏音乐：
    python tools/make_music.py "<The Rescue.flac 路径>" "<Practicing the Plan.flac 路径>"
    然后  node tools/embed_music.js && node build.js
需要 ffmpeg（含 libmp3lame、soxr）与 numpy / scipy。两首都出自 Daniel Pemberton《The Rescue》原声，同为 75 BPM（每小节 3.2 s）。
  The Rescue          → 紧张（0:12–1:43 密集鼓点）、自由观察（8:20–11:25）
  Practicing the Plan → 平静（1:23–4:31，无缝循环）、死亡（5:22–5:57，只播一次，保留原曲的自然收尾）
做法：响度拉平 + 小节对齐的无缝循环 + 限幅，所有段统一到 -17 LUFS。
每个输出文件结构： [前奏 pre] + [循环体 body(长 L)] + [循环体开头的复制 head(H)]
游戏里第 N+1 次循环在第 N 次播到 pre+L 时以 offset=pre 起播；两者此刻播放的是完全相同的采样（head 复制），
因此短交叉淡化即可做到采样级无缝，而且与 MP3 编码器前置延迟无关。
循环体首尾已在源时间线上做好了等功率交叉淡化（窗口在循环点之前：[e-X,e) 淡出，[s-X,s) 淡入），
所以 body 末尾 → body 开头本身就是连续的，而 pre 末尾 → body 开头也是原曲的连续音频。"""
import numpy as np, json, sys, subprocess, os
from scipy import signal
from scipy.ndimage import minimum_filter1d, gaussian_filter1d

SR = 44100
import tempfile
FLAC_RESCUE = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser(r'~/Music/Daniel Pemberton - The Rescue (From _The Rescue__Score).flac')
FLAC_PLAN = sys.argv[2] if len(sys.argv) > 2 else os.path.expanduser(r'~/Documents/Codex/2026-12-12/new-chat-3/outputs/Daniel Pemberton - Practicing the Plan.flac')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'music')
TMP = tempfile.mkdtemp()
def load(path, tag):
    raw = os.path.join(TMP, tag + '.raw')
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', path, '-vn', '-ac', '2', '-ar', str(SR), '-f', 'f32le', raw])
    a = np.fromfile(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)
    os.remove(raw)
    return a
# The Rescue 结尾（10:40 以后）有损坏帧，ffmpeg 会报错但前面的音频完整
RESCUE = load(FLAC_RESCUE, 'rescue')
PLAN = load(FLAC_PLAN, 'plan')
S = lambda t: int(round(t * SR))

# ---------- K 加权（BS.1770） ----------
def kfilter(x):
    def hs():
        G, Q, fc = 3.99984385397, 0.7071752369554193, 1681.9744509555319
        A = 10 ** (G / 40); w0 = 2 * np.pi * fc / SR; al = np.sin(w0) / (2 * Q); c = np.cos(w0)
        b = [A * ((A + 1) + (A - 1) * c + 2 * np.sqrt(A) * al), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - 2 * np.sqrt(A) * al)]
        a = [(A + 1) - (A - 1) * c + 2 * np.sqrt(A) * al, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - 2 * np.sqrt(A) * al]
        return b, a
    def hp():
        Q, fc = 0.5003270373253953, 38.13547087613982
        w0 = 2 * np.pi * fc / SR; al = np.sin(w0) / (2 * Q); c = np.cos(w0)
        return [(1 + c) / 2, -(1 + c), (1 + c) / 2], [1 + al, -2 * c, 1 - al]
    y = x
    for b, a in (hs(), hp()): y = signal.lfilter(b, a, y, axis=0)
    return y

HOP = 0.1
def block_power(x, win):
    """每 HOP 秒一个点，窗口 win 秒的 K 加权均方（两声道求和）"""
    z = (kfilter(x) ** 2).sum(1)
    h = S(HOP); n = len(z) // h
    pb = z[:n * h].reshape(n, h).mean(1)
    k = max(1, int(round(win / HOP)))
    return np.convolve(pb, np.ones(k) / k, mode='same')

def integrated_lufs(x):
    """BS.1770 门限积分响度"""
    z = (kfilter(x) ** 2).sum(1)
    h = S(0.1); w = 4
    n = len(z) // h
    pb = z[:n * h].reshape(n, h).mean(1)
    pm = np.array([pb[i:i + w].mean() for i in range(0, n - w + 1)])
    lm = -0.691 + 10 * np.log10(pm + 1e-15)
    pm = pm[lm > -70]; lm = lm[lm > -70]
    rel = -0.691 + 10 * np.log10(pm.mean()) - 10
    return -0.691 + 10 * np.log10(pm[lm > rel].mean())

def gain_curve(x, k=0.8, maxboost=22.0):
    """慢速响度拉平：短时响度(3 s) → 目标偏差压缩到 (1-k)，最小值滤波提前降增益防冲顶，再高斯平滑"""
    p = block_power(x, 3.0)
    L = -0.691 + 10 * np.log10(p + 1e-12)
    g = -k * L
    ref = np.percentile(g, 10)                     # 最响处的增益
    g = np.minimum(g, ref + maxboost)              # 限制最大提升，避免把底噪/混响尾巴拉得过高
    g = minimum_filter1d(g, size=int(round(2.6 / HOP)), mode='nearest')
    g = gaussian_filter1d(g, sigma=0.5 / HOP, mode='nearest')
    return g                                         # dB，每 HOP 一个点（窗口中心对齐）

def apply_gain(x, gdb):
    t_blk = (np.arange(len(gdb)) + 0.5) * HOP
    t = np.arange(len(x)) / SR
    g = 10 ** (np.interp(t, t_blk, gdb) / 20)
    return x * g[:, None]

def limiter(x, ceil_db=-1.5, la_ms=5.0, rel_ms=80.0):
    ceil = 10 ** (ceil_db / 20)
    blk = 44
    n = len(x) // blk + 1
    pad = np.zeros((n * blk, 2)); pad[:len(x)] = x
    pk = np.abs(pad).max(1).reshape(n, blk).max(1)
    r = np.minimum(1.0, ceil / np.maximum(pk, 1e-9))
    la = int(round(la_ms / (blk / SR * 1000)))
    r = minimum_filter1d(r, size=2 * la + 1, mode='nearest')
    a = np.exp(-(blk / SR) / (rel_ms / 1000))
    y = np.empty_like(r); prev = 1.0
    for i in range(n):
        v = r[i]
        prev = v if v < prev else (v + (prev - v) * a)
        y[i] = prev
    y = np.convolve(np.pad(y, la, mode='edge'), np.ones(la) / la, mode='same')[la:-la]
    y = np.minimum(y, r)
    t_blk = (np.arange(n) + 0.5) * blk
    g = np.interp(np.arange(len(x)), t_blk, y)
    return x * g[:, None], (1 - y.min())

def eqpow(n):
    u = (np.arange(n) + 0.5) / n
    return np.sin(u * np.pi / 2), np.cos(u * np.pi / 2)   # fade-in, fade-out

def encode(name, out):
    f32 = os.path.join(TMP, name + '.f32'); out.tofile(f32)
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', f32,
                    '-af', 'aresample=32000:resampler=soxr:precision=28', '-c:a', 'libmp3lame', '-b:a', '96k', '-joint_stereo', '1',
                    '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '1', os.path.join(OUT, name + '.mp3')], check=True)
    os.remove(f32)

def short_term_report(out):
    st = block_power(out.astype(np.float64), 3.0)
    Ls = -0.691 + 10 * np.log10(st + 1e-12)
    print('   short-term LUFS every 4 s:', ' '.join(f'{v:.0f}' for v in Ls[::40]))

def build(name, src, pre_t, s_t, e_t, X, target=-17.0, H=2.0, k=0.8):
    s, e = S(s_t), S(e_t)
    L = e - s; P = s - S(pre_t); nx = S(X)
    # 1) 原始循环体：body[i] = src[s+i]；末尾 X 秒与 [s-X, s) 等功率交叉
    body = src[s:e].copy()
    fin, fout = eqpow(nx)
    body[L - nx:] = src[e - nx:e] * fout[:, None] + src[s - nx:s] * fin[:, None]
    pre = src[s - P:s].copy()
    # 2) 响度拉平：在 [pre, body, body, body] 上计算，循环体取中间那份（首尾都是自身 → 环形一致）
    seq = np.concatenate([pre, body, body, body])
    g = gain_curve(seq, k=k)
    hb = S(HOP)
    i0 = (P + L) // hb; i1 = i0 + int(np.ceil(L / hb)) + 2
    gb_full = g
    t_seq = (np.arange(len(g)) + 0.5) * HOP
    def gain_at(sample_idx):
        return np.interp(sample_idx / SR, t_seq, gb_full)
    gb = gain_at(np.arange(P + L, P + 2 * L))           # 中间那份 body 的增益（环形一致）
    gp = gain_at(np.arange(0, P))                       # 前奏的增益
    if P > 0:
        # 让前奏在接缝处与 body 开头增益相同：最后 3 秒内平滑修正
        delta = gb[0] - gain_at(np.array([P]))[0]
        nr = min(P, S(3.0)); w = np.zeros(P); w[P - nr:] = np.linspace(0, 1, nr) ** 2
        gp = gp + delta * w
    body_l = body * (10 ** (gb / 20))[:, None]
    pre_l = pre * (10 ** (gp / 20))[:, None]
    # 3) 归一到目标积分响度（以循环体为准）
    li = integrated_lufs(body_l)
    norm = 10 ** ((target - li) / 20)
    body_l *= norm; pre_l *= norm
    # 4) 限幅（对 [pre, body, body] 一起做，取中间 body 保证环形一致）
    tmp = np.concatenate([pre_l, body_l, body_l])
    lim, red = limiter(tmp)
    pre_o = lim[:P]; body_o = lim[P + L:P + 2 * L]
    # 前奏末尾用第一份 body 开头的限幅结果衔接（两份几乎相同，限幅只在极少数峰值处起作用）
    out = np.concatenate([pre_o, body_o, body_o[:S(H)]])
    # 前奏最开头 15 ms 淡入（防止从中间切进来时的爆音）
    if P > 0: nf = S(0.015); out[:nf] *= np.linspace(0, 1, nf)[:, None]   # 无前奏时开头就是循环体，不能动（要与 head 复制一致）
    out = np.clip(out, -1, 1).astype(np.float32)
    raw_li = integrated_lufs(src[s:e])
    print(f'{name}: pre {P/SR:.3f}s body {L/SR:.3f}s ({(L/SR)/3.2:.2f} bars) X {X}s | raw {raw_li:.1f} LUFS -> {integrated_lufs(out[P:P+L].astype(np.float64)):.1f} | '
          f'gain range {gb.min()-gb.max():+.1f}..0 dB (rel) | limiter max {20*np.log10(1-red+1e-9):.1f} dB | peak {20*np.log10(np.abs(out).max()):.1f} dBFS')
    short_term_report(out)
    encode(name, out)
    return {'pre': P / SR, 'len': L / SR, 'head': S(H) / SR}

def build_once(name, src, a_t, b_t, hold_t, target=-17.0, k=0.5, maxboost=10.0, fade_in=0.05, fade_out=1.0):
    """不循环的一段（死亡）：轻度响度拉平（保留鼓击的起伏），hold_t 之后增益冻结 → 原曲的自然收尾不被拉高。
    以 [a_t, hold_t+4) 的门限积分响度归一到 target，与循环段一致。"""
    seg = src[S(a_t):S(b_t)].copy()
    g = gain_curve(seg, k=k, maxboost=maxboost)
    ih = int(round((hold_t - a_t) / HOP))
    g[ih:] = g[ih]
    seg_l = apply_gain(seg, g)
    li = integrated_lufs(seg_l[:S(hold_t - a_t + 4.0)])
    seg_l *= 10 ** ((target - li) / 20)
    out, red = limiter(seg_l)
    ni, no = S(fade_in), S(fade_out)
    out[:ni] *= np.linspace(0, 1, ni)[:, None]
    out[-no:] *= np.linspace(1, 0, no)[:, None]
    out = np.clip(out, -1, 1).astype(np.float32)
    print(f'{name}: once {len(out)/SR:.3f}s | raw {integrated_lufs(src[S(a_t):S(hold_t + 4.0)]):.1f} LUFS -> {integrated_lufs(out[:S(hold_t - a_t + 4.0)].astype(np.float64)):.1f} | '
          f'gain range {g.min()-g.max():+.1f}..0 dB (rel) | limiter max {20*np.log10(1-red+1e-9):.1f} dB | peak {20*np.log10(np.abs(out).max()):.1f} dBFS')
    short_term_report(out)
    encode(name, out)
    return {'pre': 0.0, 'len': len(out) / SR, 'head': 0.0, 'once': True}

meta = {}
G0 = 13.26  # The Rescue：75 BPM 网格（每小节 3.2 s）上的小节线
meta['tense'] = build('tense', RESCUE, pre_t=12.03, s_t=13.23, e_t=13.23 + 28 * 3.2, X=0.05)
# Practicing the Plan 同样是 75 BPM，拍点在 0.383 + n·0.8 s。1:26.78 的段落进入与 4:29.18 的重音和声/音色最接近（两拍色度相似度 0.93/0.92），
# 两者相隔 57 小节 → 循环体 57 小节；接缝的 1.6 s 等功率交叉就放在这两拍上。首次从 1:23 起播（前奏 5.4 s），之后 4:30.78 → 1:28.38 循环。
P0 = 0.383
meta['calm'] = build('calm', PLAN, pre_t=83.0, s_t=P0 + 110 * 0.8, e_t=P0 + 110 * 0.8 + 57 * 3.2, X=1.6)
# 死亡：5:22 – 5:57（原曲结尾），只播一次；最后一记重击（5:40.5）之后增益冻结，保留自然淡出
meta['death'] = build_once('death', PLAN, a_t=322.0, b_t=357.0, hold_t=340.6)
# 自由观察模式：8:20.2 – 11:24.7（这一段是自由节奏，没有固定拍子；首尾按和声/音色相似度选点，5 秒等功率交叉）
meta['free'] = build('free', RESCUE, pre_t=500.2, s_t=500.2, e_t=684.7, X=5.0)
json.dump(meta, open(os.path.join(OUT, 'loops.json'), 'w'), indent=1)
print(json.dumps(meta))

import shutil
shutil.rmtree(TMP, ignore_errors=True)
