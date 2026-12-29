import {
  Box,
  BoxProps,
  createVarsResolver,
  ElementProps,
  Factory,
  factory,
  getRadius,
  getThemeColor,
  StylesApiProps,
  useProps,
  useStyles,
  type MantineColor,
  type MantineRadius,
  type MantineSize,
} from '@mantine/core';
import { clamp } from '@mantine/hooks';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { VideoCaptionsButton } from './components/VideoCaptionsButton';
import { VideoControls } from './components/VideoControls';
import { VideoFullscreenButton } from './components/VideoFullscreenButton';
import { VideoMuteButton } from './components/VideoMuteButton';
import { VideoPiPButton } from './components/VideoPiPButton';
import { VideoPlayButton } from './components/VideoPlayButton';
import { VideoSkipButton } from './components/VideoSkipButton';
import { VideoTimeDisplay } from './components/VideoTimeDisplay';
import { VideoTimeline } from './components/VideoTimeline';
import { cueLift } from './cue-lift';
import { useCaptions } from './use-captions';
import { useVideo } from './use-video';
import { VideoProvider } from './Video.context';
import classes from './Video.module.css';

export type VideoVariant = 'overlay' | 'minimal' | 'floating' | 'bordered';

export type VideoStylesNames =
  | 'root'
  | 'video'
  | 'controls'
  | 'controlBar'
  | 'playButton'
  | 'timeline'
  | 'timelineTrack'
  | 'timelineBuffered'
  | 'timelineFill'
  | 'timelineThumb'
  | 'timelineMarkers'
  | 'timeDisplay'
  | 'muteButton'
  | 'fullscreenButton'
  | 'pipButton'
  | 'captionsButton'
  | 'skipButton'
  | 'iconButton'
  | 'backgroundMuteButton';

export type VideoCssVariables = {
  root:
    | '--video-color'
    | '--video-radius'
    | '--video-bg'
    | '--video-controls-bg'
    | '--video-controls-height'
    | '--video-controls-text-color'
    | '--video-timeline-color'
    | '--video-timeline-thumb-color';
};

/**
 * A single entry in the {@link VideoBaseProps.sources} list — rendered as a
 * native `<source>` child of the `<video>` element. The browser picks the
 * first one it can play (optionally narrowed by `media`), which is the
 * standard cross-browser / adaptive-delivery mechanism.
 */
export interface VideoSource {
  /** Source URL. */
  src: string;

  /**
   * MIME type (and optional codecs), e.g. `'video/webm'`,
   * `'video/mp4; codecs="avc1.42E01E"'`. Lets the browser skip formats it
   * can't decode without fetching them.
   */
  type?: string;

  /**
   * Optional media query for adaptive selection, e.g. `'(max-width: 600px)'`.
   * The browser uses the first source whose `media` matches (entries without
   * `media` always match).
   */
  media?: string;
}

/**
 * Entry for the `tracks` prop. Renders one `<track>` child inside the underlying
 * `<video>` element. The browser paints `captions`/`subtitles` cues over the video on
 * its own — no extra rendering is needed on our side.
 */
export interface VideoTextTrack {
  /** URL of the WebVTT (`.vtt`) file. */
  src: string;

  /**
   * Track kind. `'captions'` (default) is for viewers who can't hear the audio and
   * includes non-speech sound; `'subtitles'` is a translation of the dialogue.
   */
  kind?: 'captions' | 'subtitles' | 'descriptions' | 'chapters' | 'metadata';

  /** BCP 47 language tag, e.g. `'en'`, `'it'`. Required by HTML for `subtitles`. */
  srcLang?: string;

  /** Human-readable name shown in the browser's track menu, e.g. `'English'`. */
  label?: string;

  /** Show this track by default, without the user turning captions on. */
  default?: boolean;
}

export interface VideoBaseProps {
  /** Single video source URL. Ignored when `sources` is provided. */
  src?: string;

  /**
   * Multiple sources rendered as `<source>` children. The browser selects
   * the first playable entry (cross-browser / adaptive streaming). Takes
   * precedence over `src` when non-empty.
   */
  sources?: VideoSource[];

