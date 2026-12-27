export function normalizePeak(pcm: Float32Array) {
  let peak = 0;
  for (const sample of pcm) peak = Math.max(peak, Math.abs(sample));
  if (!peak || !Number.isFinite(peak)) throw new Error('无有效音频');
  for (let i = 0; i < pcm.length; i++) pcm[i] /= peak;
}

export function readKey(scores: Float32Array, keyMap: string[]): string {
  if (
    scores.length !== 24 ||
    !scores.every(Number.isFinite) ||
    Math.max(...scores) === Math.min(...scores)
  )
    throw new Error('无法判断调性');
  const label = keyMap[scores.indexOf(Math.max(...scores))];
  const match = /^([A-G][#b♯♭]?)\s+(major|minor)$/i.exec(label);
  if (!match) throw new Error('未知调性');
  return (
    match[1][0].toUpperCase() +
    match[1].slice(1) +
    (match[2].toLowerCase() === 'major' ? ' 大调' : ' 小调')
  );
}
