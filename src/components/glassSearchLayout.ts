export const GLASS_HEADER_PILL_HEIGHT_RATIO = 0.035;
// Header pills are stadiums rather than circles. Their corner radius stays
// half the height, so the caps stay round and only the flat run grows.
export const HEADER_PILL_ASPECT = 1.6;
// The back pill holds only an arrow, so it runs shorter than the icon pills.
export const BACK_PILL_ASPECT = 1.4;

export interface GlassRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface HeaderParams {
  screenWidth: number;
  screenHeight: number;
  topInset: number;
  rowHeight: number;
  paddingHorizontal: number;
  dropdownWidth: number;
}

export interface GlassHeaderRects {
  back: GlassRect;
  dropdown: GlassRect;
  titleLeft: number;
}

export const getGlassHeaderRects = (params: HeaderParams): GlassHeaderRects => {
  const {
    screenWidth,
    screenHeight,
    topInset,
    rowHeight,
    paddingHorizontal,
    dropdownWidth,
  } = params;

  const height = screenHeight * GLASS_HEADER_PILL_HEIGHT_RATIO;
  const y = topInset + Math.max(0, (rowHeight - height) / 2);

  const backWidth = height * BACK_PILL_ASPECT;

  return {
    back: {x: paddingHorizontal, y, width: backWidth, height},
    dropdown: {
      x: screenWidth - paddingHorizontal - dropdownWidth,
      y,
      width: dropdownWidth,
      height,
    },
    titleLeft: paddingHorizontal + backWidth,
  };
};
