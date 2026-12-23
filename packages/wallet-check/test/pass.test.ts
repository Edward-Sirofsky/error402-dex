import { describe, expect, it } from 'vitest';
import { passFields } from '../src/pass';

const field = (top: number) => { const runs: { frames: Keyframe[]; options: KeyframeAnimationOptions }[] = []; return { offsetTop: top, runs, animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => { runs.push({ frames, options }); } }; };
const box = (...fields: ReturnType<typeof field>[]) => ({ querySelectorAll: () => fields }) as unknown as Element;

describe('passing swap fields', () => {
  it('starts each field where the other one was and always ends at rest', () => {
    const pay = field(10), receive = field(110); passFields(box(pay, receive), false);
    expect(pay.runs[0].frames[0].transform).toBe('translateY(100px)');
    expect(receive.runs[0].frames[0].transform).toBe('translateY(-100px)');
    for (const f of [pay, receive]) { expect(f.runs).toHaveLength(1); expect(f.runs[0].frames.at(-1)!.transform).toBe('none'); expect(f.runs[0].options.fill).toBeUndefined(); }
  });
  it('does nothing for people who asked for less motion, or when a field is missing', () => {
    const pay = field(10), receive = field(110); passFields(box(pay, receive), true); passFields(box(pay), false); passFields(null, false);
    expect(pay.runs).toHaveLength(0); expect(receive.runs).toHaveLength(0);
  });
});
