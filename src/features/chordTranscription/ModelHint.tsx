import { useEffect, useState } from 'react';
import { beatModel, stemModel, openModelCache } from './modelAssets';

export function ModelHint({ kind }: { kind: 'beat' | 'stem' }) {
  const asset = kind === 'beat' ? beatModel : stemModel;
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let active = true;
    async function check() {
      const cache = await openModelCache(asset.cache);
      // Inspect the matching key without reading the model into memory.
      const keys = await cache?.keys(asset.url).catch(() => undefined);
      if (active) setMissing(!keys?.length);
    }
    void check();
    return () => {
      active = false;
    };
  }, [asset]);
  if (!missing) return null;
  return (
    <p>
      {kind === 'beat'
        ? '增强分析需下载约 220 MB 模型。'
        : '分轨需下载约 181 MB 模型，歌曲在本机分离。'}
    </p>
  );
}
