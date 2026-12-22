import React, {useMemo} from 'react';
import {Group, Picture, Rect} from 'react-native-skia';

import {SHEET_BACKGROUND} from './GlassTxRows';
import {useGlassTxTitleElements} from './GlassTxTitleRow';
import {useGlassTxRowOverlay} from './glassTxRowOverlay';

// Both wallet overlays replay the chrome's live recording. Stable JSX keeps
// Skia from reinstalling it when the snapshot arrives or a balance changes.
export const useGlassTxRowLayer = (
  params: Parameters<typeof useGlassTxRowOverlay>[0],
) => {
  const titleElements = useGlassTxTitleElements();
  const {
    picture,
    clip,
    transform,
    tailRect,
    sheetClip,
    titleBandRect,
    titleTransform,
  } = useGlassTxRowOverlay(params);

  return useMemo(
    () =>
      picture ? (
        <Group>
          <Group clip={clip}>
            <Group transform={transform}>
              <Picture picture={picture} />
              <Rect rect={tailRect} color={SHEET_BACKGROUND} />
            </Group>
          </Group>
          {titleElements ? (
            <Group clip={sheetClip}>
              <Rect rect={titleBandRect} color={SHEET_BACKGROUND} />
              <Group transform={titleTransform}>{titleElements}</Group>
            </Group>
          ) : null}
        </Group>
      ) : null,
    [
      picture,
      clip,
      transform,
      tailRect,
      sheetClip,
      titleBandRect,
      titleTransform,
      titleElements,
    ],
  );
};
