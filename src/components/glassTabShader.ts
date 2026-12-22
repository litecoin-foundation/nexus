import {Skia} from 'react-native-skia';
import type {SkImageFilter, SkRuntimeShaderBuilder} from 'react-native-skia';

// Multi-box liquid glass filter for the main screen.
export const glassTabShader = Skia.RuntimeEffect.Make(`
uniform vec4 b0;
uniform vec4 b1;
uniform vec4 b2;
uniform vec4 b3;
uniform float cornerR;
uniform float darken;
uniform float splitProgress;
uniform shader blurredImage;

const float thickness = 9.0;

// Signed distance and its XY gradient in one pass. Re-evaluating all
// four boxes at four neighbouring pixels is especially costly during the
// Trade split, where every evaluation includes the smooth union.
vec3 button(vec2 xy, vec4 box) {
  vec2 p = xy - (box.xy + box.zw * 0.5);
  vec2 halfSize = max(box.zw * 0.5, vec2(0.001));
  float radius = min(cornerR, min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - halfSize + radius;
  vec2 outside = max(q, 0.0);
  float len = length(outside);
  float d = min(max(q.x, q.y), 0.0) + len - radius;
  vec2 axis = q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec2 g = len > 0.0 ? outside / len : axis;
  return vec3(d, sign(p) * g);
}

vec3 nearer(vec3 a, vec3 b) {
  return a.x < b.x ? a : b;
}

vec3 buttons(vec2 xy) {
  vec3 d = button(xy, b0);
  if (splitProgress < 0.0) {
    // Header and search use ordinary, separate pills.
    d = nearer(d, button(xy, b1));
  } else if (splitProgress > 0.001) {
    // Sell blooms out of Trade. The derivative of the polynomial smooth
    // union blends both gradients with exactly the distance blend weight.
    vec4 emerging = b1;
    emerging.w = max(0.001, b1.w * smoothstep(0.0, 0.30, splitProgress));
    emerging.y += (b1.w - emerging.w) * 0.5;
    vec3 sell = button(xy, emerging);
    float k = mix(18.0, 3.0, smoothstep(0.30, 1.0, splitProgress));
    float h = clamp(0.5 + 0.5 * (d.x - sell.x) / k, 0.0, 1.0);
    d = mix(d, sell, h);
    d.x -= k * h * (1.0 - h);
  }
  return nearer(d, nearer(button(xy, b2), button(xy, b3)));
}

vec3 getNormal(float sd, vec2 gradient, float thickness) {
  float dx = gradient.x;
  float dy = gradient.y;
  float n_cos = max(thickness + sd, 0.0) / thickness;
  float n_sin = sqrt(1.0 - n_cos * n_cos);
  vec3 n = vec3(dx * n_cos, dy * n_cos, n_sin);
  // Opposing gradients can cancel at the neck of the split.
  return dot(n, n) > 0.000001 ? normalize(n) : vec3(0.0, 0.0, 1.0);
}

float height(float sd, float thickness) {
  if (sd >= 0.0)       return 0.0;
  if (sd < -thickness) return thickness;
  float x = thickness + sd;
  return sqrt(thickness * thickness - x * x);
}

vec4 tint(vec4 color, float sd) {
  color = mix(color, vec4(1.0), 0.10);
  float edgeDist = clamp(-sd / 14.0, 0.0, 1.0);
  color.rgb *= mix(0.88, 1.0, smoothstep(0.0, 1.0, edgeDist));
  color.rgb *= darken;
  return color;
}

vec4 calculateLiquidGlass(float sd, vec2 gradient, vec2 fragCoord) {
  // Chromatic aberration is in pixel units so the fringe doesn't scale
  // with the canvas size.
  float transmission    = 0.9;
  float ior             = 1.5;
  float caPixels        = 7.5;
  vec3 normal   = getNormal(sd, gradient, thickness);
  vec3 incident = vec3(0.0, 0.0, -1.0);

  float fresnel = pow(1.0 - abs(dot(incident, normal)), 3.0);

  vec3  refract_vec    = refract(incident, normal, 1.0 / ior);
  float h              = height(sd, thickness);
  float base_height    = thickness * 8.0;
  float refract_length = (h + base_height) / dot(vec3(0.0, 0.0, -1.0), refract_vec);

  vec2 base_coord = fragCoord + refract_vec.xy * refract_length;
  vec2 offsetPx   = refract_vec.xy * caPixels;

  float rv = blurredImage.eval(base_coord - offsetPx).r;
  float gv = blurredImage.eval(base_coord).g;
  float bv = blurredImage.eval(base_coord + offsetPx).b;
  vec4 refract_color = vec4(rv, gv, bv, 1.0);

  vec3 reflect_vec   = reflect(incident, normal);
  float spec = pow(clamp(abs(reflect_vec.x - reflect_vec.y), 0.0, 1.0), 2.0);
  vec4 reflect_color = vec4(spec, spec, spec, 0.0);

  vec4 glass_color = mix(refract_color, reflect_color,
                         fresnel * (1.0 - transmission));

  return tint(glass_color, sd);
}

vec4 main(vec2 xy) {
  vec3 lens = buttons(xy);
  float d = lens.x;
  // This filter runs in points. Use the distance for edge coverage rather
  // than running refraction and chromatic separation 16 times per rim pixel.
  if (d >= 0.5) return vec4(0.0);
  if (d <= -thickness) {
    return tint(vec4(blurredImage.eval(xy).rgb, 1.0), d);
  }
  float coverage = 1.0 - smoothstep(-0.5, 0.5, d);
  return calculateLiquidGlass(min(d, 0.0), lens.yz, xy) * coverage;
}
`);

// Refraction reaches at most (72 + 9) * sqrt(5) / 2 points, plus <6
// points of colour separation. Only the input needs this sampling margin.
const SAMPLE_RADIUS = 98;
// The union extends at most k/4 (4.5pt) beyond the pills, plus antialiasing.
const OUTPUT_PAD = 6;

// Caller hoists the builder and blur child.
export const makeGlassTabFilter = (
  builder: SkRuntimeShaderBuilder,
  blurChild: SkImageFilter,
  boxes: number[][],
  cornerR: number,
  darken: number,
  splitProgress = -1,
): SkImageFilter => {
  'worklet';
  // Pass the four existing arrays directly to the builder. Unused slots
  // repeat b0 because a box unioned with itself adds nothing to the SDF.
  builder.setUniform('b0', boxes[0]);
  builder.setUniform('b1', boxes[1] ?? boxes[0]);
  builder.setUniform('b2', boxes[2] ?? boxes[0]);
  builder.setUniform('b3', boxes[3] ?? boxes[0]);
  builder.setUniform('cornerR', [cornerR]);
  builder.setUniform('darken', [darken]);
  builder.setUniform('splitProgress', [splitProgress]);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    minX = Math.min(minX, box[0]);
    minY = Math.min(minY, box[1]);
    maxX = Math.max(maxX, box[0] + box[2]);
    maxY = Math.max(maxY, box[1] + box[3]);
  }
  const crop = Skia.XYWHRect(
    minX - OUTPUT_PAD,
    minY - OUTPUT_PAD,
    maxX - minX + 2 * OUTPUT_PAD,
    maxY - minY + 2 * OUTPUT_PAD,
  );
  return Skia.ImageFilter.MakeCrop(
    crop,
    null,
    Skia.ImageFilter.MakeRuntimeShaderWithChildren(
      builder,
      SAMPLE_RADIUS,
      ['blurredImage'],
      [blurChild],
    ),
  );
};
