import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { StemMixer } from '../src/features/chordTranscription/StemMixer';
import { initialListening, level } from '../src/features/chordTranscription/listening';
import { stems } from '../src/features/chordTranscription/stemWave';

it('mixes multiple solos, respects mute and restores levels after bypass', () => {
  let current = initialListening;
  function Panel() {
    const [state, set] = useState(initialListening);
    current = state;
    return (
      <StemMixer
        listening={state}
        adjust={set}
        separation={{ phase: 'ready', message: '' }}
        separate={vi.fn()}
        cancelSeparation={vi.fn()}
      />
    );
  }
  render(<Panel />);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const levels = () => stems.map((id) => level(current.mix, id));
  expect(screen.getAllByRole('slider')).toHaveLength(4);
  expect(screen.getByLabelText('伴奏音量').matches(':disabled')).toBe(true);
  click('混音');
  expect(screen.getAllByRole('slider')).toHaveLength(4);
  fireEvent.change(screen.getByLabelText('伴奏音量'), { target: { value: '35' } });
  expect(current.mode).toBe('mix');
  expect(levels()).toEqual([1, 0.35, 1, 1]);
  click('贝斯独听');
  click('伴奏独听');
  expect(levels()).toEqual([1, 0.35, 0, 0]);
  click('伴奏静音');
  expect(levels()).toEqual([1, 0, 0, 0]);
  click('原曲');
  expect(current.mode).toBe('original');
  expect(screen.getAllByRole('slider')).toHaveLength(4);
  expect(screen.getByLabelText('伴奏音量').matches(':disabled')).toBe(true);
  click('混音');
  expect(levels()).toEqual([1, 0, 0, 0]);
  click('伴奏静音');
  expect(levels()).toEqual([1, 0.35, 0, 0]);
  click('重置');
  expect(levels()).toEqual([1, 1, 1, 1]);
});

it('starts separation from one explicit action and permits cancellation during processing', () => {
  const separate = vi.fn();
  const cancelSeparation = vi.fn();
  const props = {
    listening: initialListening,
    adjust: vi.fn(),
    separate,
    cancelSeparation,
  };
  const { rerender } = render(<StemMixer {...props} separation={{ phase: 'idle', message: '' }} />);
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['开始分轨']);
  fireEvent.click(screen.getByRole('button', { name: '开始分轨' }));
  expect(separate).toHaveBeenCalledOnce();
  rerender(<StemMixer {...props} separation={{ phase: 'processing', message: '正在读取歌曲…' }} />);
  expect(screen.getByRole('progressbar').hasAttribute('value')).toBe(false);
  rerender(
    <StemMixer {...props} separation={{ phase: 'processing', message: '正在分离四轨 42%' }} />,
  );
  expect(screen.getByRole('progressbar')).toHaveProperty('value', 42);
  fireEvent.click(screen.getByRole('button', { name: '取消分离' }));
  expect(cancelSeparation).toHaveBeenCalledOnce();
});
