import { ActionIcon, Tooltip, type ActionIconProps, type ElementProps } from '@mantine/core';
import { IconBadgeCc, IconBadgeCcFilled } from '@tabler/icons-react';
import React, { forwardRef } from 'react';
import { useCaptions } from '../use-captions';
import { useVideoContext } from '../Video.context';

export interface VideoCaptionsButtonProps
  extends ActionIconProps, ElementProps<'button', keyof ActionIconProps> {
  enableLabel?: string;
  disableLabel?: string;
}

export const VideoCaptionsButton = forwardRef<HTMLButtonElement, VideoCaptionsButtonProps>(
  ({ enableLabel = 'Enable captions', disableLabel = 'Disable captions', ...others }, ref) => {
    const ctx = useVideoContext();
    // A provider built by hand from `useVideo` has no `captions`.
    const ownCaptions = useCaptions(ctx.captions ? null : ctx.videoRef);
    const { hasCaptions, captionsShown: active, toggleCaptions } = ctx.captions ?? ownCaptions;

    if (!hasCaptions) return null;

    const label = active ? disableLabel : enableLabel;

    return (
      <Tooltip label={label} withArrow openDelay={400}>
        <ActionIcon
          ref={ref}
          variant="transparent"
          color="white"
          size="lg"
          aria-label={label}
          aria-pressed={active}
          onClick={toggleCaptions}
          data-state={active ? 'on' : 'off'}
          {...ctx.getStyles('captionsButton')}
          {...others}
        >
          {active ? <IconBadgeCcFilled size={20} /> : <IconBadgeCc size={20} />}
        </ActionIcon>
      </Tooltip>
    );
  }
);

VideoCaptionsButton.displayName = 'VideoCaptionsButton';
