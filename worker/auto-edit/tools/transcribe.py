"""Word-level transcript of every take in a folder.

    python transcribe.py <raw dir> <out.json> "<prompt with names and terms>"

Apple Silicon: mlx-whisper (fast, local GPU). Elsewhere (GitHub Actions):
faster-whisper on the CPU with the same large-v3-turbo model.
"""
import sys, json, glob, os, subprocess
raw, out, prompt = sys.argv[1], sys.argv[2], sys.argv[3]

try:
    import mlx_whisper
    def words_of(f):
        r = mlx_whisper.transcribe(f, path_or_hf_repo='mlx-community/whisper-large-v3-turbo', language='de',
                                   word_timestamps=True, initial_prompt=prompt)
        ws = [{'w': w['word'], 's': round(w['start'], 2), 'e': round(w['end'], 2)} for seg in r['segments'] for w in seg.get('words', [])]
        return r['text'].strip(), ws
except ImportError:
    import numpy as np
    from faster_whisper import WhisperModel
    model = WhisperModel('large-v3-turbo', device='cpu', compute_type='int8')
    def words_of(f):
        # Decode containers with the same FFmpeg as the renderer. Feed Whisper
        # normalized mono samples directly, including HEVC phone recordings.
        pcm = subprocess.check_output([
            "ffmpeg", "-nostdin", "-v", "error", "-i", f, "-vn", "-map", "0:a:0",
            "-ac", "1", "-ar", "16000", "-f", "f32le", "-"
        ])
        audio = np.frombuffer(pcm, dtype="<f4").copy()
        segs, _ = model.transcribe(audio, language='de', word_timestamps=True, initial_prompt=prompt, vad_filter=False)
        segs = list(segs)
        ws = [{'w': w.word, 's': round(w.start, 2), 'e': round(w.end, 2)} for s in segs for w in (s.words or [])]
        return ''.join(s.text for s in segs).strip(), ws

res = {}
files = sorted(p for p in glob.glob(os.path.join(raw, '*')) if not p.endswith('.part'))
for i, f in enumerate(files, 1):
    audio = subprocess.check_output(['ffprobe','-v','error','-select_streams','a','-show_entries','stream=index','-of','csv=p=0',f])
    text, words = words_of(f) if audio.strip() else ('', [])
    res[f'c{i}'] = {'file': os.path.basename(f), 'text': text, 'words': words}
    print(f'c{i}', os.path.basename(f)[:30], '|', text, flush=True)
json.dump(res, open(out, 'w'), ensure_ascii=False, indent=1)
