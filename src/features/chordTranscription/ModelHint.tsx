import { useEffect, useState } from 'react';
import { beatModel, stemModel, openModelCache } from './modelAssets';

export function ModelHint({ kind }: { kind: 'beat' | 'stem' }) {
  const asset = kind === 'beat' ? beatModel : stemModel;
  const [missing, setMissing] = useState<string>();
  useEffect(() => {
    let active = true;
    async function check() {
      const cache = await openModelCache(asset.cache);
      // Match the loader's cache lookup without consuming the response body.
      try {
        if (!cache) {
          if (active && kind === 'beat') setMissing(asset.url);
          return;
        }
        const cached = await cache.match(asset.url);
        if (active) setMissing(cached ? undefined : asset.url);
      } catch {
        if (active && kind === 'beat') setMissing(asset.url);
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, [asset, kind]);
  if (missing !== asset.url) return null;
  if (kind === 'beat') return <span>首次使用需下载约 220 MB 的模型。</span>;
  return <p>分轨需下载约 181 MB 模型，歌曲在本机分离。</p>;
}
