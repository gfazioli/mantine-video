import { render, screen, userEvent } from '@mantine-tests/core';
import React, { act, Activity, useState } from 'react';
import { VideoCaptionsButton } from './components';
import { useVideo } from './use-video';
import { Video, type VideoTextTrack } from './Video';
import { VideoProvider, type VideoContextValue } from './Video.context';

/**
 * jsdom has no TextTrack API: `video.textTracks` stays empty with a `<track>` in the DOM and has no
 * `addEventListener`. So the player gets a fake list, installed before render. What a browser does
 * with a `default` track is played by `browserTurnsOnDefault`; that Chromium, Firefox and Safari
 * really do it was measured in each of them.
 */
class FakeTextTrack {
  mode = 'disabled';

  constructor(
    public language: string,
    public kind = 'captions'
  ) {}
}

/** Array-like, exactly as a live `TextTrackList` is, and it tells its listeners when it changes. */
class FakeTrackList extends EventTarget {
  [index: number]: FakeTextTrack;
  length = 0;

  set(tracks: FakeTextTrack[], isChangePending = false) {
    const before = Array.from(this);
    for (let i = 0; i < Math.max(this.length, tracks.length); i += 1) {
      this[i] = tracks[i];
    }
    this.length = tracks.length;
    // One event for each track, the ones that went first, as in a browser.
    const report = (type: string, changed: FakeTextTrack[]) =>
      changed.forEach((track) => this.dispatchEvent(Object.assign(new Event(type), { track })));
    act(() => {
      if (isChangePending) {
        this.dispatchEvent(new Event('change'));
      }
      report(
        'removetrack',
        before.filter((track) => !tracks.includes(track))
      );
      report(
        'addtrack',
        tracks.filter((track) => !before.includes(track))
      );
    });
  }
}

const originalDescriptor = Object.getOwnPropertyDescriptor(
  window.HTMLMediaElement.prototype,
  'textTracks'
);

function installTracks(tracks: FakeTextTrack[]) {
  const list = new FakeTrackList();
  list.set(tracks);
  Object.defineProperty(window.HTMLMediaElement.prototype, 'textTracks', {
    configurable: true,
    get: () => list,
  });
  return list;
}

/** jsdom gives a `<track>` no `track`: link the elements to the fake ones, in order. */
function linkElements(...tracks: FakeTextTrack[]) {
  document.querySelectorAll('video > track').forEach((element, index) => {
    Object.defineProperty(element, 'track', { configurable: true, value: tracks[index] });
  });
}

afterEach(() => {
  if (originalDescriptor) {
    Object.defineProperty(window.HTMLMediaElement.prototype, 'textTracks', originalDescriptor);
  } else {
    delete (window.HTMLMediaElement.prototype as unknown as Record<string, unknown>).textTracks;
  }
});

