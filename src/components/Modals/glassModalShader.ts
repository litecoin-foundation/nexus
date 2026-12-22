import type {ReactElement} from 'react';
import {
  drawAsPicture,
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
} from 'react-native-skia';
import type {
  SkImage,
  SkImageFilter,
  SkRect,
  SkRuntimeShaderBuilder,
} from 'react-native-skia';

// The picker and transaction card share the same frost and refraction.
const glass = `
uniform vec4 box;
uniform float cornerR;
uniform float darken;
uniform shader blurredImage;

const float thickness = 8.0;

float sdRoundedBox(in vec2 p, in vec2 b, in vec4 r) {
  r.xy = (p.x > 0.0) ? r.xy : r.zw;
  r.x  = (p.y > 0.0) ? r.x  : r.y;
  vec2 q = abs(p) - b + r.x;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r.x;
}

float sdf(vec2 xy) {
  vec2 center = box.xy + box.zw * 0.5;
  vec2 halfSize = max(box.zw * 0.5, vec2(0.001));
  float radius = min(cornerR, min(halfSize.x, halfSize.y));
  return sdRoundedBox(xy - center, halfSize, vec4(radius));
}

vec2 calculateGradient(vec2 p) {
  const float epsilon = 1.0;
  float dx = sdf(p + vec2(epsilon, 0.0)) - sdf(p - vec2(epsilon, 0.0));
  float dy = sdf(p + vec2(0.0, epsilon)) - sdf(p - vec2(0.0, epsilon));
  return vec2(dx, dy) / (2.0 * epsilon);
}

vec3 getNormal(float sd, vec2 gradient, float thickness) {
  float dx = gradient.x;
  float dy = gradient.y;
  float n_cos = max(thickness + sd, 0.0) / thickness;
  float n_sin = sqrt(1.0 - n_cos * n_cos);
  return normalize(vec3(dx * n_cos, dy * n_cos, n_sin));
}

float height(float sd, float thickness) {
  if (sd >= 0.0)       return 0.0;
  if (sd < -thickness) return thickness;
  float x = thickness + sd;
  return sqrt(thickness * thickness - x * x);
}

vec4 frost(vec3 rgb) {
  return vec4(mix(rgb, vec3(0.95, 0.953, 0.958), 0.55) * darken, 1.0);
}

vec4 calculateLiquidGlass(float sd, vec2 g, vec2 fragCoord) {
  // Shallow Apple-sheet glass: a narrow bevel with a gentle bend. depth is
  // the virtual distance to the content plane — keeping it small bounds the
  // rim's sample displacement to roughly thickness + depth px, so the edge
  // bends nearby content instead of dragging in far-away pixels. The body is
  // a perfectly uniform grey frost: no falloffs, rings or sheens that could
  // band a few pixels inside the edge.
  float ior       = 1.5;
  float caPixels  = 3.0;
  float depth     = 12.0;

  vec3 normal   = getNormal(sd, g, thickness);
  vec3 incident = vec3(0.0, 0.0, -1.0);

  vec3  refract_vec    = refract(incident, normal, 1.0 / ior);
  float h              = height(sd, thickness);
  float refract_length = (h + depth) / dot(vec3(0.0, 0.0, -1.0), refract_vec);

  vec2 base_coord = fragCoord + refract_vec.xy * refract_length;
  vec2 offsetPx   = refract_vec.xy * caPixels;

  float rv = blurredImage.eval(base_coord - offsetPx).r;
  float gv = blurredImage.eval(base_coord).g;
  float bv = blurredImage.eval(base_coord + offsetPx).b;
  return frost(vec3(rv, gv, bv));
}
`;

// A native rounded card already clips the edge. One sample through the
// bevel is enough here, without the full-screen filter's 4x4 coverage pass.
export const txGlassShader = Skia.RuntimeEffect.Make(`${glass}
vec4 main(vec2 xy) {
  float d = min(sdf(xy), 0.0);
  if (d <= -thickness) {
    return frost(blurredImage.eval(xy).rgb);
  }
  return calculateLiquidGlass(d, calculateGradient(xy), xy);
}
`);

