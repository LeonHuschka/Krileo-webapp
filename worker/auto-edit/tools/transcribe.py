import sys, json, glob, os, mlx_whisper
raw, out, prompt = sys.argv[1], sys.argv[2], sys.argv[3]
res = {}
for i, f in enumerate(sorted(glob.glob(os.path.join(raw, '*'))), 1):
    r = mlx_whisper.transcribe(f, path_or_hf_repo='mlx-community/whisper-large-v3-turbo', language='de', word_timestamps=True, initial_prompt=prompt)
    words = [{'w': w['word'], 's': round(w['start'], 2), 'e': round(w['end'], 2)} for seg in r['segments'] for w in seg.get('words', [])]
    res[f'c{i}'] = {'file': os.path.basename(f), 'text': r['text'].strip(), 'words': words}
    print(f'c{i}', os.path.basename(f)[:30], '|', r['text'].strip(), flush=True)
json.dump(res, open(out, 'w'), ensure_ascii=False, indent=1)
