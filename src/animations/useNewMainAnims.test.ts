import type {SharedValue} from 'react-native-reanimated';
import {getNewMainSheetPoints, makeSheetSnapHandlers} from './useNewMainAnims';

jest.mock('react-native-reanimated', () =>
  require('react-native-reanimated/mock'),
);
jest.mock('../components/GlassBottomSheet.tsx', () => ({
  SHEET_TOP_RADIUS_RATIO: 0.03,
}));

const {FOLD_SHEET_POINT, UNFOLD_SHEET_POINT} = getNewMainSheetPoints(1000, 0);

it.each([true, false])(
  'anchors each drag to the actual sheet position during an interrupted snap (folded=%s)',
  folded => {
    const target = folded ? FOLD_SHEET_POINT : UNFOLD_SHEET_POINT;
    const direction = folded ? -1 : 1;
    const sheet = {value: target + direction * 40} as SharedValue<number>;
    const origin = {
      value: folded ? UNFOLD_SHEET_POINT : FOLD_SHEET_POINT,
    } as SharedValue<number>;
    const foldUnfold = jest.fn();
    const drag = makeSheetSnapHandlers({
      mainSheetsTranslationY: sheet,
      mainSheetsTranslationYStart: origin,
      folded,
      foldUnfold,
      screenHeight: 1000,
      topInset: 0,
    });

    drag.onDragStart();
    drag.onDragUpdate(-direction * 20);
    expect(sheet.value).toBeCloseTo(target + direction * 20);
    drag.onEndTrigger({translationY: -direction * 20, velocityY: 0});
    expect(sheet.value).toBeCloseTo(target);

    drag.onDragStart();
    drag.onDragUpdate(direction * 20);
    expect(sheet.value).toBeCloseTo(target + direction * 20);
    drag.onEndTrigger({translationY: direction * 20, velocityY: 0});
    expect(sheet.value).toBeCloseTo(target);
    expect(foldUnfold).not.toHaveBeenCalled();

    drag.onDragStart();
    drag.onEndTrigger({translationY: direction * 120, velocityY: 0});
    expect(foldUnfold).toHaveBeenCalledWith(folded);
  },
);
