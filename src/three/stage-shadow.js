import * as THREE from 'three';

// Shadows of the key as a softbox throws them: crisp where cloth touches skin, wide and soft where the arm
// hangs off the ribs. Read from the same single shadow map: a few taps look for what is in the way and how
// far off it is, the rest filter over the half shadow a light of that size makes at that distance.
//
// shadow.radius carries the number of filter taps, so a still picture can take more than a moving one.

const SPAN = 2.6, NEAR = 2, FAR = 10;      // metres the map covers across, and in depth
const SIZE = 0.115;                        // half the width of the light over its distance
export const TAPS = { still: 32, moving: [12, 9, 6, 5, 5] };

const K = { toUv: (1 / SPAN).toFixed(5), depth: (FAR - NEAR).toFixed(1), size: SIZE.toFixed(3) };

const SOFT = /* glsl */`
float shadowNoise( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }

		float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {

			// the lamp is aimed at his chest and falls off toward the feet
			float beam = mix( 0.66, 1.0, smoothstep( 0.08, 0.72, shadowCoord.y ) );
			shadowCoord.z += shadowBias;
			if ( shadowCoord.x < 0.0 || shadowCoord.x > 1.0 || shadowCoord.y < 0.0 || shadowCoord.y > 1.0 || shadowCoord.z > 1.0 ) return beam;

			float phi = shadowNoise( gl_FragCoord.xy ) * 6.2831853;
			float reach = 0.30 * ${K.size} * ${K.toUv};          // the half shadow of something 30 cm away
			float sum = 0.0, n = 0.0;
			float probes = max( 5.0, 0.5 * shadowRadius );
			for ( int i = 0; i < 16; i ++ ) {
				if ( float( i ) >= probes ) break;
				// closest together in the middle, where a bar of the facemask could slip between them
				float a = float( i ) * 2.39996323 + phi * 0.35, r = ( float( i ) + 0.15 ) / probes;
				float gap = shadowCoord.z - texture2D( shadowMap, shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * reach ).r;
				if ( gap > 0.0 ) { sum += gap; n += 1.0; }
			}
			if ( n < 0.5 ) { if ( shadowRadius < 20.0 ) return beam; n = 1.0; }

			float R = clamp( sum / n * ${K.depth} * ${K.size} * ${K.toUv}, 1.6 / shadowMapSize.x, reach );
			// what lies closer than the filter's own slope is the surface itself
			float slack = R * ${(SPAN / (FAR - NEAR)).toFixed(4)} * 0.45, dark = 0.0;
			for ( int i = 0; i < 32; i ++ ) {
				if ( float( i ) >= shadowRadius ) break;
				float r = sqrt( ( float( i ) + 0.5 ) / shadowRadius ), a = float( i ) * 2.39996323 + phi;
				float gap = shadowCoord.z - texture2D( shadowMap, shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * R ).r;
				dark += clamp( gap / ( slack * r + 0.00025 ), 0.0, 1.0 );
			}
			return beam * mix( 1.0, 1.0 - dark / shadowRadius, shadowIntensity );

		}`;

// Sets up the light's shadow and teaches three.js the softer reading. Called before any material compiles.
export function softShadows(renderer, light) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;     // plain depth, which the search above has to read
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const at = chunk.lastIndexOf('float getShadow( sampler2D shadowMap');       // the plain-depth version
  if (at >= 0 && !chunk.includes('shadowNoise')) {
    let end = chunk.indexOf('{', at) + 1;
    for (let open = 1; open; end++) open += { '{': 1, '}': -1 }[chunk[end]] || 0;
    THREE.ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, at) + SOFT + chunk.slice(end);
  }
  const { shadow } = light, half = SPAN / 2;
  light.castShadow = true;
  shadow.mapSize.set(2048, 2048);
  Object.assign(shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: NEAR, far: FAR });
  shadow.bias = -0.0003;
  shadow.normalBias = 0.007;
  shadow.radius = TAPS.still;
}
