import { render } from '@mantine-tests/core';
import { act, createElement } from 'react';

/**
 * Up to Mantine 9.9.2, a slider released before its next frame calls `onChangeEnd` first and
 * `onChange` with the last position after. The Mantine installed here may be newer, so the slider is
 * a stand-in and the tests call the two in either order.
 */
type SliderProps = import('@mantine/core').SliderProps;

let slider: SliderProps;

jest.mock('@mantine/core', () => ({
  ...jest.requireActual('@mantine/core'),
  Slider: (props: SliderProps) => {
    if (props.max !== 100) {
      slider = props;
    }
    return null;
  },
}));

// Loaded after the mock, since the transform does not hoist jest.mock. It also drops a React import that
// only JSX uses and refuses an imported name in a type: hence `createElement` and the inline imports.
const { Video } = require('./Video') as typeof import('./Video');

const nextFrame = () =>
  act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

let isPaused: boolean;

beforeEach(() => {
  isPaused = true;
  const set = (paused: boolean) =>
    function (this: HTMLMediaElement) {
      if (isPaused !== paused) {
        isPaused = paused;
        this.dispatchEvent(new Event(paused ? 'pause' : 'play'));
      }
      return Promise.resolve();
    };
  const media = window.HTMLMediaElement.prototype;
  jest.spyOn(media, 'paused', 'get').mockImplementation(() => isPaused);
  jest.spyOn(media, 'play').mockImplementation(set(false));
  jest.spyOn(media, 'pause').mockImplementation(set(true) as () => void);
});

afterEach(() => {
  jest.restoreAllMocks();
});

function setup(ui: import('react').ReactElement, playing: boolean) {
  render(ui);
  const video = document.querySelector('video')!;
  Object.defineProperty(video, 'duration', { configurable: true, value: 60 });
  act(() => {
    video.currentTime = 10;
    video.dispatchEvent(new Event('durationchange'));
    video.dispatchEvent(new Event('timeupdate'));
    if (playing) {
      video.play();
    }
  });
  expect(slider.max).toBe(60);
  expect(slider.value).toBe(10);
  return video;
}

/** What the player shows once the page moves on: the bar must follow the time again. */
function playTo(video: HTMLMediaElement, time: number) {
  act(() => {
    video.currentTime = time;
    video.dispatchEvent(new Event('timeupdate'));
  });
}

describe('Video.Timeline, a quick click', () => {
  it.each([
    ['playing', true],
    ['paused', false],
  ])('seeks and leaves a %s video as it was', async (_name, playing) => {
    const video = setup(createElement(Video, { src: '/a.mp4' }), playing);
    act(() => slider.onChangeEnd!(10));
    act(() => slider.onChange!(40));
    await nextFrame();
    expect(video.currentTime).toBe(40);
    expect(video.paused).toBe(!playing);
    playTo(video, 41);
    expect(slider.value).toBe(41);
  });

  it('takes the next position for a new drag once a frame has passed', async () => {
    const video = setup(createElement(Video, { src: '/a.mp4' }), true);
    act(() => slider.onChangeEnd!(10));
    await nextFrame();
    act(() => slider.onChange!(20));
    expect(video.paused).toBe(true);
    act(() => slider.onChangeEnd!(20));
    expect(video.paused).toBe(false);
    expect(video.currentTime).toBe(20);
  });
});
