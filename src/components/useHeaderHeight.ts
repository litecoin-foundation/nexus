import {GLASS_HEADER_PILL_HEIGHT_RATIO} from './glassSearchLayout';

// Width fraction
export const HEADER_CONTROLS_PADDING_RATIO = 0.03;

export const getHeaderRowHeight = (screenWidth: number, screenHeight: number) =>
  screenHeight * GLASS_HEADER_PILL_HEIGHT_RATIO +
  screenWidth * HEADER_CONTROLS_PADDING_RATIO * 2;
