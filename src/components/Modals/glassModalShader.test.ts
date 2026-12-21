import {Skia, type SkImage} from 'react-native-skia';
import {makeGlassModalBlur} from './glassModalShader';

jest.mock('react-native-skia', () => ({
  FilterMode: {Linear: 1},
  MipmapMode: {None: 0},
  TileMode: {Clamp: 0},
  Skia: {
    RuntimeEffect: {Make: jest.fn()},
    XYWHRect: (x: number, y: number, width: number, height: number) => ({
      x,
      y,
      width,
      height,
    }),
    Color: (color: string) => color,
    Shader: {MakeColor: (color: string) => color},
    ImageFilter: {
      MakeShader: (color: string) => color,
      MakeImage: jest.fn(() => 'captured backdrop'),
      MakeMerge: jest.fn(() => 'composite'),
      MakeBlur: jest.fn(),
    },
  },
}));

const screen = {x: 0, y: 0, width: 420, height: 910};
const sheet = '#f7f7f7';
const image = {} as SkImage;
const filters = Skia.ImageFilter;

beforeEach(() => {
  jest.clearAllMocks();
});

it('samples the top canvas at its actual size, behind the live wallet rows', () => {
  const top = Skia.XYWHRect(0, 0, 420, 540);
  makeGlassModalBlur(image, top, 420, 910, sheet, 14.9, true);
  expect(filters.MakeImage).toHaveBeenCalledWith(image, null, top, 1, 0);
  expect(filters.MakeMerge).toHaveBeenCalledWith(
    [sheet, 'captured backdrop', null],
    screen,
  );
  expect(filters.MakeBlur).toHaveBeenCalledWith(14.9, 14.9, 0, 'composite');
});

it('retains the live rows behind the glass if both captures fail', () => {
  makeGlassModalBlur(null, undefined, 420, 910, sheet, 14.9, true);
  expect(filters.MakeImage).not.toHaveBeenCalled();
  expect(filters.MakeMerge).toHaveBeenCalledWith([sheet, null], screen);
});

it('samples the full search view without including any wallet rows', () => {
  makeGlassModalBlur(image, undefined, 420, 910, sheet, 14.9, false);
  expect(filters.MakeImage).toHaveBeenCalledWith(image, null, screen, 1, 0);
  expect(filters.MakeMerge).toHaveBeenCalledWith(
    [sheet, 'captured backdrop'],
    screen,
  );
});

it.each([image, null])(
  'keeps the Shop capture or fallback inside the picker blur without wallet rows (%#)',
  snapshot => {
    makeGlassModalBlur(snapshot, undefined, 420, 910, sheet, 12);
    expect(filters.MakeMerge).toHaveBeenCalledWith(
      snapshot ? [sheet, 'captured backdrop'] : [sheet],
      screen,
    );
    expect(filters.MakeBlur).toHaveBeenCalledWith(12, 12, 0, 'composite');
  },
);
