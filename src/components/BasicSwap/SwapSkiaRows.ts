import {useMemo} from 'react';
import {
  BlendMode,
  PaintStyle,
  Skia,
  type SkPaint,
  type SkParagraph,
  type SkTypefaceFontProvider,
} from '@shopify/react-native-skia';
import type {LayoutRectangle} from 'react-native';
import {ADDRESS_ICONS} from '../AddressActions';
import {SWAP_COINS} from '../../services/basicswap/coins';
import {COIN_ICONS} from '../../theme/basicswap/swapCards';
import {colors} from '../../theme/basicswap';
import {buildParagraph, useSatoshiFontMgr} from '../GlassBalanceGraphics';
import {makeCachedSkiaIcons, type GlassTxIcons} from '../GlassTxRows';
import type {SkiaListCallbacks} from '../SkiaList';

export type SwapShape =
  | {
      kind: 'box';
      fill?: string;
      radius: number;
      border?: string;
      stroke: number;
      divider?: string;
      opacity: number;
    }
  | {
      kind: 'text';
      text: string;
      size: number;
      weight: number;
      color: string;
      right: boolean;
      single: boolean;
      middle: boolean;
      lineHeight?: number;
    }
  | {kind: 'image'; source: string; tint?: string; angle: number}
  | {kind: 'action'; text: string; disabled?: boolean}
  | {kind: 'flip'};

export type SwapPart = LayoutRectangle & {shape: SwapShape};
export type SwapFormRow = {height: number; parts: SwapPart[]};

const assets = [
  ...SWAP_COINS.map(coin => COIN_ICONS[coin]),
  require('../../assets/images/forward.png'),
  require('../../assets/icons/switch-arrow.png'),
  require('../../assets/icons/wallet-icon.png'),
  ...Object.values(ADDRESS_ICONS),
];
const useSwapIcons = makeCachedSkiaIcons(
  Object.fromEntries(assets.map(id => [String(id), id])),
);

type Context = {fontMgr: SkTypefaceFontProvider; icons: GlassTxIcons};
type Built = {
  label?: SkParagraph;
  fill?: SkPaint;
  edge?: SkPaint;
};

export const useSwapRowContext = () => {
  const fontMgr = useSatoshiFontMgr();
  const icons = useSwapIcons();
  return useMemo(
    () => (fontMgr && icons[assets[0]] ? {fontMgr, icons} : null),
    [fontMgr, icons],
  );
};

const paint = (color: string) => {
  'worklet';
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  return p;
};

const buildPart = (
  {shape: s, width, height}: SwapPart,
  fontMgr: SkTypefaceFontProvider,
): Built => {
  'worklet';
  switch (s.kind) {
    case 'box': {
      const fill = s.fill ? paint(s.fill) : undefined;
      if (fill && s.opacity < 1) fill.setAlphaf(s.opacity);
      const edge =
        s.border || s.divider ? paint(s.border || s.divider!) : undefined;
      if (edge && s.stroke) {
        edge.setStyle(PaintStyle.Stroke);
        edge.setStrokeWidth(s.stroke);
      }
      return {fill, edge};
    }
    case 'image': {
      const fill = Skia.Paint();
      if (s.tint)
        fill.setColorFilter(
          Skia.ColorFilter.MakeBlend(Skia.Color(s.tint), BlendMode.SrcIn),
        );
      return {fill};
    }
    case 'text': {
      if (s.color === 'transparent' || !s.text) return {};
      // A label fitted to a single native line can wrap by a fraction of
      // a point when Skia shapes it. Keep it inside its measured frame.
      const single = s.single || height < s.size * 1.6;
      const opts = single
        ? {maxLines: 1}
        : {lineHeight: s.lineHeight ? s.lineHeight / s.size : undefined};
      let text = s.text;
      let label = buildParagraph(
        fontMgr,
        text,
        s.size,
        s.weight,
        s.color,
        single ? 4096 : width + 2,
        opts,
      );
      if (single && label.getLongestLine() > width + 1) {
        // Middle truncation keeps both ends of an address identifiable.
        if (s.middle) {
          const count = Math.max(2, Math.floor((width / s.size - 1) / 1.3));
          text = text.slice(0, count) + '…' + text.slice(-count);
          label = buildParagraph(
            fontMgr,
            text,
            s.size,
            s.weight,
            s.color,
            4096,
            opts,
          );
        }
        if (label.getLongestLine() > width) {
          label = buildParagraph(
            fontMgr,
            text,
            (s.size * width) / label.getLongestLine(),
            s.weight,
            s.color,
            4096,
            opts,
          );
        }
      }
      return {label};
    }
    case 'action': {
      const fill = paint(s.disabled ? '#84B0F2' : colors.primary);
      fill.setImageFilter(
        Skia.ImageFilter.MakeDropShadow(
          0,
          5,
          7,
          7,
          Skia.Color('#1162E633'),
          null,
        ),
      );
      const label = buildParagraph(
        fontMgr,
        s.text,
        height / 3,
        700,
        colors.white,
        width,
      );
      return {fill, label};
    }
    case 'flip': {
      const fill = paint(colors.white);
      fill.setImageFilter(
        Skia.ImageFilter.MakeDropShadow(
          0,
          3,
          6,
          6,
          Skia.Color('#1A386229'),
          null,
        ),
      );
      return {fill};
    }
  }
};

export const swapRowCallbacks: SkiaListCallbacks<
  SwapFormRow,
  Built[],
  Context | null
> = {
  keyExtractor: (_row, index) => {
    'worklet';
    return String(index);
  },
  measureItem: row => {
    'worklet';
    return row.height;
  },
  buildItem: (row, _index, context) => {
    'worklet';
    return row.parts.map(part => buildPart(part, context!.fontMgr));
  },
  drawItem: (canvas, row, built, _index, top, context) => {
    'worklet';
    for (let i = 0; i < row.parts.length; i++) {
      const {shape: s, x, width: w, height: h, y: offset} = row.parts[i];
      const y = top + offset;
      const {label, fill, edge} = built[i];
      const rect = Skia.XYWHRect(x, y, w, h);
      if (s.kind === 'image') {
        const icon = context!.icons[s.source];
        if (!icon) continue;
        const scale = Math.min(w / icon.width(), h / icon.height());
        const iw = scale * icon.width();
        const ih = scale * icon.height();
        canvas.save();
        if (s.angle) canvas.rotate(s.angle, x + w / 2, y + h / 2);
        canvas.drawImageRect(
          icon,
          Skia.XYWHRect(0, 0, icon.width(), icon.height()),
          Skia.XYWHRect(x + (w - iw) / 2, y + (h - ih) / 2, iw, ih),
          fill!,
        );
        canvas.restore();
      } else if (s.kind === 'box') {
        const box = Skia.RRectXY(rect, s.radius, s.radius);
        if (fill) canvas.drawRRect(box, fill);
        if (edge && s.stroke) canvas.drawRRect(box, edge);
        if (edge && s.divider)
          canvas.drawRect(Skia.XYWHRect(x, y + h - 0.5, w, 0.5), edge);
      } else if (fill) {
        canvas.drawRRect(Skia.RRectXY(rect, h / 2, h / 2), fill);
      }
      if (label) {
        const extra = w - label.getLongestLine();
        const dx =
          s.kind === 'action'
            ? extra / 2
            : s.kind === 'text' && s.right
              ? extra
              : 0;
        label.paint(canvas, x + dx, y + (h - label.getHeight()) / 2);
      }
    }
  },
};
