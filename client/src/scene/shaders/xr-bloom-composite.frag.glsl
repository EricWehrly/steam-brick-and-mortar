uniform sampler2D sceneColor;
uniform sampler2D bloomColor;
uniform float bloomIntensity;
uniform vec4 eyeUvTransform;
varying vec2 vUv;

void main() {
    vec3 color = texture2D(sceneColor, eyeUvTransform.xy + vUv * eyeUvTransform.zw).rgb;
    vec3 bloom = texture2D(bloomColor, vUv).rgb * bloomIntensity;
    // Screen blend, as the desktop bloom effect does it.
    gl_FragColor = vec4(color + bloom - min(color * bloom, vec3(1.0)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
