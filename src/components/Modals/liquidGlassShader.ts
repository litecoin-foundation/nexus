import {processUniforms, Skia, TileMode} from 'react-native-skia';

export const liquidGlassShader = Skia.RuntimeEffect.Make(`
uniform vec2 size;
uniform float cornerR;
uniform vec2 resolution;
uniform float darken;
uniform shader blurredImage;

const float shadowWidth = 30.0;
const float thickness = 14.0;

float sdRoundedBox(in vec2 p, in vec2 b, in vec4 r) {
  r.xy = (p.x > 0.0) ? r.xy : r.zw;
  r.x  = (p.y > 0.0) ? r.x  : r.y;
  vec2 q = abs(p) - b + r.x;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r.x;
}

float sdf(vec2 xy) {
  vec2 center = size * 0.5;
  return sdRoundedBox(xy - center, size * 0.5, vec4(cornerR));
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

vec4 calculateLiquidGlass(float sd, vec2 g, vec2 fragCoord) {
  float transmission        = 0.9;
  float ior                 = 1.5;
  float chromaticAberration = 0.03;
  float distortionScale     = 1.0;

  vec3 normal   = getNormal(sd, g * distortionScale, thickness);
  vec3 incident = vec3(0.0, 0.0, -1.0);

  float fresnel = pow(1.0 - abs(dot(incident, normal)), 3.0);

  vec3  refract_vec    = refract(incident, normal, 1.0 / ior);
  float h              = height(sd, thickness);
  float base_height    = thickness * 8.0;
  float refract_length = (h + base_height) / dot(vec3(0.0, 0.0, -1.0), refract_vec);

  vec2 base_coord = fragCoord + refract_vec.xy * refract_length;
  vec2 uv_base    = base_coord / resolution;
  vec2 offset     = refract_vec.xy * chromaticAberration;

  float rv = blurredImage.eval((uv_base - offset) * resolution).r;
  float gv = blurredImage.eval( uv_base           * resolution).g;
  float bv = blurredImage.eval((uv_base + offset) * resolution).b;
  vec4 refract_color = vec4(rv, gv, bv, 1.0);

  vec3 reflect_vec   = reflect(incident, normal);
  float spec = pow(clamp(abs(reflect_vec.x - reflect_vec.y), 0.0, 1.0), 2.0);
  vec4 reflect_color = vec4(spec, spec, spec, 0.0);

  vec4 glass_color = mix(refract_color, reflect_color,
                         fresnel * (1.0 - transmission));

  glass_color = mix(glass_color, vec4(1.0, 1.0, 1.0, 1.0), 0.10);

  return glass_color;
}

vec4 main(vec2 xy) {
  // Both the selector and alert are clipped by their native rounded view.
  // Only the bevel bends light. Avoid a second 4x4 coverage pass at its rim.
  float d = min(sdf(xy), 0.0);
  vec4 color;
  if (d <= -thickness) {
    color = vec4(mix(blurredImage.eval(xy).rgb, vec3(1.0), 0.10), 1.0);
  } else {
    color = calculateLiquidGlass(d, calculateGradient(xy), xy);
  }
  color.rgb *= mix(0.88, 1.0, smoothstep(0.0, shadowWidth, -d)) * darken;
  return color;
}
`);

export const makeLiquidGlassFilter = (
  width: number,
  height: number,
  cornerRadius: number,
  darken: number,
) => {
  'worklet';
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
};