export const glassModalShader = Skia.RuntimeEffect.Make(`${glass}
vec4 render(vec2 xy) {
  float d = sdf(xy);
  if (d > 0.0) {
    return vec4(0.0);
  } else {
    vec2 g = calculateGradient(xy);
    return calculateLiquidGlass(d, g, xy);
  }
}

vec4 main(vec2 fragCoord) {
  // The filter covers the whole canvas, so bail out cheaply away from the
  // sheet and only supersample the anti-aliased rim.
  float dc = sdf(fragCoord);
  if (dc > 1.5) {
    return vec4(0.0);
  }
  // Past the bevel the normal is (0, 0, 1). All channels sample one point.
  if (dc <= -thickness) {
    return frost(blurredImage.eval(fragCoord).rgb);
  }
  if (dc < -1.5) {
    vec2 g = calculateGradient(fragCoord);
    return calculateLiquidGlass(dc, g, fragCoord);
  }
  const int samples = 4;
  float sampleStrength = 1.0 / float(samples * samples);
  vec4 finalColor = vec4(0.0);
  for (int m = 0; m < samples; m++) {
    for (int n = 0; n < samples; n++) {
      vec2 off = vec2(float(m), float(n)) / float(samples)
               - 0.5 / float(samples);
      finalColor += render(fragCoord + off) * sampleStrength;
    }
  }
  return finalColor;
}
`);

// The snapshot is a filter input, never a visible layer. The wallet canvas
// covers only the upper part of the screen. The sheet fills the rest, then
// Skia's implicit backdrop (null) supplies the live rows and heading on top.
export const makeGlassModalBlur = (
  snapshot: SkImage | null,
  bounds: SkRect | undefined,
  width: number,
  height: number,
  sheetColor: string,
  sigma: number,
  drawsRows = false,
) => {
  'worklet';
  const screen = Skia.XYWHRect(0, 0, width, height);
  const layers: (SkImageFilter | null)[] = [
    Skia.ImageFilter.MakeShader(Skia.Shader.MakeColor(Skia.Color(sheetColor))),
  ];
  if (snapshot) {
    layers.push(
      Skia.ImageFilter.MakeImage(
        snapshot,
        null,
        bounds ?? screen,
        FilterMode.Linear,
        MipmapMode.None,
      ),
    );
  }
  if (drawsRows) layers.push(null);
  return Skia.ImageFilter.MakeBlur(
    sigma,
    sigma,
    TileMode.Clamp,
    Skia.ImageFilter.MakeMerge(layers, screen),
  );
};

export const TX_GLASS_SIGMA = 14.9;

// The wallet underneath the modal is stationary. Draw the exact same row
// recording as the visible overlay, and merge and blur just once at one
// texel per point. The card and its rim still render at device resolution.
export const prepareTxGlass = async (
  snapshot: SkImage | null,
  bounds: SkRect | undefined,
  width: number,
  height: number,
  sheetColor: string,
  rows: ReactElement | null,
) => {
  const screen = Skia.XYWHRect(0, 0, width, height);
  const picture = rows ? await drawAsPicture(rows, screen) : null;
  try {
    const surface = Skia.Surface.MakeOffscreen(
      Math.ceil(width),
      Math.ceil(height),
    );
    try {
      const canvas = surface.getCanvas();
      canvas.clear(Skia.Color('transparent'));
      if (picture) canvas.drawPicture(picture);
      const blur = makeGlassModalBlur(
        snapshot,
        bounds,
        width,
        height,
        sheetColor,
        TX_GLASS_SIGMA,
        !!picture,
      );
      canvas.saveLayer(null, screen, blur);
      canvas.restore();
      surface.flush();
      return surface.asImage();
    } finally {
      surface.dispose();
    }
  } finally {
    picture?.dispose();
  }
};

// bound the shader + blur passes to the card instead of the whole layer.
const CROP_PAD = 160;

// Caller hoists the builder and blur child.
export const makeGlassModalFilter = (
  builder: SkRuntimeShaderBuilder,
  blurChild: SkImageFilter,
  box: number[],
  cornerR: number,
  darken: number,
): SkImageFilter => {
  'worklet';
  builder.setUniform('box', box);
  builder.setUniform('cornerR', [cornerR]);
  builder.setUniform('darken', [darken]);
  const crop = Skia.XYWHRect(
    box[0] - CROP_PAD,
    box[1] - CROP_PAD,
    box[2] + 2 * CROP_PAD,
    box[3] + 2 * CROP_PAD,
  );
  return Skia.ImageFilter.MakeCrop(
    crop,
    null,
    Skia.ImageFilter.MakeRuntimeShaderWithChildren(
      builder,
      0,
      ['blurredImage'],
      // clamp so a sample just past the pad replicates edge pixels instead
      // of fading to transparent
      [Skia.ImageFilter.MakeCrop(crop, TileMode.Clamp, blurChild)],
    ),
  );
};