  /**
   * Text tracks rendered as `<track>` children of the `<video>` element: captions,
   * subtitles, descriptions or chapters.
   *
   * This is the only way to attach tracks — the component's `children` render *outside*
   * the media element (that slot is the control bar), so a `<track>` passed there would
   * never reach it.
   *
   * With at least one `captions`/`subtitles` track present, the browser renders the cues
   * over the video itself and `<Video.CaptionsButton />` becomes visible, letting users
   * toggle them.
   */
  tracks?: VideoTextTrack[];

  /**
   * Fallback URL loaded when every `src` / `sources` entry fails at runtime
   * (404, decode error, …). Mirrors Mantine `Image`'s `fallbackSrc`. Tried
   * at most once per mount.
   */
  fallbackSrc?: string;

  /** Poster image displayed before playback starts */
  poster?: string;

  /** Render the default control bar; set to `false` to bring your own children */
  controls?: boolean;

  /** Auto-play (browsers usually require `muted` for this to work) */
  autoPlay?: boolean;

  /** Mute initially */
  muted?: boolean;

  /** Loop on end */
  loop?: boolean;

  /** Inline playback on iOS Safari (default: `true`) */
  playsInline?: boolean;

  /** Preload hint forwarded to the `<video>` element */
  preload?: 'none' | 'metadata' | 'auto';

  /** Controlled playing state */
  playing?: boolean;

  /** Called when play state changes */
  onPlayChange?: (playing: boolean) => void;

  /** Controlled current time (seconds) */
  currentTime?: number;

  /** Called when the current time changes */
  onCurrentTimeChange?: (currentTime: number) => void;

  /** Controlled volume (0..1) */
  volume?: number;

  /** Called when the volume changes */
  onVolumeChange?: (volume: number) => void;

  /** Controlled playback rate */
  playbackRate?: number;

  /** Called when the playback rate changes */
  onPlaybackRateChange?: (rate: number) => void;

  /** Theme color used for the timeline fill, thumb and active states */
  color?: MantineColor;

  /** Border radius applied to the container */
  radius?: MantineRadius | (string & {}) | number;

  /** Aspect ratio of the container (e.g. `16 / 9`). When set, the container enforces the ratio. */
  aspectRatio?: number;

  /** Enable keyboard shortcuts when the player is focused (Space, ←/→, ↑/↓, M, F, P, J/K/L) */
  shortcuts?: boolean;

  /** Click on the video toggles play/pause */
  clickToToggle?: boolean;

  /** Double-click toggles fullscreen */
  doubleClickToFullscreen?: boolean;

  /** Auto-hide controls after N ms of inactivity (0 disables auto-hide) */
  autoHideControls?: number;

  /** Size scale for control elements */
  size?: MantineSize | (string & {});

  /** Called when the video ends */
  onEnded?: () => void;

  /** Called when an error occurs on the underlying `<video>` element */
  onError?: (error: MediaError | null) => void;

  /** Called when the player enters Picture-in-Picture mode */
  onEnterPictureInPicture?: () => void;

  /** Called when the player leaves Picture-in-Picture mode */
  onLeavePictureInPicture?: () => void;

  /** Called when fullscreen state changes */
  onFullscreenChange?: (fullscreen: boolean) => void;

  /**
   * `object-fit` applied to the underlying `<video>` element. Use `'cover'` to crop
   * the video so it fills the container (typical for background usage). Default `'contain'`.
   */
  fit?: 'cover' | 'contain' | 'fill' | 'none' | 'scale-down';

  /**
   * Convenience preset for using the player as a section / page background. When `true`
   * the component:
   * - positions itself absolutely (`position: absolute; inset: 0`) to fill its parent
   * - sets `object-fit: cover` on the `<video>` element (overrides `fit`)
   * - disables `controls`, `clickToToggle`, `shortcuts`, `doubleClickToFullscreen`,
   *   `autoHideControls` *as defaults* (you can still re-enable them explicitly)
   *
   * Wrap the player in a positioned parent of the size you want — e.g.
   * `<Box pos="relative" h="100vh">` for a full-viewport hero.
   */
  asBackground?: boolean;

  /**
   * When `asBackground` is `true`, render a small floating mute toggle in the bottom-right
   * corner so users can opt in/out of audio. Default `true` — pass `false` to hide it
   * (e.g. if you want to manage audio yourself via children or controlled state).
   */
  backgroundMuteButton?: boolean;
}