describe("The viewer's choice of captions", () => {
  const clip = (...languages: string[]) => languages.map((language) => new FakeTextTrack(language));
  /** The languages that are on, with the mode of each. */
  const on = (tracks: FakeTextTrack[]) =>
    tracks.filter((track) => track.mode !== 'disabled').map((t) => `${t.language}:${t.mode}`);

  /** A player, with each step reported as a browser reports it. */
  function play(first: FakeTextTrack[], defaultLanguage?: string) {
    let count = 0;
    let setTracks: (tracks: VideoTextTrack[]) => void;
    const entries = (tracks: FakeTextTrack[], isDefault?: string) => {
      count += 1;
      return tracks.map(({ language }) => ({
        src: `/${count}-${language}.vtt`,
        srcLang: language,
        default: language === isDefault,
      }));
    };
    const initial = entries(first, defaultLanguage);
    function Player() {
      const [tracks, set] = useState<VideoTextTrack[]>(initial);
      setTracks = set;
      return <Video src="/v.mp4" tracks={tracks} />;
    }
    const list = installTracks(first);
    render(<Player />);
    linkElements(...first);
    const reportChange = () => act(() => void list.dispatchEvent(new Event('change')));

    return {
      /** Chromium and Safari do this when a track arrives, and Safari at the first play too. */
      browserTurnsOnDefault() {
        document.querySelectorAll('video > track').forEach((element) => {
          if ((element as HTMLTrackElement).default) {
            (element as HTMLTrackElement).track.mode = 'showing';
          }
        });
        reportChange();
      },
      async press(label: string) {
        await userEvent.click(screen.getByLabelText(label));
        reportChange();
      },
      next(tracks: FakeTextTrack[], isDefault?: string, isChangePending = false) {
        act(() => setTracks(entries(tracks, isDefault)));
        linkElements(...tracks);
        list.set(tracks, isChangePending);
        reportChange();
        return tracks;
      },
      keepOnly(tracks: FakeTextTrack[]) {
        list.set(tracks);
        reportChange();
      },
      /** A menu of the page's own, which sets the modes with no word to the player. */
      pageSelects(tracks: FakeTextTrack[], language?: string) {
        tracks.forEach((track) => {
          track.mode = track.language === language ? 'showing' : 'disabled';
        });
        reportChange();
      },
    };
  }

  it('turns back on only the track that was on', async () => {
    const tracks = clip('en', 'it');
    const player = play(tracks, 'en');
    player.browserTurnsOnDefault();
    expect(on(tracks)).toEqual(['en:showing']);

    await player.press('Disable captions');
    expect(on(tracks)).toEqual([]);
    await player.press('Enable captions');

    expect(on(tracks)).toEqual(['en:showing']);
  });

  it('keeps captions on, in the same language, in the next clips', async () => {
    const first = clip('en', 'it');
    const player = play(first);
    player.pageSelects(first, 'it');
    await player.press('Disable captions');
    await player.press('Enable captions');

    const second = player.next(clip('en', 'it'), 'en');
    player.browserTurnsOnDefault();
    expect(on(second)).toEqual(['it:showing']);
    expect(screen.getByLabelText('Disable captions')).toBeTruthy();

    expect(on(player.next(clip('en', 'it')))).toEqual(['it:showing']);
  });

  it('goes back to the language of the viewer after a clip without it', async () => {
    const player = play(clip('it'));
    await player.press('Enable captions');

    expect(on(player.next(clip('fr', 'en'), 'en'))).toEqual(['en:showing']);
    await player.press('Disable captions');
    await player.press('Enable captions');

    expect(on(player.next(clip('en', 'it'), 'en'))).toEqual(['it:showing']);
  });

  it('prefers the kind of the viewer in their language, and the language to the kind', async () => {
    const italian = (kind: string) => new FakeTextTrack('it', kind);
    const player = play([italian('captions')]);
    await player.press('Enable captions');

    const both = player.next([...clip('en'), italian('subtitles'), italian('captions')], 'en');
    expect(both.map(({ mode }) => mode)).toEqual(['disabled', 'disabled', 'showing']);

    const other = player.next([...clip('en'), italian('subtitles')], 'en');
    expect(on(other)).toEqual(['it:showing']);
  });

  it('keeps captions off when the next clip has a `default` track', async () => {
    const player = play(clip('en', 'it'), 'en');
    player.browserTurnsOnDefault();
    await player.press('Disable captions');

    const second = player.next(clip('en', 'it'), 'en');
    player.browserTurnsOnDefault();

    expect(on(second)).toEqual([]);
    expect(screen.getByLabelText('Enable captions')).toBeTruthy();
  });

  it('keeps captions off at the first play, when Safari looks for a `default` track again', async () => {
    const tracks = clip('en', 'it');
    const player = play(tracks, 'en');
    player.browserTurnsOnDefault();
    await player.press('Disable captions');

    player.browserTurnsOnDefault();

    expect(on(tracks)).toEqual([]);
  });

  it('turns on another track when the one being read goes', async () => {
    const [english, italian] = clip('en', 'it');
    const player = play([english, italian]);
    player.pageSelects([english, italian], 'it');
    await player.press('Disable captions');
    await player.press('Enable captions');

    player.keepOnly([english]);

    expect(on([english])).toEqual(['en:showing']);
  });

  it('leaves the browser alone when no choice was made', () => {
    const player = play(clip('en', 'it'), 'en');
    player.browserTurnsOnDefault();

    const second = player.next(clip('en', 'it'), 'it');
    expect(on(second)).toEqual([]);
    player.browserTurnsOnDefault();

    expect(on(second)).toEqual(['it:showing']);
  });

  it("leaves the modes to a page with its own menu that never uses the player's", () => {
    const first = clip('en', 'it');
    const player = play(first, 'en');
    player.pageSelects(first);
    expect(on(first)).toEqual([]);

    const second = player.next(clip('en', 'it'));
    expect(on(second)).toEqual([]);
    player.pageSelects(second, 'it');
    expect(on(second)).toEqual(['it:showing']);
  });

  it("follows the page's own menu once a choice was made", async () => {
    const first = clip('en', 'it');
    const player = play(first, 'en');
    player.browserTurnsOnDefault();
    await player.press('Disable captions');
    player.pageSelects(first, 'it');
    expect(on(first)).toEqual(['it:showing']);

    const second = player.next(clip('en', 'it'), 'en');
    expect(on(second)).toEqual(['it:showing']);

    player.pageSelects(second);
    expect(on(player.next(clip('en', 'it'), 'en'))).toEqual([]);
  });

  it("remembers the language when the page's own menu turns captions off", async () => {
    const first = clip('en', 'it');
    const player = play(first);
    await player.press('Enable captions');
    player.pageSelects(first, 'it');
    player.pageSelects(first);

    const second = player.next(clip('en', 'it'), 'en');
    expect(on(second)).toEqual([]);
    await player.press('Enable captions');

    expect(on(second)).toEqual(['it:showing']);
  });

  it('keeps the choice for tracks that change while the player is in a hidden `<Activity>`', async () => {
    const first = clip('en', 'it');
    const list = installTracks(first);
    let setMode: (mode: 'visible' | 'hidden') => void;
    function Page() {
      const [mode, set] = useState<'visible' | 'hidden'>('visible');
      setMode = set;
      return (
        <Activity mode={mode}>
          <Video src="/v.mp4" />
        </Activity>
      );
    }
    render(<Page />);
    await userEvent.click(screen.getByLabelText('Enable captions'));

    act(() => setMode('hidden'));
    const second = clip('en', 'it');
    list.set(second);
    expect(on(second)).toEqual([]);
    act(() => setMode('visible'));

    expect(on(second)).toEqual(['en:showing']);
  });

  it('keeps the choice when the tracks change in the same handler', async () => {
    const player = play(clip('en', 'it'));
    await player.press('Enable captions');

    // The browser reports the change of mode when the tracks it was about are already gone.
    const second = player.next(clip('en', 'it'), undefined, true);

    expect(on(second)).toEqual(['en:showing']);
  });

  it('keeps the choice over a clip with no tracks', async () => {
    const player = play(clip('en', 'it'));
    await player.press('Enable captions');

    player.next([]);

    expect(on(player.next(clip('en', 'it')))).toEqual(['en:showing']);
  });

  it('starts on the `default` track, not on the first', async () => {
    const tracks = clip('en', 'it');
    const player = play(tracks, 'it');

    await player.press('Enable captions');

    expect(on(tracks)).toEqual(['it:showing']);
  });

  it('shows one language when Chromium shows one more of the new tracks', async () => {
    const first = clip('en', 'it');
    const player = play(first);
    player.pageSelects(first, 'it');
    await player.press('Disable captions');
    await player.press('Enable captions');

    const second = player.next(clip('en', 'it'));
    second[0].mode = 'showing';
    player.keepOnly(second);

    expect(on(second)).toEqual(['it:showing']);
    expect(on(player.next(clip('en', 'it')))).toEqual(['it:showing']);
  });

  it('leaves alone a track the page keeps hidden to read its cues', async () => {
    const [english, italian] = clip('en', 'it');
    const player = play([english, italian], 'it');
    english.mode = 'hidden';
    player.browserTurnsOnDefault();

    await player.press('Disable captions');
    expect(on([english, italian])).toEqual(['en:hidden']);
    await player.press('Enable captions');

    expect(on([english, italian])).toEqual(['en:hidden', 'it:showing']);
  });

  it('never shows a track that is not captions', async () => {
    const chapters = new FakeTextTrack('en', 'chapters');
    const tracks = [chapters, ...clip('en')];
    const player = play(tracks, 'en');

    await player.press('Enable captions');

    expect(tracks.map(({ mode }) => mode)).toEqual(['disabled', 'showing']);
  });

  it('keeps the choice while the controls are not rendered', async () => {
    const first = clip('en', 'it');
    const list = installTracks(first);
    let setControls: (controls: boolean) => void;
    function Player() {
      const [controls, set] = useState(true);
      setControls = set;
      return <Video src="/v.mp4" controls={controls} />;
    }
    render(<Player />);
    await userEvent.click(screen.getByLabelText('Enable captions'));

    act(() => setControls(false));
    const second = clip('en', 'it');
    list.set(second);

    expect(on(second)).toEqual(['en:showing']);
  });

  it('works in a provider made by hand from `useVideo`', async () => {
    const tracks = clip('en', 'it');
    tracks[1].mode = 'showing';
    installTracks(tracks);
    function Custom() {
      const video = useVideo();
      const value = { ...video, getStyles: () => ({}) } as unknown as VideoContextValue;
      return (
        <VideoProvider value={value}>
          <video ref={video.videoRef} />
          <VideoCaptionsButton />
        </VideoProvider>
      );
    }
    render(<Custom />);

    await userEvent.click(screen.getByLabelText('Disable captions'));
    expect(on(tracks)).toEqual([]);
    await userEvent.click(screen.getByLabelText('Enable captions'));

    expect(on(tracks)).toEqual(['it:showing']);
  });
});
