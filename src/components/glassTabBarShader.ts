import {Skia} from 'react-native-skia';
import type {SkImageFilter, SkRuntimeShaderBuilder} from 'react-native-skia';

// This filter runs in physical pixels (the caller cancels the Canvas's
// density transform). Keep the optical dimensions in points so the material
// looks the same on 1x, 2x and 3x screens.
export const glassTabBarShader = Skia.RuntimeEffect.Make(`
uniform vec4 capsule;
uniform float pixelRatio;
uniform float nativeOpacity;
uniform shader blurredImage;
uniform shader nativeImage;

vec4 backgroundAt(vec2 xy) {
  vec4 background = blurredImage.eval(xy);
  if (nativeOpacity <= 0.0) {
    return background;
  }
  // The card is already blurred and uploaded at idle. Only its position and
  // fade change during the transition; no per-frame image merge/blur pass.
  vec4 card = nativeImage.eval(xy) * nativeOpacity;
  return card + background * (1.0 - card.a);
}

// Complete premultiplied samples with the sheet colour during transitions.
vec3 lensColor(vec2 xy, vec2 gradient, float sd) {
  const float thickness = 8.0;
  if (sd <= -thickness) {
    // The flat centre has no distortion or chromatic separation.
    vec4 sampleColor = backgroundAt(xy * pixelRatio);
    return sampleColor.rgb + vec3(0.965) * (1.0 - sampleColor.a);
  }
  float edge = clamp((thickness + min(sd, 0.0)) / thickness, 0.0, 1.0);
  float heightRatio = sqrt(max(0.0, 1.0 - edge * edge));
  vec3 normal = vec3(gradient * edge, heightRatio);
  vec3 incident = vec3(0.0, 0.0, -1.0);
  vec3 refracted = refract(incident, normal, 1.0 / 1.5);
  float travel = thickness * (heightRatio + 8.0) / max(-refracted.z, 0.001);
  // Concentrate the bend near the rim so labels don't double across the face.
  vec2 samplePoint = (xy + refracted.xy * travel * edge * edge) * pixelRatio;
  vec2 chroma = refracted.xy * 1.25 * pixelRatio;
  vec4 red = backgroundAt(samplePoint - chroma);
  vec4 green = backgroundAt(samplePoint);
  vec4 blue = backgroundAt(samplePoint + chroma);
  return vec3(red.r, green.g, blue.b)
       + vec3(0.965) * (1.0 - vec3(red.a, green.a, blue.a));
}

vec4 main(vec2 fragCoord) {
  vec2 xy = fragCoord / pixelRatio;
  vec2 p = xy - (capsule.xy + capsule.zw * 0.5);
  float radius = capsule.w * 0.5;
  // Distance to the capsule's centre segment also gives its exact normal;
  // no finite differences or repeated multi-box SDF evaluations are needed.
  float halfSpan = capsule.z * 0.5 - radius;
  vec2 q = vec2(p.x - clamp(p.x, -halfSpan, halfSpan), p.y);
  float qLength = length(q);
  float sd = qLength - radius;
  float aa = 0.5 / pixelRatio;
  float coverage = 1.0 - smoothstep(-aa, aa, sd);
  if (coverage <= 0.0) {
    return vec4(0.0);
  }

  vec2 gradient = q / max(qLength, 0.0001);
  vec3 backdrop = lensColor(xy, gradient, sd);
  // Neutral smoked glass transmits the same share of the live backdrop
  // across the whole lens, including its refracting edge.
  vec3 color = mix(backdrop, vec3(0.22), 0.35);
  float depth = max(-sd, 0.0);
  color *= mix(0.90, 1.0, smoothstep(0.0, 10.0, depth));

  // Light peaks where the long edges meet the caps and fades around the ends.
  float light = gradient.y * gradient.y;
  // Keep at least one physical pixel of reflection on low-density screens.
  float halfRim = max(0.35, aa);
  float rimDistance = abs(depth - (0.3 + halfRim));
  float rim = 1.0 - smoothstep(halfRim - aa, halfRim + aa, rimDistance);
  float shoulder = smoothstep(halfSpan - 1.5 * radius, halfSpan, abs(p.x));
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float highlight = 0.05 + light * (0.06 + 0.78 * luma + 0.14 * shoulder);
  float sheen = 0.065 * light * exp(-depth / 2.5);
  color = mix(color, vec3(1.0), rim * highlight + sheen);

  // Transparent outside the lens: no rectangular passthrough can resample
  // the list or expose a crop boundary as a horizontal hairline.
  return vec4(color * coverage, coverage);
}
`);

export const makeGlassTabBarFilter = (
  builder: SkRuntimeShaderBuilder,
  blurChild: SkImageFilter,
  capsule: number[],
  pixelRatio: number,
  nativeImage: SkImageFilter,
  nativeOpacity: number,
): SkImageFilter => {
  'worklet';
  // The values are already flat. Avoid reflecting uniform names and
  // flattening the capsule into two more arrays on each animated frame.
  builder.setUniform('capsule', capsule);
  builder.setUniform('pixelRatio', [pixelRatio]);
  builder.setUniform('nativeOpacity', [nativeOpacity]);
  // Refraction reaches ~72 points beyond an output pixel at the rim.
  const filter = Skia.ImageFilter.MakeRuntimeShaderWithChildren(
    builder,
    80 * pixelRatio,
    ['blurredImage', 'nativeImage'],
    [blurChild, nativeImage],
  );
  // Crop only the OUTPUT; Skia obtains the padded input through sampleRadius.
  // One physical pixel includes the entire antialiased silhouette.
  return Skia.ImageFilter.MakeCrop(
    Skia.XYWHRect(
      capsule[0] * pixelRatio - 1,
      capsule[1] * pixelRatio - 1,
      capsule[2] * pixelRatio + 2,
      capsule[3] * pixelRatio + 2,
    ),
    null,
    filter,
  );
};