export interface VideoProps
  extends
    BoxProps,
    VideoBaseProps,
    StylesApiProps<VideoFactory>,
    Omit<ElementProps<'div', keyof VideoBaseProps>, 'color' | 'onError'> {}

export type VideoFactory = Factory<{
  props: VideoProps;
  ref: HTMLDivElement;
  stylesNames: VideoStylesNames;
  variant: VideoVariant;
  vars: VideoCssVariables;
  staticComponents: {
    Controls: typeof VideoControls;
    PlayButton: typeof VideoPlayButton;
    Timeline: typeof VideoTimeline;
    TimeDisplay: typeof VideoTimeDisplay;
    MuteButton: typeof VideoMuteButton;
    FullscreenButton: typeof VideoFullscreenButton;
    PiPButton: typeof VideoPiPButton;
    CaptionsButton: typeof VideoCaptionsButton;
    SkipButton: typeof VideoSkipButton;
  };
}>;

/** A keyboard volume step, kept on exact hundredths: ten steps down from 1 read 0.5, not 0.4999…. */
function volumeStep(volume: number, delta: number) {
  return Math.round(clamp(volume + delta, 0, 1) * 100) / 100;
}

const defaultProps: Partial<VideoProps> = {
  color: 'blue',
  radius: 'md',
  size: 'md',
  variant: 'overlay',
  preload: 'metadata',
  playsInline: true,
  fit: 'contain',
  backgroundMuteButton: true,
};

const varsResolver = createVarsResolver<VideoFactory>(
  (theme, { color, radius, fit, asBackground }) => {
    const themeColor = getThemeColor(color, theme);
    return {
      root: {
        '--video-color': themeColor,
        '--video-radius': radius === undefined ? undefined : getRadius(radius),
        '--video-bg': 'black',
        '--video-controls-bg':
          'linear-gradient(to top, rgba(0, 0, 0, 0.85) 0%, rgba(0, 0, 0, 0.35) 60%, transparent 100%)',
        '--video-controls-height': '44px',
        '--video-controls-text-color': 'white',
        '--video-timeline-color': themeColor,
        '--video-timeline-thumb-color': themeColor,
        '--video-object-fit': asBackground ? 'cover' : (fit ?? 'contain'),
      },
    };
  }
);

