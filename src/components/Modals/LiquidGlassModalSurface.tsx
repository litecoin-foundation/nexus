import React, {memo, useContext, useMemo} from 'react';
import {StyleSheet} from 'react-native';
import {
  BackdropFilter,
  Canvas,
  Image,
  ImageFilter,
  LinearGradient,
  Rect,
  RoundedRect,
  Skia,
  TileMode,
  processUniforms,
  vec,
  type CanvasRef,
  type SkImage,
  type SkRect,
} from 'react-native-skia';

import {ScreenSizeContext} from '../../context/screenSize';
import {liquidGlassShader} from './liquidGlassShader';

const FALLBACK_GRADIENT = ['#0A1628', '#122B5C', '#0E1F3C'];

interface Props {
  canvasRef?: React.Ref<CanvasRef>;
  snapshot: SkImage | null;
  snapshotBounds?: SkRect;
  left: number;
  top: number;
  width: number;
  height: number;
  cornerRadius: number;
  darken?: number;
}

// The parent animates the native view. Its glass is static and needs no
// Reanimated mapper or new shader when the content changes.
export const LiquidGlassModalSurface = memo(function LiquidGlassModalSurface({
  canvasRef,
  snapshot,
  snapshotBounds,
  left,
  top,
  width,
  height,
  cornerRadius,
  darken = 1,
}: Props) {
  const screen = useContext(ScreenSizeContext);
  const filter = useMemo(() => {
    const builder = Skia.RuntimeShaderBuilder(liquidGlassShader);
    processUniforms(
      liquidGlassShader,
      {
        size: [width, height],
        cornerR: cornerRadius,
        resolution: [width, height],
        darken,
      },
      builder,
    );
    return Skia.ImageFilter.MakeRuntimeShaderWithChildren(
      builder,
      0,
      ['blurredImage'],
      [Skia.ImageFilter.MakeBlur(8, 8, TileMode.Clamp)],
    );
  }, [width, height, cornerRadius, darken]);

  return (
    <Canvas
      ref={canvasRef}
      style={StyleSheet.absoluteFill}
      pointerEvents="none">
      {snapshot ? (
        <Image
          image={snapshot}
          x={(snapshotBounds?.x ?? 0) - left}
          y={(snapshotBounds?.y ?? 0) - top}
          width={snapshotBounds?.width ?? screen.width}
          height={snapshotBounds?.height ?? screen.height}
          fit="fill"
        />
      ) : (
        <Rect x={0} y={0} width={width} height={height}>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(width, height)}
            colors={FALLBACK_GRADIENT}
          />
        </Rect>
      )}
      <BackdropFilter filter={<ImageFilter filter={filter} />} />
      <RoundedRect
        x={0.5}
        y={0.5}
        width={width - 1}
        height={height - 1}
        r={cornerRadius - 0.5}
        style="stroke"
        strokeWidth={0.5}
        color="rgba(255, 255, 255, 0.3)"
      />
    </Canvas>
  );
});
