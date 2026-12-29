import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export interface VideoCaptions {
  /** True once the video has at least one `captions` or `subtitles` track. */
  hasCaptions: boolean;
  /** True while the browser shows one of them. */
  captionsShown: boolean;
  toggleCaptions: () => void;
}

interface CaptionsChoice {
  on: boolean;
  /** The track the viewer last read. It may be gone by now. */
  lastRead?: TextTrack;
  /** The track the player turned on for them, which may be in another language. */
  applied?: TextTrack;
  /** The tracks the choice was applied to. */
  tracks: TextTrack[];
}

/** The tracks that were `default` until `applyChoice` took the attribute away. */
const formerDefaults = new WeakSet<TextTrack>();

function getCaptionTracks(video: HTMLVideoElement): TextTrack[] {
  return Array.from(video.textTracks).filter(
    ({ kind }) => kind === 'captions' || kind === 'subtitles'
  );
}

/** A `hidden` track is not on the screen: a page keeps one to read its cues, for a transcript. */
function getShownTracks(tracks: TextTrack[]): TextTrack[] {
  return tracks.filter((track) => track.mode === 'showing');
}

/**
 * The track to show to a viewer who wants captions: the one they were reading, else its counterpart
 * in the new list (same language, and same kind when there is one), else the `default` one, else
 * the first.
 */
function pickTrack(tracks: TextTrack[], lastRead?: TextTrack) {
  const sameLanguage = tracks.filter(({ language }) => language && language === lastRead?.language);
  return (
    tracks.find((track) => track === lastRead) ??
    sameLanguage.find(({ kind }) => kind === lastRead?.kind) ??
    sameLanguage[0] ??
    tracks.find((track) => formerDefaults.has(track)) ??
    tracks[0]
  );
}

/** Shows `selected` alone, or nothing. */
function showTrack(tracks: TextTrack[], selected?: TextTrack) {
  tracks.forEach((track) => {
    if (track === selected) {
      track.mode = 'showing';
    } else if (track.mode === 'showing') {
      track.mode = 'disabled';
    }
  });
}

/**
 * Chromium and Safari show a `default` track by themselves when it arrives, and Safari does it
 * again at the first play, whatever the viewer had chosen. With no `default` left they do not,
 * unless the browser itself is set to always show captions: that still wins.
 */
function applyChoice(video: HTMLVideoElement, choice: CaptionsChoice) {
  const tracks = getCaptionTracks(video);
  video.querySelectorAll('track').forEach((element) => {
    if (element.default && tracks.includes(element.track)) {
      formerDefaults.add(element.track);
      element.default = false;
    }
  });
  choice.tracks = tracks;
  choice.applied = choice.on ? pickTrack(tracks, choice.lastRead) : undefined;
  choice.lastRead ??= choice.applied;
  showTrack(tracks, choice.applied);
}

/**
 * The captions of a video, and the viewer's choice about them: on or off, and in which language. It
 * lasts as long as the player, so the tracks of the next video follow it whatever their `default`.
 * `Video` runs it, not the button, because the choice holds while the controls are not rendered.
 */
export function useCaptions(videoRef: RefObject<HTMLVideoElement | null> | null): VideoCaptions {
  const [hasCaptions, setHasCaptions] = useState(false);
  const [captionsShown, setCaptionsShown] = useState(false);
  const choiceRef = useRef<CaptionsChoice | null>(null);

  useEffect(() => {
    const video = videoRef?.current;
    if (!video) {
      return undefined;
    }

    const syncTracks = () => {
      const tracks = getCaptionTracks(video);
      setHasCaptions(tracks.length > 0);
      setCaptionsShown(getShownTracks(tracks).length > 0);
    };

    const onTracksChange = () => {
      const choice = choiceRef.current;
      // Until the button is used, `default`, the browser and the page decide.
      if (choice) {
        const tracks = getCaptionTracks(video);
        const shown = getShownTracks(tracks);
        const isSameList =
          tracks.length === choice.tracks.length &&
          tracks.every((track) => choice.tracks.includes(track));
        if (!isSameList) {
          applyChoice(video, choice);
        } else if (choice.applied && shown.includes(choice.applied)) {
          // While the player's track shows, it shows alone: after a video with captions on,
          // Chromium turns on one more of the new tracks by itself.
          showTrack(tracks, choice.applied);
        } else if (shown[0] !== choice.applied) {
          // The page or the browser has its own menu, and the choice follows it.
          choice.on = shown.length > 0;
          choice.lastRead = shown[0] ?? choice.lastRead;
          choice.applied = shown[0];
        }
      }
      syncTracks();
    };

    // The tracks can have changed while this effect was off, as in a hidden `<Activity>`.
    onTracksChange();

    // jsdom has `textTracks` without the EventTarget methods.
    const list = video.textTracks as Partial<TextTrackList>;
    list.addEventListener?.('addtrack', onTracksChange);
    list.addEventListener?.('removetrack', onTracksChange);
    list.addEventListener?.('change', onTracksChange);

    return () => {
      list.removeEventListener?.('addtrack', onTracksChange);
      list.removeEventListener?.('removetrack', onTracksChange);
      list.removeEventListener?.('change', onTracksChange);
    };
  }, [videoRef]);

  const toggleCaptions = useCallback(() => {
    const video = videoRef?.current;
    if (!video) {
      return;
    }
    const previous = choiceRef.current;
    const [shown] = getShownTracks(getCaptionTracks(video));
    // A track the player showed for lack of the viewer's language does not replace it.
    const choice: CaptionsChoice = {
      on: !shown,
      lastRead: shown && shown !== previous?.applied ? shown : previous?.lastRead,
      tracks: [],
    };
    choiceRef.current = choice;
    applyChoice(video, choice);
    setCaptionsShown(choice.applied !== undefined);
  }, [videoRef]);

  return { hasCaptions, captionsShown, toggleCaptions };
}