export const Video = factory<VideoFactory>((_props) => {
  const props = useProps('Video', defaultProps, _props);
  const {
    ref,
    src,
    sources,
    tracks,
    fallbackSrc,
    poster,
    controls: _controls,
    autoPlay,
    muted,
    loop,
    playsInline,
    preload,
    playing: controlledPlaying,
    onPlayChange,
    currentTime: controlledCurrentTime,
    onCurrentTimeChange,
    volume: controlledVolume,
    onVolumeChange,
    playbackRate: controlledPlaybackRate,
    onPlaybackRateChange,
    color: _color,
    radius: _radius,
    aspectRatio,
    size,
    variant,
    onEnded,
    onError,
    onEnterPictureInPicture,
    onLeavePictureInPicture,
    onFullscreenChange,
    fit: _fit,
    // Pulled out so they don't leak onto the root DOM element via `...others`.
    // The effective values are derived from `_props.*` below (background mode
    // flips their defaults), so the destructured copies are intentionally unused.
    shortcuts: _shortcuts,
    clickToToggle: _clickToToggle,
    doubleClickToFullscreen: _doubleClickToFullscreen,
    autoHideControls: _autoHideControls,
    asBackground,
    backgroundMuteButton,
    children,
    classNames,
    style,
    styles,
    unstyled,
    vars,
    className,
    mod,
    ...others
  } = props;

  // Background mode flips a few interactive defaults — only when the user has not
  // explicitly opted into them via raw props.
  const controls = _props.controls ?? !asBackground;
  const shortcuts = _props.shortcuts ?? !asBackground;
  const clickToToggle = _props.clickToToggle ?? !asBackground;
  const doubleClickToFullscreen = _props.doubleClickToFullscreen ?? !asBackground;
  const autoHideControls = _props.autoHideControls ?? (asBackground ? 0 : 3000);

  const getStyles = useStyles<VideoFactory>({
    name: 'Video',
    props,
    classes,
    className,
    style,
    classNames,
    styles,
    unstyled,
    vars,
    varsResolver,
  });

  const video = useVideo({
    src,
    autoPlay,
    muted,
    loop,
    playing: controlledPlaying,
    onPlayChange,
    currentTime: controlledCurrentTime,
    onCurrentTimeChange,
    volume: controlledVolume,
    onVolumeChange,
    playbackRate: controlledPlaybackRate,
    onPlaybackRateChange,
    onEnded,
    onError,
    onEnterPictureInPicture,
    onLeavePictureInPicture,
    onFullscreenChange,
  });

  const hasSources = Array.isArray(sources) && sources.length > 0;
  const hasTracks = Array.isArray(tracks) && tracks.length > 0;

  // Swap to `fallbackSrc` once every primary source has failed: the browser tries the <source>
  // entries in order, so only the last one failing means they all did. Guarded with a ref so a
  // failing fallback doesn't loop, and reset when the source set changes, keyed on its content
  // since `sources` is often an inline array.
  const sourcesKey = hasSources ? JSON.stringify(sources) : '';
  const triedFallbackRef = useRef(false);

  const applyFallback = useCallback(() => {
    const el = video.videoRef.current;
    if (!fallbackSrc || triedFallbackRef.current || !el) {
      return;
    }
    triedFallbackRef.current = true;
    el.removeAttribute('src');
    el.querySelectorAll('source').forEach((node) => node.remove());
    el.src = fallbackSrc;
    el.load();
  }, [fallbackSrc, video.videoRef]);

  useEffect(() => {
    triedFallbackRef.current = false;
    // On a server-rendered page every source can fail before React attaches its handlers: the
    // element then waits in NETWORK_NO_SOURCE with no further error to come. Right after a change
    // it passes through NETWORK_NO_SOURCE too, but with no error and nothing tried yet.
    const el = video.videoRef.current;
    if (el && el.networkState === el.NETWORK_NO_SOURCE) {
      const sourceNodes = el.querySelectorAll('source');
      const last = sourceNodes[sourceNodes.length - 1];
      if (el.error || (last && el.currentSrc === last.src)) {
        applyFallback();
      }
    }
  }, [src, sourcesKey, applyFallback, video.videoRef]);

  // The <video>'s own errors (a failing `src`, a decode error). A <source> error also bubbles here
  // through React's tree: those are left to the last <source>'s own handler.
  const handleVideoError = useCallback(
    (event: React.SyntheticEvent<HTMLVideoElement>) => {
      if (event.target === event.currentTarget) {
        applyFallback();
      }
    },
    [applyFallback]
  );

  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (autoHideControls && autoHideControls > 0 && video.playing) {
      hideTimerRef.current = setTimeout(() => setControlsVisible(false), autoHideControls);
    }
  }, [autoHideControls, video.playing]);

  useEffect(() => {
    showControls();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [showControls, video.playing]);

  const lastClickAtRef = useRef(0);

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (
        event.target !== event.currentTarget &&
        (event.target as HTMLElement).tagName !== 'VIDEO'
      ) {
        return;
      }
      const now = Date.now();
      const isDouble = now - lastClickAtRef.current < 300;
      lastClickAtRef.current = now;

      if (isDouble && doubleClickToFullscreen) {
        video.toggleFullscreen();
        return;
      }
      if (clickToToggle && !isDouble) {
        setTimeout(() => {
          if (Date.now() - lastClickAtRef.current >= 250) {
            video.toggle();
          }
        }, 260);
      }
    },
    [clickToToggle, doubleClickToFullscreen, video]
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (!shortcuts) return;
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
      // The element's own volume: a held key repeats faster than the state re-renders.
      const currentVolume = () => video.videoRef.current?.volume ?? video.volume;

      switch (event.key) {
        case ' ':
        case 'k':
        case 'K':
          event.preventDefault();
          video.toggle();
          break;
        case 'ArrowLeft':
        case 'j':
        case 'J':
          event.preventDefault();
          video.seekBy(event.key === 'ArrowLeft' ? -5 : -10);
          break;
        case 'ArrowRight':
        case 'l':
        case 'L':
          event.preventDefault();
          video.seekBy(event.key === 'ArrowRight' ? 5 : 10);
          break;
        case 'ArrowUp':
          event.preventDefault();
          video.setVolume(volumeStep(currentVolume(), 0.05));
          break;
        case 'ArrowDown':
          event.preventDefault();
          video.setVolume(volumeStep(currentVolume(), -0.05));
          break;
        case 'm':
        case 'M':
          event.preventDefault();
          video.toggleMute();
          break;
        case 'f':
        case 'F':
          event.preventDefault();
          video.toggleFullscreen();
          break;
        case 'p':
        case 'P':
          event.preventDefault();
          video.togglePiP();
          break;
        default:
          break;
      }
    },
    [shortcuts, video]
  );

  const flowControls = variant === 'minimal' || variant === 'bordered';

  // While the overlay bar shows, lift the captions above it: browsers paint them at the bottom
  // of the video, right under the bar.
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const captions = useCaptions(video.videoRef);
  const [measuredLift, setMeasuredLift] = useState<number | null>(null);
  useEffect(() => {
    const v = video.videoRef.current;
    const bar = controlsRef.current;
    if (!v || !bar || !hasTracks || flowControls || typeof ResizeObserver === 'undefined') {
      setMeasuredLift(null);
      return undefined;
    }
    const measure = () => setMeasuredLift(cueLift(v, bar));
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(v);
    resize.observe(bar);
    return () => resize.disconnect();
  }, [flowControls, hasTracks, video.videoRef]);
  const captionsLift = controlsVisible ? measuredLift : null;

  return (
    <VideoProvider
      value={{
        ...video,
        getStyles,
        controlsVisible,
        showControls,
        controlsRef,
        captions,
      }}
    >
      <Box
        {...getStyles('root', {
          style: [
            aspectRatio && !flowControls ? { aspectRatio: String(aspectRatio) } : undefined,
            captionsLift !== null
              ? ({ '--video-cue-lift': `${captionsLift}px` } as React.CSSProperties)
              : undefined,
            style,
          ],
        })}
        {...others}
        ref={(node: HTMLDivElement | null) => {
          video.containerRef.current = node;
          if (typeof ref === 'function') {
            ref(node);
          } else if (ref && typeof ref === 'object') {
            (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
          }
        }}
        mod={[
          {
            variant,
            size,
            playing: video.playing,
            paused: video.paused && !video.ended,
            ended: video.ended,
            fullscreen: video.fullscreen,
            'controls-visible': controlsVisible,
            'as-background': asBackground,
          },
          mod,
        ]}
        tabIndex={shortcuts ? 0 : undefined}
        onMouseMove={showControls}
        onMouseLeave={() => {
          if (autoHideControls && autoHideControls > 0 && video.playing) {
            setControlsVisible(false);
          }
        }}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
      >
        <video
          {...getStyles('video', {
            style: aspectRatio && flowControls ? { aspectRatio: String(aspectRatio) } : undefined,
          })}
          ref={video.videoRef}
          src={hasSources ? undefined : src}
          poster={poster}
          autoPlay={autoPlay}
          muted={muted}
          loop={loop}
          playsInline={playsInline}
          preload={preload}
          onError={handleVideoError}
        >
          {hasSources
            ? sources!.map((source, index) => (
                <source
                  key={index}
                  src={source.src}
                  type={source.type}
                  media={source.media}
                  onError={index === sources!.length - 1 ? applyFallback : undefined}
                />
              ))
            : null}
          {hasTracks
            ? tracks!.map((track, index) => (
                <track
                  key={`${track.src}-${index}`}
                  src={track.src}
                  kind={track.kind ?? 'captions'}
                  srcLang={track.srcLang}
                  label={track.label}
                  default={track.default}
                />
              ))
            : null}
        </video>
        {asBackground && backgroundMuteButton && (
          <VideoMuteButton {...getStyles('backgroundMuteButton')} />
        )}
        {children ?? (controls && <VideoControls />)}
      </Box>
    </VideoProvider>
  );
});

Video.classes = classes;
Video.displayName = 'Video';
Video.Controls = VideoControls;
Video.PlayButton = VideoPlayButton;
Video.Timeline = VideoTimeline;
Video.TimeDisplay = VideoTimeDisplay;
Video.MuteButton = VideoMuteButton;
Video.FullscreenButton = VideoFullscreenButton;
Video.PiPButton = VideoPiPButton;
Video.CaptionsButton = VideoCaptionsButton;
Video.SkipButton = VideoSkipButton;
