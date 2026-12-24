import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ModelHint } from '../src/features/chordTranscription/ModelHint';
import { beatModel, stemModel, loadAsset } from '../src/features/chordTranscription/modelAssets';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['beat', beatModel, '220 MB'],
  ['stem', stemModel, '181 MB'],
] as const)('checks the current %s model when the panel opens', async (kind, asset, size) => {
  const keys = vi.fn().mockResolvedValueOnce([asset.url]).mockResolvedValueOnce([]);
  const open = vi.fn().mockResolvedValue({ keys });
  vi.stubGlobal('caches', { open });
  const panel = render(<ModelHint kind={kind} />);
  await act(async () => {});
  expect(open).toHaveBeenCalledWith(asset.cache);
  expect(keys).toHaveBeenCalledWith(asset.url);
  expect(screen.queryByText(/MB/)).toBeNull();
  panel.unmount();
  render(<ModelHint kind={kind} />);
  expect(await screen.findByText(new RegExp(size))).toBeTruthy();
});

it('only announces a download on cache miss', async () => {
  const match = vi
    .fn()
    .mockResolvedValueOnce(new Response('cached'))
    .mockResolvedValueOnce(undefined);
  const put = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('caches', { open: async () => ({ match, put }) });
  const fetch = vi.fn().mockResolvedValue(new Response('new'));
  vi.stubGlobal('fetch', fetch);
  const notify = vi.fn();
  await loadAsset(beatModel, notify);
  expect(fetch).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
  await loadAsset(beatModel, notify);
  expect(notify).toHaveBeenCalledOnce();
  expect(put).toHaveBeenCalledOnce();
});
