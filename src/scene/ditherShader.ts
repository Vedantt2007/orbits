import * as THREE from 'three';

/**
 * Ordered Bayer 8x8 dithering + pixelation shader.
 * Outputs linear values; used with NoToneMapping + OutputPass sRGB conversion.
 * uMono = 1: warm monochrome phosphor palette.
 * uMono = 0: retro colour-palette quantisation with dithered channels.
 */
export const DitherShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uPixelSize: { value: 2.5 },
    uMono: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uPixelSize;
    uniform float uMono;
    varying vec2 vUv;

    float bayer2(vec2 a) {
      a = floor(a);
      return fract(a.x * 0.5 + a.y * a.y * 0.75);
    }

    float bayer8(vec2 a) {
      return bayer2(a * 0.5) * 0.25 + bayer2(a);
    }

    void main() {
      float px = max(uPixelSize, 1.0);
      vec2 frag = gl_FragCoord.xy;
      vec2 blockCenter = floor(frag / px) * px + px * 0.5;
      vec2 uv = blockCenter / uResolution;
      vec3 col = texture2D(tDiffuse, uv).rgb;

      vec3 percept = pow(max(col, vec3(0.0)), vec3(0.4545));
      float bayer = bayer8(floor(frag / px));

      vec3 outPercept;
      if (uMono > 0.5) {
        float lum = dot(percept, vec3(0.2126, 0.7152, 0.0722));
        lum = smoothstep(0.13, 0.92, lum);
        float v = lum + (bayer - 0.5) * 0.30;
        float levels = 5.0;
        v = floor(clamp(v, 0.0, 1.0) * levels + 0.5) / levels;
        vec3 dark = vec3(0.003, 0.004, 0.006);
        vec3 light = vec3(0.95, 0.93, 0.87);
        outPercept = mix(dark, light, v);
      } else {
        float d = (bayer - 0.5) * 0.13;
        float levels = 10.0;
        outPercept = floor(clamp(percept + d, 0.0, 1.0) * levels + 0.5) / levels;
      }

      vec2 vc = vUv - 0.5;
      outPercept *= 1.0 - dot(vc, vc) * 0.35;

      gl_FragColor = vec4(pow(max(outPercept, vec3(0.0)), vec3(2.2)), 1.0);
    }
  `,
};
